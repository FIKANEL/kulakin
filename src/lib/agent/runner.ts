// The agent loop, executed ONE model turn per call so that:
//  - no single HTTP request runs long (serverless time limits), and
//  - the UI can show each step as soon as it happens.
// All state lives in the database (agent_runs + agent_steps), so a run can stop at the approval gate
// and resume later, even on a different server instance.
import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { amountsIn } from "@/lib/budget";
import { limitFromEnv } from "@/lib/env";
import { getProvider, LlmError, type ChatMessage, type ToolCall } from "@/lib/llm";
import { getTool, sameItems, toolSpecs, type OrderItem, type ToolContext } from "./tools";
import { systemPrompt } from "./prompt";
import { getOrderFacts, numbersIn, reportIsSafe } from "./report";

export const MAX_STEPS = limitFromEnv("AGENT_MAX_STEPS", 12);
export const MAX_TOKENS_PER_RUN = 250_000;
const TOOL_TIMEOUT_MS = 15_000;

async function addStep(runId: number, step: Omit<typeof s.agentSteps.$inferInsert, "runId" | "seq">) {
  // seq = next number for this run. Two writers can pick the same number; the unique index refuses one, which tries again.
  for (let attempt = 0; attempt < 10; attempt++) {
    const [row] = await db
      .insert(s.agentSteps)
      .values({ ...step, runId, seq: sql`(select coalesce(max(seq), 0) + 1 from agent_steps where run_id = ${runId})` })
      .onConflictDoNothing({ target: [s.agentSteps.runId, s.agentSteps.seq] })
      .returning();
    if (row) return row;
  }
  throw new Error("Langkah agen gagal dicatat.");
}

// Rebuild the conversation for the LLM from the stored steps.
export function stepsToMessages(steps: (typeof s.agentSteps.$inferSelect)[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  let lastModel: Extract<ChatMessage, { role: "model" }> | null = null;
  let pending: { call: ToolCall; output: unknown }[] = [];

  const flush = () => {
    if (pending.length && lastModel) {
      const order = lastModel.toolCalls.map((c) => c.id);
      pending.sort((a, b) => order.indexOf(a.call.id) - order.indexOf(b.call.id));
      out.push({ role: "tool", results: pending });
    }
    pending = [];
  };

  for (const st of steps) {
    const p = st.payload as Record<string, unknown>;
    if (st.kind === "user_message") {
      flush();
      out.push({ role: "user", text: String(p.text) });
    } else if (st.kind === "llm_message") {
      flush();
      lastModel = { role: "model", text: p.text as string | undefined, toolCalls: p.toolCalls as ToolCall[], raw: p.raw, provider: p.provider as string };
      out.push(lastModel);
    } else if (st.kind === "tool_result") {
      const call = lastModel?.toolCalls.find((c) => c.id === st.callId);
      if (call) pending.push({ call, output: p.output });
    }
  }
  flush();
  return out;
}

// Calls of the latest model turn that do not have a result yet.
function openCalls(steps: (typeof s.agentSteps.$inferSelect)[]) {
  const lastLlm = [...steps].reverse().find((st) => st.kind === "llm_message");
  if (!lastLlm) return [];
  const calls = (lastLlm.payload as { toolCalls: ToolCall[] }).toolCalls;
  const done = new Set(steps.filter((st) => st.kind === "tool_result" && st.seq > lastLlm.seq).map((st) => st.callId));
  return calls.filter((c) => !done.has(c.id));
}

// Our own messages are written for the owner; database errors would show SQL, so they get a general text.
export function toolError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.startsWith("Failed query") ? "Gangguan database. Coba lagi." : msg;
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error(`Tool timeout setelah ${ms / 1000} detik`)), ms)));
  try {
    return await Promise.race([p, t]);
  } finally {
    clearTimeout(timer);
  }
}

