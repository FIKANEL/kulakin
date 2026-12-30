// What the agent FOUND in each step, in the owner's words. Every number comes from the tool's own output (`entry.output`);
// nothing here is written by the model. Unknown or unexpected output shows no sentence, the raw data stays available.
import type { ReactNode } from "react";
import type { TraceEntry } from "@/lib/agent/state";
import type { StockNow } from "@/components/day-gauge";
import { ProductArt } from "@/components/product-art";
import { angka, rupiah } from "@/lib/format";

export type ToolEntry = Extract<TraceEntry, { type: "tool" }>;

type Product = { id: number; name: string; unit: string; stock: number; incoming: number; avgWeeklySales: number; status: string };
type Inventory = { count: number; products: Product[] };
type Sales = { weeklyTotals: { revenue: number }[]; topSellers: { name: string; unitsLast4w: number }[] };
type Prices = { suppliers: { name: string; suspiciousNote: boolean }[]; products: { offers: unknown[] }[] };
type Draft = { budget: number; total: number; lines: { productId: number }[]; deferred: { productId: number }[]; combinationsChecked: number; combinationsBelowMinOrder: number };
type Sent = { results: { status: string }[]; totalSent: number };

// Some orders arrived and some did not: neither "sent" nor "failed" would be true.
export function partlySent(entry: ToolEntry) {
  const results = outputOf<Sent>(entry, "results")?.results ?? [];
  return results.some((r) => r.status === "sent") && results.some((r) => r.status !== "sent");
}

const daysLeft = (p: Product) => (p.avgWeeklySales > 0 ? ((p.stock + p.incoming) / p.avgWeeklySales) * 7 : Infinity);

function outputOf<T>(entry: ToolEntry, key: keyof T): T | null {
  const out = entry.output as T | undefined;
  return out && typeof out === "object" && out[key] !== undefined ? out : null;
}

// Stock per product as the agent read it, for the seven boxes on the nota.
export function stockFrom(trace: TraceEntry[]): Record<number, StockNow> | undefined {
  const read = trace.filter((t): t is ToolEntry => t.type === "tool" && t.name === "get_inventory" && t.state === "done");
  const products = read.flatMap((t) => outputOf<Inventory>(t, "products")?.products ?? []);
  if (products.length === 0) return undefined;
  return Object.fromEntries(products.map((p) => [p.id, { qty: p.stock, incoming: p.incoming, weekly: p.avgWeeklySales }]));
}

function inventory(entry: ToolEntry): ReactNode {
  const out = outputOf<Inventory>(entry, "products");
  if (!out) return null;
  const urgent = out.products.filter((p) => p.status === "habis" || p.status === "kritis").sort((a, b) => daysLeft(a) - daysLeft(b));
  if (urgent.length === 0) {
    const slow = out.products.filter((p) => p.status === "berlebih").length;
    return slow ? `${slow} barang stoknya cukup lebih dari 6 minggu.` : `${out.products.length} barang dibaca. Tidak ada yang habis dalam 3 hari.`;
  }
  const first = urgent[0];
  return (
    <>
      <b>
        {urgent.length} dari {out.products.length} barang
      </b>{" "}
      habis dalam 3 hari. Paling cepat {first.name}, sisa {angka(first.stock)} {first.unit}.
      <span className="mt-2 flex gap-1.5">
        {urgent.slice(0, 8).map((p) => (
          <ProductArt key={p.id} name={p.name} unit={p.unit} className="w-8 text-ink-faint" />
        ))}
      </span>
    </>
  );
}

function sales(entry: ToolEntry): ReactNode {
  const out = outputOf<Sales>(entry, "topSellers");
  const top = out?.topSellers[0];
  const week = out?.weeklyTotals?.at(-1);
  if (!top) return null;
  return (
    <>
      Paling laku <b>{top.name}</b>, {angka(top.unitsLast4w)} terjual dalam 4 minggu.{week && ` Omzet minggu terakhir ${rupiah(week.revenue)}.`}
    </>
  );
}

function prices(entry: ToolEntry): ReactNode {
  const out = outputOf<Prices>(entry, "suppliers");
  if (!out) return null;
  const several = out.products.filter((p) => p.offers.length > 1).length;
  const odd = out.suppliers.filter((x) => x.suspiciousNote).map((x) => x.name);
  return (
    <>
      Harga <b>{out.suppliers.length} supplier</b> dibaca. {several} barang dijual di lebih dari satu tempat.
      {odd.length > 0 && ` Catatan dari ${odd.join(" dan ")} berisi kalimat seperti perintah.`}
    </>
  );
}

function draft(entry: ToolEntry): ReactNode {
  const out = outputOf<Draft>(entry, "lines");
  if (!out) return null;
  const bought = new Set(out.lines.map((l) => l.productId));
  const left = out.deferred.filter((d) => !bought.has(d.productId)).length;
  return (
    <>
      <b>{out.combinationsChecked} kombinasi supplier</b> dicoba{out.combinationsBelowMinOrder > 0 && `, ${out.combinationsBelowMinOrder} gugur karena minimum order`}. Hasilnya {out.lines.length} barang,{" "}
      {rupiah(out.total)} dari {rupiah(out.budget)}.{left > 0 && ` ${left} barang belum kebagian.`}
    </>
  );
}

function submit(entry: ToolEntry): ReactNode {
  if (entry.state === "awaiting_approval") return "Agen berhenti di sini. Tidak ada yang dikirim sebelum Anda setuju.";
  if (entry.state === "rejected") return "Tidak dikirim.";
  const out = outputOf<Sent>(entry, "results");
  if (!out) return null;
  const sent = out.results.filter((r) => r.status === "sent").length;
  return sent === out.results.length ? `${sent} pesanan terkirim, ${rupiah(out.totalSent)}.` : `${sent} dari ${out.results.length} pesanan terkirim.`;
}

export function finding(entry: ToolEntry): ReactNode {
  if (entry.name === "submit_purchase_order") return submit(entry);
  if (entry.name === "send_notification") return entry.state === "awaiting_approval" ? "Agen berhenti di sini. Tidak ada pesan sebelum Anda setuju." : entry.state === "approved" ? "Dicatat di aplikasi sebagai simulasi." : null;
  if (entry.state !== "done") return null;
  if (entry.name === "get_inventory") return inventory(entry);
  if (entry.name === "get_sales_summary") return sales(entry);
  if (entry.name === "get_supplier_prices") return prices(entry);
  if (entry.name === "draft_purchase_order") return draft(entry);
  return null;
}
