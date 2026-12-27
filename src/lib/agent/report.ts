// What really happened to the orders of one task, read from the database.
// Why: the model writes the closing words, but it can be wrong. The owner always sees these facts first,
// and the model's text is only added when nothing in it goes against them.
import { eq, asc } from "drizzle-orm";
import { db } from "@/db";
import { amountsIn } from "@/lib/budget";
import * as s from "@/db/schema";

export type OrderFact = { supplier: string; poNumber: string; total: number; status: "sent" | "failed" | "unknown" | "sending"; error: string | null };

const poNumber = (id: number) => `PO-${String(id).padStart(4, "0")}`;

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

const NEGATED = String.raw`\b(tidak|belum|gagal|batal|jangan|akan|bisa|dapat|untuk|sebelum|setelah|kalau|jika|siap)\s+(\S+\s+){0,2}`;
const SENT = String.raw`(terkirim|dikirim(kan)?|diorder|dipesan(kan)?|dibeli(kan)?|diproses|(sudah|telah|berhasil) (\S+ ){0,2}((me(ng|m)?)?(kirim|order|pesan|mesan|beli)|mengirim)(kan)?|saya (kirim|pesan|order)(kan)?|pesanan(nya)? (sudah |telah )?(beres|selesai|masuk|jalan|sukses|berhasil)|masuk ke supplier|barang(nya)? (akan )?(datang|tiba|sampai))\b`;

/**
 * Decides whether the model's closing text may be shown.
 * Strict on purpose: hiding a good text costs little (the facts are on screen), showing a false one costs trust.
 */
export function reportIsSafe(
  text: string,
  ctx: { facts: OrderFact[]; refused: boolean; messageSent: boolean; earlierOrders: boolean; knownNumbers: Set<number>; otherSuppliers: string[] },
): boolean {
  // Refused or failed: the page explains that itself, in words written by code.
  if (ctx.refused || ctx.facts.some((f) => f.status !== "sent")) return false;
  const sent = ctx.facts.length > 0;
  if (/menunggu (persetujuan|keputusan|izin)/i.test(text)) return false; // a finished task has nothing left to approve
  if (amountsIn(text).some((n) => !ctx.knownNumbers.has(n))) return false;
  if (sent && ctx.otherSuppliers.some((name) => text.toLowerCase().includes(name.toLowerCase()))) return false;
  if (sent) return !new RegExp(`${NEGATED}(terkirim|dikirim|diproses)|tidak ada pesanan`, "i").test(text);

  // Nothing was ordered in this task: no sentence may say otherwise.
  return !text.split(/[\n.!;]+/).some((sentence) => {
    if (sentence.includes("?")) return false;
    if (ctx.messageSent && /whatsapp|\bwa\b/i.test(sentence)) return false;
    if (ctx.earlierOrders && /sudah dipesan/i.test(sentence)) return false; // true: goods from an earlier task are on their way
    return new RegExp(SENT, "i").test(sentence.replace(/\btidak ada (pesanan|barang) yang \S+/gi, "").replace(new RegExp(NEGATED + SENT, "gi"), ""));
  });
}

/** Every whole number the tools returned in this task: the only amounts the model can truthfully mention. */
export function numbersIn(value: unknown, into = new Set<number>()): Set<number> {
  if (typeof value === "number") into.add(value);
  else if (typeof value === "string") for (const m of value.matchAll(/\d[\d.]*\d|\d/g)) into.add(Number(m[0].replace(/\./g, "")));
  else if (value && typeof value === "object") for (const v of Object.values(value)) numbersIn(v, into);
  return into;
}
