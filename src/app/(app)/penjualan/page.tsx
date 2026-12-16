import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSalesSummary, type ProductTrend } from "@/lib/store-data";
import { rupiah, formatDateId, addDays } from "@/lib/format";
import { Card, CardHeader, PageHeader, Table, th, td, tdNum } from "@/components/ui";

function Change({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-ink-faint">-</span>;
  const tone = pct > 5 ? "text-accent-strong" : pct < -5 ? "text-danger" : "text-ink-muted";
  return <span className={tone}>{`${pct > 0 ? "+" : ""}${pct}%`}</span>;
}

function TrendTable({ rows }: { rows: ProductTrend[] }) {
  return (
    <Table
      head={
        <tr>
          <th className={th}>Produk</th>
          <th className={`${th} text-right`}>4 mgg terakhir</th>
          <th className={`${th} text-right`}>4 mgg sebelumnya</th>
          <th className={`${th} text-right`}>Perubahan</th>
        </tr>
      }
    >
      {rows.map((r) => (
        <tr key={r.productId}>
          <td className={td}>{r.name}</td>
          <td className={tdNum}>{r.unitsLast4w}</td>
          <td className={tdNum}>{r.unitsPrev4w}</td>
          <td className={tdNum}>
            <Change pct={r.changePct} />
          </td>
        </tr>
      ))}
    </Table>
  );
}

export default async function SalesPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const data = await getSalesSummary(session.storeId, 10);
  const weeks = [...data.weeklyTotals].reverse(); // oldest first for the chart
  const max = Math.max(...weeks.map((w) => w.revenue), 1);

  return (
    <>
      <PageHeader title="Penjualan" description="Data penjualan sintetis 10 minggu terakhir." />
      <Card>
        <CardHeader title="Omzet per minggu" hint="Setiap batang = 7 hari." />
        <div className="flex h-56 items-end gap-2 px-4 pb-2 pt-6">
          {weeks.map((w) => (
            <div key={w.weekStart} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              <p className="mb-1 truncate text-center text-[10px] tabular-nums text-ink-muted">
                {(w.revenue / 1_000_000).toFixed(1)} jt
              </p>
              <div className="rounded-t bg-accent/80" style={{ height: `${(w.revenue / max) * 100}%` }} title={rupiah(w.revenue)} />
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-line px-4 py-2">
          {weeks.map((w) => (
            <p key={w.weekStart} className="min-w-0 flex-1 truncate text-center text-[10px] text-ink-faint">
              {formatDateId(addDays(w.weekStart, 1))}
            </p>
          ))}
        </div>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Paling laku" hint="Jumlah terjual dalam unit." />
          <TrendTable rows={data.topSellers} />
        </Card>
        <Card>
          <CardHeader title="Paling lambat" hint="Kandidat untuk tidak dibeli ulang atau diturunkan harganya." />
          <TrendTable rows={data.slowMovers} />
        </Card>
      </div>
    </>
  );
}
