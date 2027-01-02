// Human decision on a pending WRITE action.
// Idempotency: the status change pending -> approved/rejected is a single conditional UPDATE,
// so a double click (or two tabs) can only win once. The second call sees "already decided".
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getTool, pricePoItems, sameItems, type OrderItem } from "./tools";
import { limitInNote } from "@/lib/budget";
import { rupiah } from "@/lib/format";
import { addStep, toolError } from "./runner";

export type Decision =
  | // shownTotal = the amount on the order form the owner clicked on
  { decision: "approve"; editedItems?: OrderItem[]; note?: string; shownTotal?: number }
  | { decision: "reject"; note?: string };

export type DecideResult = { ok: true; status: string } | { ok: false; error: string; alreadyDecided?: boolean };

const ALREADY = { ok: false, error: "Nota ini sudah diputuskan sebelumnya, misalnya dari tab lain. Pilihan Anda barusan tidak dipakai.", alreadyDecided: true } as const;

export async function decideAction(requestId: number, userId: number, storeId: number, d: Decision, baseUrl: string): Promise<DecideResult> {
  const [req] = await db
    .select({ r: s.actionRequests, run: s.agentRuns })
    .from(s.actionRequests)
    .innerJoin(s.agentRuns, eq(s.agentRuns.id, s.actionRequests.runId))
    .where(eq(s.actionRequests.id, requestId));
  if (!req || req.run.storeId !== storeId) return { ok: false, error: "Nota ini sudah tidak ada. Mungkin data demo baru direset dari tab lain. Muat ulang halaman ini." };

  if (req.r.status !== "pending" || req.run.status !== "awaiting_approval") return ALREADY;

  const tool = getTool(req.r.toolName);
  if (!tool) return { ok: false, error: "Tool tidak dikenal." };

  // Build the final arguments (owner may have edited quantities) and check them again.
  const asked = (req.r.args as { items?: OrderItem[] }).items ?? [];
  let finalArgs = req.r.args as Record<string, unknown>;
  let edited = false;
  let total = req.r.impactRupiah;
  if (d.decision === "approve") {
    if (d.editedItems) {
      // The owner may change quantities, not smuggle in products the agent never proposed.
      const known = new Set(asked.map((i) => `${i.supplier_id}:${i.product_id}`));
      if (d.editedItems.some((i) => !known.has(`${i.supplier_id}:${i.product_id}`))) return { ok: false, error: "Ada barang yang tidak ada di nota ini." };
      edited = !sameItems(d.editedItems, asked);
      if (edited) finalArgs = { ...finalArgs, items: d.editedItems };
    }
    const parsed = tool.schema.safeParse(finalArgs);
    if (!parsed.success) return { ok: false, error: "Jumlah tidak valid. Paling banyak 10.000 per barang." };
    finalArgs = parsed.data as Record<string, unknown>;
    // Same rules as before asking: an order that breaks them stays pending so the owner can fix it.
    const problem = await tool.check?.({ storeId, userId, runId: req.r.runId, baseUrl }, finalArgs as never).catch((e: unknown) => toolError(e));
    if (problem) return { ok: false, error: problem };
    if (req.r.toolName === "submit_purchase_order") {
      total = (await pricePoItems(storeId, (finalArgs as { items: OrderItem[] }).items)).total;
      const shown = d.shownTotal ?? (edited ? total : req.r.impactRupiah);
      if (shown !== total) return { ok: false, error: `Harga supplier berubah. Total sekarang ${rupiah(total)}, bukan ${rupiah(shown)}. Periksa lagi notanya sebelum menyetujui.` };
    }
  }

  // The atomic claim. Only one request can move it out of "pending".
  const [claimed] = await db
    .update(s.actionRequests)
    .set({
      status: d.decision === "approve" ? "approved" : "rejected",
      decidedBy: userId,
      decidedAt: new Date(),
      decisionNote: d.note ?? null,
      finalArgs,
      impactRupiah: total, // what was really approved, so the history shows the edited amount
    })
    .where(and(eq(s.actionRequests.id, requestId), eq(s.actionRequests.status, "pending")))
    .returning();
  if (!claimed) return ALREADY;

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
    // "Paling Rp 1.000.000": say exactly what to do. Left to itself the model sometimes closed the task instead.
    const limit = limitInNote(d.note ?? "");
    output = {
      rejected: true,
      note: d.note || "Pemilik menolak tanpa alasan.",
      instruction: limit !== null && limit < total
        ? `Aksi ini TIDAK dijalankan. Pemilik menurunkan batas uangnya menjadi ${rupiah(limit)}. Jangan tutup tugas dulu: sekarang panggil draft_purchase_order dengan budget ${limit}, keluarkan barang yang tidak dimau pemilik, lalu ajukan SATU nota baru dari hasilnya. Kalau draft-nya kosong, sampaikan isi note dan tutup tugas.`
        : d.note
        ? "Aksi ini TIDAK dijalankan. Kalau catatan pemilik meminta perubahan, ajukan SATU nota baru: salin items dari pengajuan tadi, ubah HANYA barang yang disebut pemilik persis seperti catatannya (barang yang tidak dimau dihapus, 'cukup 5' berarti qty 5), dan biarkan barang lain apa adanya. Jangan memanggil draft_purchase_order, kecuali pemilik meminta total yang lebih kecil. Kalau catatannya hanya membatalkan, tutup tugas."
        : "Aksi ini TIDAK dijalankan. Jangan ajukan lagi, tutup tugas.",
    };
  } else {
    try {
      output = await tool.run(
        { storeId, userId, runId, baseUrl, actionRequestId: requestId },
        finalArgs as never,
      );
      if (edited) output = { ...(output as object), note: "Pemilik mengubah jumlah sebelum menyetujui; yang dikirim adalah versi editan." };
    } catch (e) {
      output = { ok: false, error: toolError(e) };
    }
    const out = output as { ok?: boolean; totalSent?: number };
    const status = out.ok !== false ? "executed" : out.totalSent ? "partial" : "failed";
    await db
      .update(s.actionRequests)
      .set({ status, result: output })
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
