// The order shown as a "nota kontan", the receipt form shop owners already know:
// Banyaknya / Nama barang / Harga / Jumlah, one block per supplier. With `stock` it also shows how long each good will last.
// Used for the approval gate (editable), for decided orders (stamped), and as the sample on the login page.
import { angka, rupiah } from "@/lib/format";
import { DayGauge, type StockNow } from "./day-gauge";
import { ProductArt } from "./product-art";
import { QtyInput } from "./qty-input";

export type NotaItem = {
  productId: number;
  productName: string;
  unit: string;
  supplierId: number;
  supplierName: string;
  qty: number;
  packSize: number;
  unitCost: number;
  minOrder: number;
  leadTimeDays: number;
};

export const itemKey = (i: { productId: number; supplierId: number }) => `${i.productId}:${i.supplierId}`;

// Same rules as the server (findOrderProblem in tools.ts), shown while the owner is typing.
export function notaProblem(items: NotaItem[], qty: Record<string, number>): string | null {
  const unreadable = items.find((i) => qty[itemKey(i)] < 0);
  if (unreadable) return `${unreadable.productName}: isi dengan angka bulat, misalnya 12.`;
  const active = items.filter((i) => qty[itemKey(i)] > 0);
  if (active.length === 0) return "Semua jumlah nol. Kalau tidak jadi belanja, pilih Tolak.";
  if (active.some((i) => qty[itemKey(i)] > 10_000)) return "Paling banyak 10.000 per barang.";
  const odd = active.find((i) => qty[itemKey(i)] % i.packSize !== 0);
  if (odd) return `${odd.productName} dijual per ${odd.packSize} ${odd.unit}.`;
  for (const g of groupBySupplier(active)) {
    const total = g.items.reduce((sum, i) => sum + qty[itemKey(i)] * i.unitCost, 0);
    if (total < g.minOrder) return `${g.supplierName}: kurang ${rupiah(g.minOrder - total)} lagi untuk minimum order ${rupiah(g.minOrder)}.`;
  }
  return null;
}

function groupBySupplier(items: NotaItem[]) {
  const map = new Map<number, { supplierId: number; supplierName: string; minOrder: number; leadTimeDays: number; items: NotaItem[] }>();
  for (const i of items) {
    if (!map.has(i.supplierId)) map.set(i.supplierId, { supplierId: i.supplierId, supplierName: i.supplierName, minOrder: i.minOrder, leadTimeDays: i.leadTimeDays, items: [] });
    map.get(i.supplierId)!.items.push(i);
  }
  return [...map.values()];
}

export function Stamp({ text, tone }: { text: string; tone: "ok" | "danger" }) {
  return (
    <span
      className={`stamp inline-block -rotate-4 rounded-md border-4 px-[12px] py-0.5 text-center font-display text-[min(1.5rem,6.2vw)] leading-tight uppercase ${
        tone === "ok" ? "border-accent text-accent" : "border-danger text-danger"
      }`}
    >
      {text}
    </span>
  );
}

const cell = "border-l border-nota-line px-[6px] py-1.5 @lg:px-3 @lg:py-2";

