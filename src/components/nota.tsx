// The order shown as a "nota kontan", the receipt form shop owners already know:
// Banyaknya / Nama barang / Harga / Jumlah, one block per supplier.
// Used for the approval gate (editable), for decided orders (stamped), and as the sample on the login page.
import { angka, rupiah } from "@/lib/format";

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
      className={`inline-block -rotate-3 rounded-sm border-[3px] px-2.5 py-0.5 text-lg font-extrabold uppercase ${
        tone === "ok" ? "border-accent text-accent" : "border-danger text-danger"
      }`}
    >
      {text}
    </span>
  );
}

export function NotaTable({
  items,
  qty,
  onChange,
  disabled,
}: {
  items: NotaItem[];
  qty: Record<string, number>;
  onChange?: (key: string, value: number) => void;
  disabled?: boolean;
}) {
  const total = items.reduce((sum, i) => sum + (qty[itemKey(i)] ?? 0) * i.unitCost, 0);
  return (
    <table className="w-full border-y-2 border-accent text-[15px]">
      <thead className="text-left text-sm text-accent-strong">
        <tr className="border-b border-accent">
          <th className="w-20 px-2 py-1.5 font-medium sm:w-24 sm:px-3">Banyak<span className="hidden sm:inline">nya</span></th>
          <th className="border-l border-nota-line px-3 py-1.5 font-medium">Nama barang</th>
          <th className="hidden border-l border-nota-line px-3 py-1.5 text-right font-medium sm:table-cell">Harga</th>
          <th className="border-l border-nota-line px-3 py-1.5 text-right font-medium">Jumlah</th>
        </tr>
      </thead>
      {groupBySupplier(items).map((g) => {
        const subtotal = g.items.reduce((sum, i) => sum + (qty[itemKey(i)] ?? 0) * i.unitCost, 0);
        return (
          <tbody key={g.supplierId} className="border-b border-accent">
            <tr>
              <td colSpan={4} className="px-3 pt-2.5 pb-1">
                <span className="font-bold">{g.supplierName}</span>
                <span className="text-sm text-ink-muted">
                  {" "}
                  {rupiah(subtotal)}, minimum {rupiah(g.minOrder)}, sampai {g.leadTimeDays} hari lagi
                </span>
              </td>
            </tr>
            {g.items.map((i) => {
              const key = itemKey(i);
              const q = qty[key] ?? 0;
              return (
                <tr key={key} className="border-t border-nota-line">
                  <td className="px-2 py-1.5 align-top sm:px-3">
                    {onChange ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label={`Jumlah ${i.productName}`}
                        min={0}
                        step={i.packSize}
                        value={String(q)}
                        onFocus={(e) => e.target.select()} // typing replaces the number instead of adding to it
                        disabled={disabled}
                        onChange={(e) => onChange(key, Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                        className={`h-10 w-[4.5rem] rounded-sm border bg-surface px-2 text-right tabular-nums ${q !== i.qty ? "border-danger font-bold" : "border-nota-line"}`}
                      />
                    ) : (
                      <span className="tabular-nums">{angka(q)}</span>
                    )}
                  </td>
                  <td className="border-l border-nota-line px-3 py-1.5">
                    {i.productName}
                    <span className="block text-sm text-ink-muted">
                      <span className="sm:hidden">{rupiah(i.unitCost)}, </span>
                      {i.packSize > 1 ? `per ${i.packSize} ${i.unit}` : i.unit}
                    </span>
                  </td>
                  <td className="hidden border-l border-nota-line px-3 py-1.5 text-right align-top tabular-nums sm:table-cell">{angka(i.unitCost)}</td>
                  <td className="border-l border-nota-line px-3 py-1.5 text-right align-top tabular-nums">{angka(q * i.unitCost)}</td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
      <tfoot>
        <tr>
          <td colSpan={4} className="px-3 py-2">
            <span className="flex items-baseline justify-between font-bold">
              Jumlah <span className="text-lg tabular-nums">{rupiah(total)}</span>
            </span>
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
