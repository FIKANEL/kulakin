// Human decision on a pending WRITE action.
// Idempotency: the status change pending -> approved/rejected is a single conditional UPDATE,
// so a double click (or two tabs) can only win once. The second call sees "already decided".
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getTool } from "./tools";
import { addStep } from "./runner";

type Item = { product_id: number; supplier_id: number; qty: number };

export type Decision =
  | { decision: "approve"; editedItems?: Item[]; note?: string }
  | { decision: "reject"; note?: string };

export type DecideResult = { ok: true; status: string } | { ok: false; error: string; alreadyDecided?: boolean };

// Compared by value: PostgreSQL jsonb does not keep key order, so comparing JSON text would always say "changed".
function quantitiesChanged(a: Item[], b: Item[]) {
  const text = (items: Item[]) => items.filter((i) => i.qty > 0).map((i) => `${i.supplier_id}:${i.product_id}:${i.qty}`).sort().join();
  return text(a) !== text(b);
}

export async function decideAction(requestId: number, userId: number, storeId: number, d: Decision, baseUrl: string): Promise<DecideResult> {
  const [req] = await db
    .select({ r: s.actionRequests, run: s.agentRuns })
    .from(s.actionRequests)
    .innerJoin(s.agentRuns, eq(s.agentRuns.id, s.actionRequests.runId))
    .where(eq(s.actionRequests.id, requestId));
  if (!req || req.run.storeId !== storeId) return { ok: false, error: "Permintaan tidak ditemukan." };

  const tool = getTool(req.r.toolName);
  if (!tool) return { ok: false, error: "Tool tidak dikenal." };

  // Build the final arguments (owner may have edited quantities) and validate them again.
  let finalArgs = req.r.args as Record<string, unknown>;
  if (d.decision === "approve" && d.editedItems) {
    finalArgs = { ...finalArgs, items: d.editedItems };
  }
  if (d.decision === "approve") {
    const parsed = tool.schema.safeParse(finalArgs);
    if (!parsed.success) return { ok: false, error: "Data yang diubah tidak valid." };
    finalArgs = parsed.data as Record<string, unknown>;
    // Same rules as before asking: an edited order below the supplier minimum stays pending so the owner can fix it.
    const problem = await tool.check?.({ storeId, userId, runId: req.r.runId, baseUrl }, finalArgs as never);
    if (problem) return { ok: false, error: problem };
  }
  const edited = d.decision === "approve" && !!d.editedItems && quantitiesChanged(d.editedItems, (req.r.args as { items?: Item[] }).items ?? []);

  // The atomic claim. Only one request can move it out of "pending".
  const [claimed] = await db
    .update(s.actionRequests)
    .set({
      status: d.decision === "approve" ? "approved" : "rejected",
      decidedBy: userId,
      decidedAt: new Date(),
      decisionNote: d.note ?? null,
      finalArgs,
    })
    .where(and(eq(s.actionRequests.id, requestId), eq(s.actionRequests.status, "pending")))
    .returning();
  if (!claimed) return { ok: false, error: "Permintaan ini sudah diputuskan sebelumnya.", alreadyDecided: true };

  const runId = claimed.runId;
  await addStep(runId, {
    kind: "approval_decision",
    toolName: claimed.toolName,
    callId: claimed.callId,
    payload: { decision: d.decision, edited, note: d.note ?? null, requestId, byUserId: userId },
  });
  await db.insert(s.auditLog).values({
    storeId,
    actor: `user:${userId}`,
    action: d.decision === "approve" ? (edited ? "action_approved_with_edits" : "action_approved") : "action_rejected",
    detail: { requestId, tool: claimed.toolName, note: d.note ?? null, finalArgs: d.decision === "approve" ? finalArgs : undefined },
  });

  let output: unknown;
  if (d.decision === "reject") {
    output = {
      rejected: true,
      note: d.note || "Pemilik menolak tanpa alasan.",
      instruction: "Aksi ini TIDAK dijalankan. Jangan ajukan ulang aksi yang sama kecuali pemilik memintanya.",
    };
  } else {
    try {
      output = await tool.run(
        { storeId, userId, runId, baseUrl, idempotencyKey: claimed.idempotencyKey, actionRequestId: requestId },
        finalArgs as never,
      );
      if (edited) output = { ...(output as object), note: "Pemilik mengubah jumlah sebelum menyetujui; yang dikirim adalah versi editan." };
    } catch (e) {
      output = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const ok = (output as { ok?: boolean }).ok !== false;
    await db
      .update(s.actionRequests)
      .set({ status: ok ? "executed" : "failed", result: output })
      .where(eq(s.actionRequests.id, requestId));
  }

  await addStep(runId, { kind: "tool_result", toolName: claimed.toolName, callId: claimed.callId, payload: { output } });

  // Resume the run only when no other approval of this run is still pending.
  const [{ pending }] = await db
    .select({ pending: sql<number>`count(*)::int` })
    .from(s.actionRequests)
    .where(and(eq(s.actionRequests.runId, runId), eq(s.actionRequests.status, "pending")));
  if (pending === 0) {
    await db.update(s.agentRuns).set({ status: "running", updatedAt: new Date() }).where(and(eq(s.agentRuns.id, runId), eq(s.agentRuns.status, "awaiting_approval")));
  }
  return { ok: true, status: claimed.status };
}
