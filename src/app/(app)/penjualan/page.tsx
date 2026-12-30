import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSalesSummary, type ProductTrend } from "@/lib/store-data";
import { angka, rupiah, formatDateId } from "@/lib/format";
import { Card, CardHeader, Page, PageHeader, Table, th, td, tdNum } from "@/components/ui";

export const metadata = { title: "Penjualan" };

function Change({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-ink-faint">-</span>;
  const tone = pct > 5 ? "text-ok" : pct < -5 ? "text-danger" : "text-ink-muted";
  return <span className={tone}>{`${pct > 0 ? "+" : ""}${pct}%`}</span>;
}

function TrendTable({ rows, showChange }: { rows: ProductTrend[]; showChange: boolean }) {
  return (
    <Table
      head={
        <tr>
          <th className={th}>Barang</th>
          <th className={`${th} text-right`}>4 minggu ini</th>
          <th className={`${th} hidden text-right xl:table-cell`}>Sebelumnya</th>
          {showChange && <th className={`${th} text-right`}>Perubahan</th>}
        </tr>
      }
    >
      {rows.map((r) => (
        <tr key={r.productId}>
          <td className={`${td} font-semibold`}>{r.name}</td>
          <td className={tdNum}>{angka(r.unitsLast4w)}</td>
          <td className={`${tdNum} hidden xl:table-cell`}>{angka(r.unitsPrev4w)}</td>
          {showChange && (
            <td className={tdNum}>
              <Change pct={r.changePct} />
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}

export default async function SalesPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const data = await getSalesSummary(session.storeId, 10);
  const weeks = data.weeklyTotals; // oldest first
  const max = Math.max(...weeks.map((w) => w.revenue), 1);

  return (
    <Page>
      <PageHeader title="Penjualan" description="Omzet 10 minggu terakhir. Hari ini belum dihitung karena toko masih buka." />
      <Card>
        <CardHeader title="Omzet per minggu" hint="Dalam juta rupiah. Batang paling kanan adalah minggu terakhir." />
        <ol className="flex gap-1.5 px-4 pt-4 pb-3 sm:gap-3">
          {weeks.map((w, i) => (
            <li key={w.weekStart} className="min-w-0 flex-1 text-center text-[13px] sm:text-[15px]">
              <div className="flex h-44 flex-col justify-end" title={rupiah(w.revenue)}>
                <span className={i === weeks.length - 1 ? "font-bold" : "text-ink-muted"}>{angka(w.revenue / 1_000_000)}</span>
                {/* 152px = chart height minus the label row; bars always start at zero */}
                <div className={i === weeks.length - 1 ? "bg-wall" : "bg-[#9cc4b6]"} style={{ height: `${Math.round((w.revenue / max) * 152)}px` }} />
              </div>
              <span className="mt-1.5 hidden border-t border-line pt-1.5 text-ink-muted sm:block">{formatDateId(w.weekStart)}</span>
            </li>
          ))}
        </ol>
        <p className="border-t border-line px-4 py-2 text-[15px] text-ink-muted sm:hidden">
          {formatDateId(weeks[0].weekStart)} sampai kemarin
        </p>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Paling laku" hint="Jumlah terjual, dibanding 4 minggu sebelumnya." />
          <TrendTable rows={data.topSellers} showChange />
        </Card>
        <Card>
          <CardHeader title="Paling lambat" hint="Jangan dibeli lagi sampai stoknya turun." />
          <TrendTable rows={data.slowMovers} showChange={false} />
        </Card>
      </div>
    </Page>
  );
}
