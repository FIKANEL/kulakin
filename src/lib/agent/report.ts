// What really happened to the orders of one task, read from the database.
// Why: the model writes the closing words, but it can be wrong. The owner always sees these facts first,
// and a closing text that contradicts them is not shown at all.
import { eq, asc } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";

export type OrderFact = { supplier: string; poNumber: string; total: number; status: "sent" | "failed" | "sending"; error: string | null };

export const poNumber = (id: number) => `PO-${String(id).padStart(4, "0")}`;

export async function getOrderFacts(runId: number): Promise<OrderFact[]> {
  const rows = await db
    .select({ id: s.purchaseOrders.id, supplier: s.suppliers.name, total: s.purchaseOrders.total, status: s.purchaseOrders.status, error: s.purchaseOrders.errorMessage })
    .from(s.purchaseOrders)
    .innerJoin(s.actionRequests, eq(s.actionRequests.id, s.purchaseOrders.actionRequestId))
    .innerJoin(s.suppliers, eq(s.suppliers.id, s.purchaseOrders.supplierId))
    .where(eq(s.actionRequests.runId, runId))
    .orderBy(asc(s.purchaseOrders.id));
  return rows.map((r) => ({ supplier: r.supplier, poNumber: poNumber(r.id), total: r.total, status: r.status as OrderFact["status"], error: r.error }));
}

const SAYS_SENT = /\b(terkirim|sudah (di)?(kirim|pesan)|(telah|berhasil) (di)?(kirim|pesan)|sudah dipesankan|sukses)\b/i;
const NOT_REALLY = /\b(tidak|belum|gagal|batal|dibatalkan|jangan|sebelum|kalau|jika|akan|setelah|tanpa|kecuali)\b/i;
const EVERYTHING = /\b(semua|seluruh|kedua|ketiga|keempat)\b/i;
const SAYS_WAITING = /\bmenunggu (persetujuan|keputusan|izin)\b/i;

/** True when the model's closing text claims something about the orders that the database does not confirm. */
export function contradicts(text: string, facts: OrderFact[]): boolean {
  const sent = facts.filter((f) => f.status === "sent").length;
  const failed = facts.length - sent;
  return text.split(/[\n.!?;]+/).some((sentence) => {
    const claimsSent = SAYS_SENT.test(sentence) && !NOT_REALLY.test(sentence);
    if (claimsSent && sent === 0) return true;
    if (claimsSent && failed > 0 && EVERYTHING.test(sentence)) return true;
    return sent > 0 && SAYS_WAITING.test(sentence) && !NOT_REALLY.test(sentence);
  });
}