// Executes an automatic (non-WRITE) tool or turns a WRITE tool into an approval request.
async function handleCall(run: typeof s.agentRuns.$inferSelect, call: ToolCall, ctx: ToolContext): Promise<"done" | "gated"> {
  const tool = getTool(call.name);
  await addStep(run.id, { kind: "tool_call", toolName: call.name, callId: call.id, payload: { args: call.args, risk: tool?.risk ?? "UNKNOWN" } });

  if (!tool) {
    await addStep(run.id, { kind: "tool_result", toolName: call.name, callId: call.id, payload: { output: { error: `Tool ${call.name} tidak ada.` } } });
    return "done";
  }

  const parsed = tool.schema.safeParse(call.args);
  if (!parsed.success) {
    // Invalid input goes back to the model as a result so it can correct itself.
    await addStep(run.id, {
      kind: "tool_result",
      toolName: call.name,
      callId: call.id,
      payload: { output: { error: "Input tidak valid", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) } },
    });
    return "done";
  }

  if (tool.risk === "WRITE") {
    // APPROVAL GATE: never execute. Store the request and stop the run.
    try {
      // One question at a time: the owner decides on one order before the agent may ask for the next.
      const [open] = await db
        .select({ id: s.actionRequests.id })
        .from(s.actionRequests)
        .where(and(eq(s.actionRequests.runId, run.id), eq(s.actionRequests.status, "pending")))
        .limit(1);
      if (open) throw new Error("Masih ada permintaan yang menunggu keputusan pemilik. Ajukan lagi setelah itu.");
      // A refusal that says what to change earns one new proposal. A plain "no", or the decision on that new one, closes the subject.
      const asked = await db
        .select({ status: s.actionRequests.status, note: s.actionRequests.decisionNote, args: s.actionRequests.args })
        .from(s.actionRequests)
        .where(and(eq(s.actionRequests.runId, run.id), eq(s.actionRequests.toolName, call.name)));
      const refused = asked.find((r) => r.status === "rejected");
      if (refused && (asked.length > 1 || !refused.note)) throw new Error("Pemilik sudah menolak. Jangan ajukan lagi di tugas ini, pemilik bisa memberi tugas baru.");
      const before = (refused?.args as { items?: OrderItem[] } | undefined)?.items;
      if (before && sameItems(before, (parsed.data as { items: OrderItem[] }).items)) throw new Error("Nota ini sama dengan yang ditolak. Ubah sesuai catatan pemilik.");
      const problem = await tool.check?.(ctx, parsed.data);
      if (problem) throw new Error(problem);
      const preview = await tool.preview!(ctx, parsed.data);
      await db.insert(s.actionRequests).values({
        runId: run.id,
        callId: call.id,
        toolName: call.name,
        args: preview.normalizedArgs,
        reason: String((parsed.data as { reason?: string }).reason ?? preview.summary),
        impactRupiah: preview.impactRupiah,
        status: "pending",
        idempotencyKey: `run${run.id}:${call.id}`,
      });
      await db.insert(s.auditLog).values({
        storeId: run.storeId,
        actor: `agent:run:${run.id}`,
        action: "approval_requested",
        detail: { tool: call.name, summary: preview.summary, impactRupiah: preview.impactRupiah },
      });
      return "gated";
    } catch (e) {
      await addStep(run.id, {
        kind: "tool_result",
        toolName: call.name,
        callId: call.id,
        payload: { output: { error: toolError(e) } },
      });
      return "done";
    }
  }

  const started = Date.now();
  let output: unknown;
  try {
    output = await withTimeout(tool.run(ctx, parsed.data), TOOL_TIMEOUT_MS);
  } catch (e) {
    // Tool errors are returned to the model as data, never crash the run.
    output = { error: toolError(e) };
  }
  await addStep(run.id, { kind: "tool_result", toolName: call.name, callId: call.id, payload: { output }, durationMs: Date.now() - started });
  return "done";
}

async function finish(runId: number, patch: Partial<typeof s.agentRuns.$inferInsert>) {
  await db.update(s.agentRuns).set({ ...patch, lockedUntil: null, updatedAt: new Date() }).where(eq(s.agentRuns.id, runId));
}

// The server stopped between "approved" and "sent" (a restart, a crash). Nobody will finish that order anymore,
// so after a minute it is closed as failed with a clear warning, and the owner decides again.
async function closeInterrupted(runId: number) {
  const cut = await db
    .update(s.actionRequests)
    .set({ status: "failed" })
    .where(and(eq(s.actionRequests.runId, runId), eq(s.actionRequests.status, "approved"), lt(s.actionRequests.decidedAt, sql`now() - interval '60 seconds'`)))
    .returning();
  for (const r of cut) {
    const error = "Terputus saat mengirim. Tanyakan ke supplier dulu sebelum memesan lagi.";
    await db.update(s.purchaseOrders).set({ status: "unknown", errorMessage: error }).where(and(eq(s.purchaseOrders.actionRequestId, r.id), eq(s.purchaseOrders.status, "sending")));
    const [sent] = await db.select({ id: s.purchaseOrders.id }).from(s.purchaseOrders).where(and(eq(s.purchaseOrders.actionRequestId, r.id), eq(s.purchaseOrders.status, "sent"))).limit(1);
    if (sent) await db.update(s.actionRequests).set({ status: "partial" }).where(eq(s.actionRequests.id, r.id));
    await addStep(runId, { kind: "tool_result", toolName: r.toolName, callId: r.callId, payload: { output: { ok: false, error } } });
    await finish(runId, { status: "running" });
  }
}

/**
 * Advance a run by one model turn.
 * Returns quickly when the run is not in `running` state or another request holds the lock.
 * `mayStart` is asked once, right before the first model call of a task: the route uses it for the hourly limit.
 */
