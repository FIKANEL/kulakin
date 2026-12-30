import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getInventory, type StockStatus } from "@/lib/store-data";
import { angka, daysText, rupiah } from "@/lib/format";
import { ProductArt } from "@/components/product-art";
import { Card, EmptyState, Page, PageHeader, StockBadge, Table, th, td, tdNum } from "@/components/ui";

export const metadata = { title: "Stok" };

const FILTERS: { key: "semua" | StockStatus; label: string }[] = [
  { key: "semua", label: "Semua" },
  { key: "habis", label: "Habis" },
  { key: "kritis", label: "Kritis" },
  { key: "menipis", label: "Menipis" },
  { key: "aman", label: "Aman" },
  { key: "berlebih", label: "Berlebih" },
];

export default async function StockPage({ searchParams }: PageProps<"/stok">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const { status } = await searchParams;
  const active = (typeof status === "string" ? status : "semua") as (typeof FILTERS)[number]["key"];
  const all = await getInventory(session.storeId);
  const rows = active === "semua" ? all : all.filter((r) => r.status === active);

  return (
    <Page>
      <PageHeader title="Stok" description="Kritis berarti habis dalam 3 hari, menipis dalam 7 hari, berlebih kalau cukup lebih dari 6 minggu. Barang yang sudah dipesan ikut dihitung." />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = f.key === "semua" ? all.length : all.filter((r) => r.status === f.key).length;
          return (
            <Link
              key={f.key}
              href={f.key === "semua" ? "/stok" : `/stok?status=${f.key}`}
              aria-current={active === f.key ? "true" : undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border-2 px-3 ${
                active === f.key ? "border-wall bg-wall font-bold text-white" : "border-line bg-surface text-ink hover:bg-sunken"
              }`}
            >
              {f.label} <span>{count}</span>
            </Link>
          );
        })}
      </div>
      <Card>
        <Table
          head={
            <tr>
              <th className={th}>Barang</th>
              <th className={`${th} hidden xl:table-cell`}>Kategori</th>
              <th className={`${th} hidden text-right sm:table-cell`}>Stok</th>
              <th className={`${th} hidden text-right xl:table-cell`}>Minimum</th>
              <th className={`${th} hidden text-right lg:table-cell`}>Laku per minggu</th>
              <th className={`${th} text-right`}>Habis dalam</th>
              <th className={`${th} hidden text-right lg:table-cell`}>Harga jual</th>
              <th className={`${th} hidden sm:table-cell`}>Status</th>
            </tr>
          }
        >
          {rows.map((r) => (
            <tr key={r.productId}>
              <td className={td}>
                <span className="flex items-center gap-3">
                  <ProductArt name={r.name} unit={r.unit} className="w-7 shrink-0 text-ink-faint" />
                  <span className="leading-snug">
                    <span className="font-semibold">{r.name}</span>
                    {/* phones: the stock goes under the name, so the name keeps its width */}
                    <span className="block text-[15px] text-ink-muted sm:hidden">
                      {angka(r.qty)} {r.unit}
                      {r.incomingQty > 0 && `, +${angka(r.incomingQty)} dipesan`}
                    </span>
                  </span>
                </span>
              </td>
              <td className={`${td} hidden text-ink-muted xl:table-cell`}>{r.category}</td>
              <td className={`${tdNum} hidden sm:table-cell`}>
                {angka(r.qty)} <span className="text-ink-muted">{r.unit}</span>
                {r.incomingQty > 0 && <span className="block text-[15px] text-ink-muted">+{angka(r.incomingQty)} dipesan</span>}
              </td>
              <td className={`${tdNum} hidden xl:table-cell`}>{angka(r.minStock)}</td>
              <td className={`${tdNum} hidden lg:table-cell`}>{angka(r.avgWeeklySales)}</td>
              <td className={tdNum}>
                {daysText(r.daysWithIncoming)}
                <span className="mt-0.5 block sm:hidden">
                  <StockBadge status={r.status} />
                </span>
              </td>
              <td className={`${tdNum} hidden lg:table-cell`}>{rupiah(r.sellPrice)}</td>
              <td className={`${td} hidden sm:table-cell`}>
                <StockBadge status={r.status} />
              </td>
            </tr>
          ))}
        </Table>
        {rows.length === 0 && <EmptyState>Tidak ada barang dengan status ini.</EmptyState>}
      </Card>
    </Page>
  );
}
