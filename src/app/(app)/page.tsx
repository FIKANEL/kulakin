import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { stockStatus, getInventory, getSalesSummary, getRecentPurchaseOrders, getExpensesSince } from "@/lib/store-data";
import { lostSalesNext7Days } from "@/lib/purchase-planner";
import { angka, daysText, rupiah, formatWib, todayWib } from "@/lib/format";
import { resetDemo } from "@/app/actions";
import { Card, CardHeader, StockBadge, Table, th, td, tdNum, Badge, EmptyState, primaryButton, secondaryButton } from "@/components/ui";

export const metadata = { title: "Ringkasan" };

const DEFAULT_GOAL = "Siapkan belanja stok minggu ini, budget Rp 1.500.000.";

export default async function SummaryPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const [inventory, sales, pos, spentThisMonth] = await Promise.all([
    getInventory(session.storeId),
    getSalesSummary(session.storeId, 4),
    getRecentPurchaseOrders(session.storeId, 5),
    getExpensesSince(session.storeId, todayWib().slice(0, 8) + "01"),
  ]);

  const low = inventory
    .map((r) => ({ ...r, need: stockStatus(r.qty + r.incomingQty, r.minStock, r.daysWithIncoming) })) // what is on its way counts
    .filter((r) => r.need === "habis" || r.need === "kritis" || r.need === "menipis")
    .sort((a, b) => (a.daysWithIncoming ?? 999) - (b.daysWithIncoming ?? 999));
  const critical = low.filter((r) => r.need !== "menipis");
  const slow = inventory.filter((r) => r.status === "berlebih");
  const slowValue = slow.reduce((sum, r) => sum + r.qty * r.sellPrice, 0);
  // weeklyTotals is oldest first, so the last entry is the last 7 days.
  const [lastWeek, thisWeek] = sales.weeklyTotals.slice(-2);
  const change = thisWeek && lastWeek?.revenue ? Math.round(((thisWeek.revenue - lastWeek.revenue) / lastWeek.revenue) * 100) : null;
  const lost = lostSalesNext7Days(
    inventory.map((r) => ({ ...r, name: r.name })),
    new Map(),
  );

  return (
    <>
      <section className="flex flex-col gap-5 border-b-2 border-accent pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[15px] text-ink-muted">Kalau minggu ini tidak kulakan, penjualan yang hilang karena stok kosong kira-kira</h1>
          <p className="mt-1 text-4xl font-extrabold tabular-nums sm:text-5xl">{rupiah(lost)}</p>
          <p className="mt-2 max-w-xl text-[15px] text-ink-muted">
            Nilai omzet, belum dikurangi modal. Dihitung dari rata-rata penjualan 4 minggu dikurangi stok dan pesanan yang sedang dikirim. {critical.length} barang habis dalam 3 hari
            {critical[0] ? `, paling cepat ${critical[0].name}` : ""}.
          </p>
        </div>
        <Link href={`/asisten?tujuan=${encodeURIComponent(DEFAULT_GOAL)}`} className={`${primaryButton} shrink-0`}>
          Siapkan belanja stok
        </Link>
      </section>

      <dl className="grid grid-cols-1 border-b border-line sm:grid-cols-3 sm:divide-x sm:divide-line">
        <Fact label="Omzet 7 hari terakhir" value={thisWeek ? rupiah(thisWeek.revenue) : "-"} note={change === null ? "" : change === 0 ? "sama dengan minggu sebelumnya" : `${change > 0 ? "naik" : "turun"} ${Math.abs(change)}% dari minggu sebelumnya`} />
        <Fact label="Nilai jual barang lambat" value={rupiah(slowValue)} note={`${slow.length} barang dengan stok lebih dari 6 minggu`} />
        <Fact label="Kulakan lewat Kulakin bulan ini" value={rupiah(spentThisMonth)} note="belanja di luar aplikasi tidak tercatat" />
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Yang harus segera dibeli" hint="Paling cepat habis di atas. Barang yang sudah dipesan ikut dihitung." />
          {low.length === 0 ? (
            <EmptyState>Semua stok cukup untuk seminggu ke depan.</EmptyState>
          ) : (
            <Table
              head={
                <tr>
                  <th className={th}>Barang</th>
                  <th className={`${th} text-right`}>Stok</th>
                  <th className={`${th} hidden text-right xl:table-cell`}>Laku per minggu</th>
                  <th className={`${th} text-right`}>Habis dalam</th>
                  <th className={`${th} hidden sm:table-cell`}>Status</th>
                </tr>
              }
            >
              {low.slice(0, 10).map((r) => (
                <tr key={r.productId}>
                  <td className={td}>{r.name}</td>
                  <td className={tdNum}>
                    {angka(r.qty)} <span className="text-ink-faint">{r.unit}</span>
                    {r.incomingQty > 0 && <span className="block text-sm text-ink-muted">+{angka(r.incomingQty)} dipesan</span>}
                  </td>
                  <td className={`${tdNum} hidden xl:table-cell`}>{angka(r.avgWeeklySales)}</td>
                  <td className={`${tdNum} ${r.need === "menipis" ? "" : "font-bold text-danger"}`}>{daysText(r.daysWithIncoming)}</td>
                  <td className={`${td} hidden sm:table-cell`}>
                    <StockBadge status={r.need} />
                  </td>
                </tr>
              ))}
            </Table>
          )}
          {low.length > 10 && (
            <p className="border-t border-line px-4 py-3 text-[15px]">
              <Link href="/stok" className="font-medium text-accent underline underline-offset-2">
                Lihat {low.length - 10} barang lain di Stok
              </Link>
            </p>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Pesanan terakhir" />
            {pos.length === 0 ? (
              <EmptyState>Belum ada pesanan. Setelah Anda menyetujui nota, pesanan muncul di sini.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {pos.map((po) => (
                  <li key={po.id} className="px-4 py-2.5 text-[15px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{po.supplierName}</span>
                      <Badge tone={po.status === "sent" ? "ok" : po.status === "failed" ? "danger" : "warn"}>
                        {po.status === "sent" ? "Terkirim" : po.status === "failed" ? "Gagal" : po.status === "unknown" ? "Belum pasti" : "Diproses"}
                      </Badge>
                    </div>
                    <p className="tabular-nums">{rupiah(po.total)}</p>
                    <p className="text-sm text-ink-muted">
                      PO-{String(po.id).padStart(4, "0")}, {formatWib(po.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Two steps without JavaScript: open the box, then confirm. */}
          <details className="px-1">
            <summary className="w-fit cursor-pointer py-2 text-[15px] font-medium text-accent underline underline-offset-2">Reset data demo</summary>
            <form action={resetDemo} className="mt-1">
              <p className="mb-2 text-sm text-ink-muted">Semua pesanan dan riwayat di toko demo Anda dihapus, lalu stok kembali ke awal. Toko pengunjung lain tidak berubah.</p>
              <button className={`${secondaryButton} text-[15px]`}>Ya, reset toko demo saya</button>
            </form>
          </details>
        </div>
      </div>
    </>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="border-t border-line py-4 first:border-t-0 sm:border-t-0 sm:px-5 sm:first:pl-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-xl font-bold tabular-nums">{value}</dd>
      <dd className="text-sm text-ink-muted">{note}</dd>
    </div>
  );
}