export async function advanceRun(runId: number, baseUrl: string, mayStart?: () => Promise<boolean>): Promise<void> {
  await closeInterrupted(runId);
  // Lock: only one request may advance a run at a time (double clicks, two tabs).
  const [run] = await db
    .update(s.agentRuns)
    .set({ lockedUntil: sql`now() + interval '90 seconds'` })
    .where(and(eq(s.agentRuns.id, runId), eq(s.agentRuns.status, "running"), or(isNull(s.agentRuns.lockedUntil), lt(s.agentRuns.lockedUntil, sql`now()`))))
    .returning();
  if (!run) return;

  const [store] = await db.select().from(s.stores).where(eq(s.stores.id, run.storeId));
  const ctx: ToolContext = { storeId: run.storeId, userId: run.userId, runId: run.id, baseUrl };

  try {
    const steps = await db.select().from(s.agentSteps).where(eq(s.agentSteps.runId, runId)).orderBy(asc(s.agentSteps.seq));

    // Calls left over from the last turn (e.g. a non-WRITE call issued together with a WRITE call) run first.
    const leftovers = openCalls(steps);
    const pendingApprovals = await db
      .select({ id: s.actionRequests.id })
      .from(s.actionRequests)
      .where(and(eq(s.actionRequests.runId, runId), eq(s.actionRequests.status, "pending")));
    if (pendingApprovals.length) return finish(runId, { status: "awaiting_approval" });
    if (leftovers.length) {
      let gated = false;
      for (const c of leftovers) if ((await handleCall(run, c, ctx)) === "gated") gated = true;
      return finish(runId, { status: gated ? "awaiting_approval" : "running" });
    }

    if ((run.stepCount >= MAX_STEPS || run.tokenCount >= MAX_TOKENS_PER_RUN) && (await wasDecided(runId))) return endRun(run, null, "Batas langkah agen tercapai.");
    if (run.stepCount >= MAX_STEPS) {
      return finish(runId, {
        status: "failed",
        errorMessage: `Agen berhenti setelah ${MAX_STEPS} langkah (batas pengaman). Coba beri tujuan yang lebih spesifik.`,
      });
    }
    if (run.tokenCount >= MAX_TOKENS_PER_RUN) {
      return finish(runId, { status: "failed", errorMessage: "Agen berhenti karena batas pemakaian model per tugas tercapai." });
    }

    if (run.stepCount === 0 && mayStart && !(await mayStart())) {
      return finish(runId, { status: "failed", errorMessage: "Batas pemakaian demo per jam sudah tercapai. Coba lagi nanti." });
    }

    const provider = getProvider();
    const started = Date.now();
    const result = await provider.generate({ system: systemPrompt(store.name), messages: stepsToMessages(steps), tools: toolSpecs() });
    await addStep(runId, {
      kind: "llm_message",
      payload: { text: result.text, toolCalls: result.toolCalls, raw: result.raw, provider: result.provider, usage: result.usage },
      durationMs: Date.now() - started,
    });
    const tokens = (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0);
    await db
      .update(s.agentRuns)
      .set({ stepCount: sql`${s.agentRuns.stepCount} + 1`, tokenCount: sql`${s.agentRuns.tokenCount} + ${tokens}` })
      .where(eq(s.agentRuns.id, runId));

    if (result.toolCalls.length === 0) {
      return endRun(run, result.text ?? null);
    }

    // Automatic tools first, WRITE tools last, so the approval card sees up-to-date data.
    const ordered = [...result.toolCalls].sort((a, b) => Number(getTool(a.name)?.risk === "WRITE") - Number(getTool(b.name)?.risk === "WRITE"));
    let gated = false;
    for (const c of ordered) if ((await handleCall(run, c, ctx)) === "gated") gated = true;
    return finish(runId, { status: gated ? "awaiting_approval" : "running" });
  } catch (e) {
    const msg = e instanceof LlmError ? e.message : "Terjadi gangguan di server. Coba beri tugas lagi.";
    if (!(e instanceof LlmError)) console.error(`[agent] run ${runId}:`, e instanceof Error ? (e.cause ?? e.name) : "unknown error");
    const [exists] = await db.select({ id: s.agentRuns.id }).from(s.agentRuns).where(eq(s.agentRuns.id, runId));
    if (!exists) return; // the demo store was reset meanwhile
    await addStep(runId, { kind: "error", payload: { message: msg } });
    // The owner already decided, only the closing words are missing: the task is done and the order facts are shown.
    if (e instanceof LlmError && (await wasDecided(runId))) return endRun(run, null, msg);
    return finish(runId, { status: "failed", errorMessage: msg });
  }
}

async function wasDecided(runId: number) {
  const [row] = await db
    .select({ id: s.actionRequests.id })
    .from(s.actionRequests)
    .where(and(eq(s.actionRequests.runId, runId), ne(s.actionRequests.status, "pending")))
    .limit(1);
  return !!row;
}