export function NotaTable({
  items,
  qty,
  stock,
  onChange,
  disabled,
}: {
  items: NotaItem[];
  qty: Record<string, number>;
  stock?: Record<number, StockNow>; // by product id, as the agent read it
  onChange?: (key: string, value: number) => void;
  disabled?: boolean;
}) {
  const total = items.reduce((sum, i) => sum + Math.max(0, qty[itemKey(i)] ?? 0) * i.unitCost, 0);
  // One product can come from two suppliers; its shelf fills with both.
  const added = (productId: number) => items.reduce((sum, i) => (i.productId === productId ? sum + Math.max(0, qty[itemKey(i)] ?? 0) : sum), 0);
  const gauge = (i: NotaItem, className: string) => stock?.[i.productId] && <DayGauge stock={stock[i.productId]} added={added(i.productId)} leadTimeDays={i.leadTimeDays} className={className} />;
  let row = 0;
  return (
    <div className="@container">
      <table className="w-full border-y-2 border-accent">
        <thead className="text-left text-[15px] text-accent-strong">
          <tr className="border-b-2 border-accent">
            <th className="px-[8px] py-1 font-semibold @lg:py-1.5 @lg:px-3">
              Banyak<span className="hidden @lg:inline">nya</span>
            </th>
            {/* takes all the width the numbers leave over */}
            <th className={`${cell} w-full py-1 font-semibold @lg:py-1.5`}>Nama barang</th>
            {stock && <th className={`${cell} hidden py-1 font-semibold @lg:py-1.5 @2xl:table-cell`}>
                <span className="block w-38">Kira-kira cukup</span>
              </th>}
            <th className={`${cell} hidden py-1 text-right font-semibold @lg:py-1.5 @lg:table-cell`}>Harga</th>
            <th className={`${cell} py-1 text-right font-semibold @lg:py-1.5`}>Jumlah</th>
          </tr>
        </thead>
        {groupBySupplier(items).map((g) => {
          const subtotal = g.items.reduce((sum, i) => sum + Math.max(0, qty[itemKey(i)] ?? 0) * i.unitCost, 0);
          return (
            <tbody key={g.supplierId} className="border-b-2 border-accent">
              <tr>
                <td colSpan={5} className="px-2 pt-2 pb-1 @lg:px-3">
                  <span className="text-[17px] font-bold">{g.supplierName}</span>
                  <span className="text-[15px] text-ink-muted">
                    {/* phones: one line per supplier; the bar names the minimum order when it is not reached */}
                    <span className="hidden @lg:inline">
                      {" "}
                      {rupiah(subtotal)}, minimum {rupiah(g.minOrder)}
                    </span>
                    , kirim {g.leadTimeDays} hari
                  </span>
                </td>
              </tr>
              {g.items.map((i) => {
                const key = itemKey(i);
                const q = qty[key] ?? 0;
                const now = stock?.[i.productId];
                return (
                  <tr key={key} className="appear border-t border-nota-line" style={{ animationDelay: `${Math.min(row++, 8) * 25}ms` }}>
                    <td className="px-[6px] py-1.5 align-top @lg:px-3 @lg:py-2 @2xl:align-middle">
                      {onChange ? (
                        <QtyInput label={`Jumlah ${i.productName}`} value={q} changed={q !== i.qty} disabled={disabled} onChange={(v) => onChange(key, v)} />
                      ) : (
                        <span className="text-[17px] font-semibold">{angka(q)}</span>
                      )}
                    </td>
                    <td className={cell}>
                      <span className="flex items-start gap-[6px] @lg:gap-3 @2xl:items-center">
                        <ProductArt name={i.productName} unit={i.unit} className="w-[24px] shrink-0 text-ink-faint @lg:w-9" />
                        <span className="min-w-0">
                          <span className="block text-[min(17px,4.4vw)] leading-snug font-semibold">{i.productName}</span>
                          <span className="block text-[15px] text-ink-muted max-sm:leading-snug">
                            {/* the price is for one unit, the pack size is only how many have to be bought together */}
                            <span className="@lg:hidden">
                              {/* "@" is how shop owners write a unit price */}
                              @ {rupiah(i.unitCost)}
                              {i.packSize > 1 ? <>, <span className="whitespace-nowrap">beli per {i.packSize}</span></> : ` per ${i.unit}`}
                            </span>
                            <span className="hidden @lg:inline">{i.packSize > 1 ? `beli per ${i.packSize} ${i.unit}` : i.unit}</span>
                            {now && (
                              <span className="hidden @lg:inline">
                                , sisa {angka(now.qty)}
                                {now.incoming > 0 && `, ${angka(now.incoming)} sudah dipesan`}
                              </span>
                            )}
                          </span>
                          {gauge(i, "mt-1 @2xl:hidden")}
                        </span>
                      </span>
                    </td>
                    {stock && <td className={`${cell} hidden @2xl:table-cell`}>{gauge(i, "")}</td>}
                    <td className={`${cell} hidden text-right align-top text-ink-muted @lg:table-cell @2xl:align-middle`}>{angka(i.unitCost)}</td>
                    <td className={`${cell} text-right align-top text-[17px] font-semibold @2xl:align-middle`}>{q > 10_000 ? "-" : angka(Math.max(0, q) * i.unitCost)}</td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
        <tfoot>
          <tr>
            <td colSpan={5} className="px-[8px] py-2 @lg:px-3">
              <span className="flex items-baseline justify-between font-bold">
                Jumlah <Total value={total} className="text-[min(1.5rem,7vw)]" />
              </span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// The amount rolls in when it changes, so the owner notices that editing a line changed the total.
export function Total({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`font-display whitespace-nowrap ${className}`}>
      <span key={value} className="roll">
        {rupiah(value)}
      </span>
    </span>
  );
}
