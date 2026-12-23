// The agent loop, executed ONE model turn per call so that:
//  - no single HTTP request runs long (serverless time limits), and
//  - the UI can show each step as soon as it happens.
// All state lives in the database (agent_runs + agent_steps), so a run can stop at the approval gate
// and resume later, even on a different server instance.
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getProvider, LlmError, type ChatMessage, type ToolCall } from "@/lib/llm";
import { getTool, toolSpecs, type ToolContext } from "./tools";
import { systemPrompt } from "./prompt";

export const MAX_STEPS = Number(process.env.AGENT_MAX_STEPS ?? 12);
export const MAX_TOKENS_PER_RUN = 250_000;
const TOOL_TIMEOUT_MS = 15_000;

async function addStep(runId: number, step: Omit<typeof s.agentSteps.$inferInsert, "runId" | "seq">) {
  // seq = next number for this run; the unique index (run_id, seq) protects against races.
  const [row] = await db
    .insert(s.agentSteps)
    .values({
      ...step,
      runId,
      seq: sql`(select coalesce(max(seq), 0) + 1 from agent_steps where run_id = ${runId})`,
    })
    .returning();
  return row;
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
        payload: { output: { error: e instanceof Error ? e.message : String(e) } },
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
    output = { error: e instanceof Error ? e.message : String(e) };
  }
  await addStep(run.id, { kind: "tool_result", toolName: call.name, callId: call.id, payload: { output }, durationMs: Date.now() - started });
  return "done";
}

async function finish(runId: number, patch: Partial<typeof s.agentRuns.$inferInsert>) {
  await db.update(s.agentRuns).set({ ...patch, lockedUntil: null, updatedAt: new Date() }).where(eq(s.agentRuns.id, runId));
}

/**
 * Advance a run by one model turn.
 * Returns quickly when the run is not in `running` state or another request holds the lock.
 */
export async function advanceRun(runId: number, baseUrl: string): Promise<void> {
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

    if (run.stepCount >= MAX_STEPS) {
      return finish(runId, {
        status: "failed",
        errorMessage: `Agen berhenti setelah ${MAX_STEPS} langkah (batas pengaman). Coba beri tujuan yang lebih spesifik.`,
      });
    }
    if (run.tokenCount >= MAX_TOKENS_PER_RUN) {
      return finish(runId, { status: "failed", errorMessage: "Agen berhenti karena batas pemakaian model per tugas tercapai." });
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
      // The model sometimes forgets to tick a step. Close open ones, so a finished task never shows work in progress.
      const refused = steps.some((st) => st.kind === "approval_decision" && (st.payload as { decision?: string }).decision === "reject");
      const [{ plan }] = await db.select({ plan: s.agentRuns.plan }).from(s.agentRuns).where(eq(s.agentRuns.id, runId));
      await db.update(s.agentRuns).set({ plan: settlePlan(plan, refused) }).where(eq(s.agentRuns.id, runId));
      return finish(runId, { status: "completed", finalMessage: result.text ?? "" });
    }

    // Automatic tools first, WRITE tools last, so the approval card sees up-to-date data.
    const ordered = [...result.toolCalls].sort((a, b) => Number(getTool(a.name)?.risk === "WRITE") - Number(getTool(b.name)?.risk === "WRITE"));
    let gated = false;
    for (const c of ordered) if ((await handleCall(run, c, ctx)) === "gated") gated = true;
    return finish(runId, { status: gated ? "awaiting_approval" : "running" });
  } catch (e) {
    const msg = e instanceof LlmError || e instanceof Error ? e.message : String(e);
    await addStep(runId, { kind: "error", payload: { message: msg } });
    return finish(runId, { status: "failed", errorMessage: msg });
  }
}

// A step still "in_progress" was started. It is done, unless it is the last thing the agent tried and the owner said no.
export function settlePlan(plan: s.PlanStep[], refused: boolean): s.PlanStep[] {
  const lastDone = plan.findLastIndex((st) => st.status === "done");
  return plan.map((st, i) => (st.status === "in_progress" ? { ...st, status: refused && i > lastDone ? "skipped" : "done" } : st));
}

export async function createRun(input: { storeId: number; userId: number; goal: string }) {
  const [run] = await db.insert(s.agentRuns).values({ ...input, status: "running" }).returning();
  await addStep(run.id, { kind: "user_message", payload: { text: input.goal } });
  await db.insert(s.auditLog).values({ storeId: input.storeId, actor: `user:${input.userId}`, action: "agent_run_started", detail: { runId: run.id, goal: input.goal } });
  return run;
}

export { addStep };