// Ends a task: checks the model's closing text against the database and ticks the plan to match what happened.
// `problem`: why there is no closing text, so the owner is not left guessing.
async function endRun(run: typeof s.agentRuns.$inferSelect, text: string | null, problem?: string) {
  const facts = await getOrderFacts(run.id);
  const requests = await db.select().from(s.actionRequests).where(eq(s.actionRequests.runId, run.id));
  const [{ plan }] = await db.select({ plan: s.agentRuns.plan }).from(s.agentRuns).where(eq(s.agentRuns.id, run.id));
  await db.update(s.agentRuns).set({ plan: settlePlan(plan, facts.length > 0 && facts.every((f) => f.status === "sent")) }).where(eq(s.agentRuns.id, run.id));

  let finalMessage = text;
  if (text) {
    const steps = await db.select({ payload: s.agentSteps.payload, kind: s.agentSteps.kind }).from(s.agentSteps).where(eq(s.agentSteps.runId, run.id));
    const [earlier] = await db.select({ id: s.purchaseOrders.id }).from(s.purchaseOrders).where(and(eq(s.purchaseOrders.storeId, run.storeId), eq(s.purchaseOrders.status, "sent"))).limit(1);
    const suppliers = await db.select({ name: s.suppliers.name }).from(s.suppliers).where(eq(s.suppliers.storeId, run.storeId));
    const knownNumbers = numbersIn([run.goal, amountsIn(run.goal), facts, facts.reduce((sum, f) => sum + f.total, 0), steps.filter((st) => st.kind === "tool_result").map((st) => st.payload)]);
    const safe = reportIsSafe(text, {
      facts,
      refused: requests.some((r) => r.status === "rejected") && facts.length === 0,
      messageSent: requests.some((r) => r.toolName === "send_notification" && r.status === "executed"),
      earlierOrders: !!earlier,
      knownNumbers,
      otherSuppliers: suppliers.map((x) => x.name).filter((n) => !facts.some((f) => f.supplier === n)),
    });
    if (!safe) finalMessage = null;
  }
  await finish(run.id, { status: "completed", finalMessage, errorMessage: problem ?? null });
}

// The model ticks its own checklist and is sometimes wrong or late. A step about sending follows the order records;
// any other step that was started counts as done.
const SENDING_STEP = /\b(kirim|ajukan|pesan ke|purchase order)/i;

// While an order waits for the owner, everything before the sending step has been done: the order is on screen.
export function planWhileWaiting(plan: s.PlanStep[]): s.PlanStep[] {
  return plan.map((st) => ({ ...st, status: SENDING_STEP.test(st.title) ? "in_progress" : "done" }));
}

export function settlePlan(plan: s.PlanStep[], allSent: boolean): s.PlanStep[] {
  return plan.map((st) => {
    if (SENDING_STEP.test(st.title)) return { ...st, status: allSent ? "done" : "skipped" };
    return st.status === "in_progress" ? { ...st, status: "done" } : st;
  });
}

export class RunBusyError extends Error {}

const ABANDONED_AFTER = sql`now() - interval '2 minutes'`;

// One task at a time per store: two tasks side by side would each plan the same shopping list.
export async function createRun(input: { storeId: number; userId: number; goal: string }) {
  const run = await db.transaction(async (tx) => {
    await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, input.storeId)).for("update"); // two tabs wait for each other here
    // A task whose page was closed no longer moves. Close it so it cannot block the store forever.
    await tx
      .update(s.agentRuns)
      .set({ status: "failed", errorMessage: "Tugas berhenti karena halamannya ditutup.", lockedUntil: null })
      .where(and(eq(s.agentRuns.storeId, input.storeId), eq(s.agentRuns.status, "running"), lt(s.agentRuns.updatedAt, ABANDONED_AFTER)));
    const [open] = await tx
      .select({ status: s.agentRuns.status })
      .from(s.agentRuns)
      .where(and(eq(s.agentRuns.storeId, input.storeId), inArray(s.agentRuns.status, ["running", "awaiting_approval"])))
      .limit(1);
    if (open) throw new RunBusyError(open.status === "running" ? "Agen masih mengerjakan tugas lain. Tunggu sampai selesai." : "Masih ada nota yang menunggu persetujuan. Putuskan dulu sebelum memberi tugas baru.");
    const [row] = await tx.insert(s.agentRuns).values({ ...input, status: "running" }).returning();
    return row;
  });
  await addStep(run.id, { kind: "user_message", payload: { text: input.goal } });
  await db.insert(s.auditLog).values({ storeId: input.storeId, actor: `user:${input.userId}`, action: "agent_run_started", detail: { runId: run.id, goal: input.goal } });
  return run;
}

export { addStep };
