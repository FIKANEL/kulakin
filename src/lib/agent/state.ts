// Shapes a run into what the Asisten page needs: plan, trace, approval cards.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { NO_BUDGET, pricePoItems, getTool, lastDraft, budgetOf, sameItems } from "./tools";
import { getOrderFacts } from "./report";
import { planWhileWaiting } from "./runner";

export type TraceEntry =
  | { type: "goal"; seq: number; text: string; at: string }
  | { type: "thought"; seq: number; text?: string; callCount: number; durationMs: number | null; at: string }
  | {
      type: "tool";
      seq: number;
      callId: string;
      name: string;
      risk: string;
      args: unknown;
      output?: unknown;
      durationMs: number | null;
      state: "running" | "done" | "error" | "awaiting_approval" | "rejected" | "approved";
      at: string;
    }
  | { type: "decision"; seq: number; decision: "approve" | "reject"; edited: boolean; note: string | null; tool: string; at: string }
  | { type: "error"; seq: number; message: string; at: string };

export type ApprovalCard = {
  id: number;
  toolName: string;
  reason: string;
  impactRupiah: number;
  status: string;
  createdAt: string;
  items?: {
    productId: number;
    productName: string;
    unit: string;
    supplierId: number;
    supplierName: string;
    qty: number;
    packSize: number;
    unitCost: number;
    subtotal: number;
    minOrder: number;
    leadTimeDays: number;
  }[];
  budget?: number;
  alreadySpent?: number; // sent earlier in the same task
  // Estimated sales lost to empty shelves in the next 7 days, without and with this order.
  lostSales?: { without: number; with: number };
  deferred?: string[]; // products that ran out of budget
  message?: string;
};

export async function getRunState(runId: number, storeId: number) {
  const [run] = await db.select().from(s.agentRuns).where(and(eq(s.agentRuns.id, runId), eq(s.agentRuns.storeId, storeId)));
  if (!run) return null;
  const steps = await db.select().from(s.agentSteps).where(eq(s.agentSteps.runId, runId)).orderBy(asc(s.agentSteps.seq));
  const requests = await db.select().from(s.actionRequests).where(eq(s.actionRequests.runId, runId)).orderBy(asc(s.actionRequests.id));

  const trace: TraceEntry[] = [];
  const toolIndex = new Map<string, Extract<TraceEntry, { type: "tool" }>>();
  for (const st of steps) {
    const p = st.payload as Record<string, unknown>;
    const at = st.createdAt.toISOString();
    if (st.kind === "user_message") trace.push({ type: "goal", seq: st.seq, text: String(p.text), at });
    else if (st.kind === "llm_message") {
      const calls = (p.toolCalls as unknown[]) ?? [];
      trace.push({ type: "thought", seq: st.seq, text: p.text as string | undefined, callCount: calls.length, durationMs: st.durationMs, at });
    } else if (st.kind === "tool_call") {
      const entry: Extract<TraceEntry, { type: "tool" }> = {
        type: "tool",
        seq: st.seq,
        callId: st.callId!,
        name: st.toolName!,
        risk: String(p.risk ?? getTool(st.toolName!)?.risk ?? ""),
        args: p.args,
        durationMs: null,
        state: "running",
        at,
      };
      const req = requests.find((r) => r.callId === st.callId);
      if (req?.status === "pending") entry.state = "awaiting_approval";
      trace.push(entry);
      toolIndex.set(st.callId!, entry);
    } else if (st.kind === "tool_result") {
      const e = toolIndex.get(st.callId!);
      if (e) {
        e.output = p.output;
        e.durationMs = st.durationMs;
        const out = p.output as { error?: unknown; rejected?: boolean; ok?: boolean } | undefined;
        e.state = out?.rejected ? "rejected" : out?.error || out?.ok === false ? "error" : e.risk === "WRITE" ? "approved" : "done";
      }
    } else if (st.kind === "approval_decision") {
      trace.push({ type: "decision", seq: st.seq, decision: p.decision as "approve" | "reject", edited: !!p.edited, note: (p.note as string) ?? null, tool: st.toolName!, at });
    } else if (st.kind === "error") {
      trace.push({ type: "error", seq: st.seq, message: String(p.message), at });
    }
  }

  const approvals: ApprovalCard[] = [];
  for (const r of requests) {
    const card: ApprovalCard = {
      id: r.id,
      toolName: r.toolName,
      reason: r.reason,
      impactRupiah: r.impactRupiah,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    };
    const args = (r.finalArgs ?? r.args) as { items?: { product_id: number; supplier_id: number; qty: number }[]; message?: string };
    if (r.toolName === "submit_purchase_order" && args.items) {
      const { priced } = await pricePoItems(storeId, args.items);
      card.items = priced.map((i) => ({
        productId: i.product_id,
        productName: i.productName,
        unit: i.unit,
        supplierId: i.supplier_id,
        supplierName: i.supplierName,
        qty: i.qty,
        packSize: i.packSize,
        unitCost: i.unitCost,
        subtotal: i.subtotal,
        minOrder: i.minOrder,
        leadTimeDays: i.leadTimeDays,
      }));
      const { budget, spent } = await budgetOf(runId);
      if (budget !== null) card.budget = budget;
      if (r.status === "pending") card.alreadySpent = spent;
      // The estimate belongs to the draft; show it only when this order is that draft.
      const draft = await lastDraft(runId);
      if (draft && sameItems(draft.lines.map((l) => ({ product_id: l.productId, supplier_id: l.supplierId, qty: l.qty })), args.items)) {
        const bought = new Set(draft.lines.map((l) => l.productId));
        card.deferred = draft.deferred.filter((x) => !bought.has(x.productId)).map((x) => x.productName);
        card.lostSales = { without: draft.lostSalesWithoutOrder, with: draft.lostSalesWithOrder };
      }
    }
    if (args.message) card.message = args.message;
    approvals.push(card);
  }

  return {
    run: {
      id: run.id,
      goal: run.goal,
      status: run.status,
      plan: run.status === "awaiting_approval" && requests.some((r) => r.status === "pending" && r.toolName === "submit_purchase_order") ? planWhileWaiting(run.plan) : run.plan,
      stepCount: run.stepCount,
      finalMessage: run.finalMessage,
      errorMessage: run.errorMessage,
      createdAt: run.createdAt.toISOString(),
    },
    trace,
    approvals,
    orders: await getOrderFacts(runId),
    // The agent tried to plan an order but the owner's sentence has no clear budget: the page asks for it.
    needsBudget: requests.length === 0 && steps.some((x) => x.kind === "tool_result" && (x.payload as { output?: { error?: string } }).output?.error === NO_BUDGET),
  };
}

export type RunState = NonNullable<Awaited<ReturnType<typeof getRunState>>>;

export async function listRuns(storeId: number, limit = 15) {
  return db
    .select({ id: s.agentRuns.id, goal: s.agentRuns.goal, status: s.agentRuns.status, createdAt: s.agentRuns.createdAt,
      failedOrders: sql<boolean>`exists (select 1 from ${s.actionRequests} ar where ar.run_id = "agent_runs"."id" and ar.status in ('failed', 'partial'))`,
    })
    .from(s.agentRuns)
    .where(eq(s.agentRuns.storeId, storeId))
    .orderBy(desc(s.agentRuns.id))
    .limit(limit);
}
