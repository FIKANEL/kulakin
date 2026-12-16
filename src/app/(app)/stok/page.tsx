import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getInventory, type StockStatus } from "@/lib/store-data";
import { rupiah } from "@/lib/format";
import { Card, PageHeader, StockBadge, Table, th, td, tdNum } from "@/components/ui";

const FILTERS: { key: "semua" | StockStatus; label: string }[] = [
  { key: "semua", label: "Semua" },
  { key: "habis", label: "Habis" },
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
    <>
      <PageHeader title="Stok" description="Stok saat ini, rata-rata laku per minggu (4 minggu terakhir), dan perkiraan berapa hari stok bertahan." />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const count = f.key === "semua" ? all.length : all.filter((r) => r.status === f.key).length;
          return (
            <Link
              key={f.key}
              href={f.key === "semua" ? "/stok" : `/stok?status=${f.key}`}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                active === f.key ? "border-accent bg-accent-soft text-accent-strong" : "border-line bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              {f.label} <span className="tabular-nums text-ink-faint">{count}</span>
            </Link>
          );
        })}
      </div>
      <Card>
        <Table
          head={
            <tr>
              <th className={th}>Produk</th>
              <th className={th}>Kategori</th>
              <th className={`${th} text-right`}>Stok</th>
              <th className={`${th} text-right`}>Min.</th>
              <th className={`${th} text-right`}>Laku/minggu</th>
              <th className={`${th} text-right`}>Cukup untuk</th>
              <th className={`${th} text-right`}>Harga jual</th>
              <th className={th}>Status</th>
            </tr>
          }
        >
          {rows.map((r) => (
            <tr key={r.productId}>
              <td className={td}>
                <p className="font-medium">{r.name}</p>
                <p className="text-xs text-ink-faint">{r.sku}</p>
              </td>
              <td className={`${td} text-ink-muted`}>{r.category}</td>
              <td className={tdNum}>
                {r.qty} <span className="text-ink-faint">{r.unit}</span>
              </td>
              <td className={tdNum}>{r.minStock}</td>
              <td className={tdNum}>{r.avgWeeklySales}</td>
              <td className={tdNum}>{r.daysOfCover === null ? "-" : `${r.daysOfCover} hari`}</td>
              <td className={tdNum}>{rupiah(r.sellPrice)}</td>
              <td className={td}>
                <StockBadge status={r.status} />
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
