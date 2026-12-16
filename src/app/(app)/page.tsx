import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, RotateCcw } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getInventory, getSalesSummary, getRecentPurchaseOrders, getExpensesSince } from "@/lib/store-data";
import { rupiah, formatWib, todayWib } from "@/lib/format";
import { resetDemo } from "@/app/actions";
import { Card, CardHeader, PageHeader, Stat, StockBadge, Table, th, td, tdNum, Badge, EmptyState } from "@/components/ui";

export default async function SummaryPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const [inventory, sales, pos] = await Promise.all([
    getInventory(session.storeId),
    getSalesSummary(session.storeId, 4),
    getRecentPurchaseOrders(session.storeId, 5),
  ]);
  const monthStart = todayWib().slice(0, 8) + "01";
  const spentThisMonth = await getExpensesSince(session.storeId, monthStart);

  const critical = inventory
    .filter((r) => r.status === "habis" || r.status === "menipis")
    .sort((a, b) => (a.daysOfCover ?? 999) - (b.daysOfCover ?? 999));
  const slow = inventory.filter((r) => r.status === "berlebih");
  const slowValue = slow.reduce((sum, r) => sum + r.qty * r.sellPrice, 0);
  const [thisWeek, lastWeek] = sales.weeklyTotals;
  const change = thisWeek && lastWeek && lastWeek.revenue > 0 ? Math.round(((thisWeek.revenue - lastWeek.revenue) / lastWeek.revenue) * 100) : null;

  return (
    <>
      <PageHeader
        title="Ringkasan toko"
        description="Kondisi stok dan penjualan berdasarkan data 4 minggu terakhir."
        action={
          <Link href="/asisten" className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong">
            Siapkan belanja stok <ArrowRight size={16} aria-hidden />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Omzet 7 hari"
          value={thisWeek ? rupiah(thisWeek.revenue) : "-"}
          sub={change === null ? "" : `${change >= 0 ? "+" : ""}${change}% dari minggu lalu`}
        />
        <Stat label="Stok kritis" value={`${critical.length} produk`} sub="habis atau kurang dari 7 hari" />
        <Stat label="Stok lambat" value={`${slow.length} produk`} sub={`${rupiah(slowValue)} nilai jual mengendap`} />
        <Stat label="Belanja stok bulan ini" value={rupiah(spentThisMonth)} sub="dari pesanan yang terkirim" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Perlu segera dibeli" hint="Diurutkan dari stok yang paling cepat habis." />
          {critical.length === 0 ? (
            <EmptyState>Semua stok aman.</EmptyState>
          ) : (
            <Table
              head={
                <tr>
                  <th className={th}>Produk</th>
                  <th className={`${th} text-right`}>Stok</th>
                  <th className={`${th} text-right`}>Laku/minggu</th>
                  <th className={`${th} text-right`}>Cukup untuk</th>
                  <th className={th}>Status</th>
                </tr>
              }
            >
              {critical.slice(0, 10).map((r) => (
                <tr key={r.productId}>
                  <td className={td}>{r.name}</td>
                  <td className={tdNum}>
                    {r.qty} {r.unit}
                  </td>
                  <td className={tdNum}>{r.avgWeeklySales}</td>
                  <td className={tdNum}>{r.daysOfCover === null ? "-" : `${r.daysOfCover} hari`}</td>
                  <td className={td}>
                    <StockBadge status={r.status} />
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Pesanan terakhir" />
            {pos.length === 0 ? (
              <EmptyState>Belum ada pesanan ke supplier.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {pos.map((po) => (
                  <li key={po.id} className="px-4 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">PO-{String(po.id).padStart(4, "0")}</span>
                      <Badge tone={po.status === "sent" ? "accent" : po.status === "failed" ? "danger" : "warn"}>
                        {po.status === "sent" ? "Terkirim" : po.status === "failed" ? "Gagal" : "Diproses"}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {po.supplierName} · {rupiah(po.total)}
                    </p>
                    <p className="text-xs text-ink-faint">{formatWib(po.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="text-sm font-semibold">Data demo</h2>
            <p className="mt-1 text-xs text-ink-muted">Kembalikan stok, penjualan, dan riwayat ke kondisi awal.</p>
            <form action={resetDemo} className="mt-3">
              <button className="inline-flex items-center gap-2 rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-sunken">
                <RotateCcw size={14} aria-hidden /> Reset data demo
              </button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
