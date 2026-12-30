import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getInventory, getSalesSummary, getRecentPurchaseOrders, getExpensesSince, type InventoryRow } from "@/lib/store-data";
import { lostSalesNext7Days } from "@/lib/purchase-planner";
import { angka, daysText, rupiah, formatWib, todayWib } from "@/lib/format";
import { resetDemo } from "@/app/actions";
import { ProductArt } from "@/components/product-art";
import { Badge, Page, secondaryButton, wallButton } from "@/components/ui";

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
    .filter((r) => r.status === "habis" || r.status === "kritis" || r.status === "menipis")
    .sort((a, b) => (a.daysWithIncoming ?? 999) - (b.daysWithIncoming ?? 999));
  const critical = low.filter((r) => r.status !== "menipis");
  const slow = inventory.filter((r) => r.status === "berlebih");
  const slowValue = slow.reduce((sum, r) => sum + r.qty * r.sellPrice, 0);
  // weeklyTotals is oldest first, so the last entry is the last 7 days.
  const [lastWeek, thisWeek] = sales.weeklyTotals.slice(-2);
  const change = thisWeek && lastWeek?.revenue ? Math.round(((thisWeek.revenue - lastWeek.revenue) / lastWeek.revenue) * 100) : null;
  const lost = lostSalesNext7Days(inventory, new Map());

  return (
    <>
      {/* The wall of the shop. On phones the shelf comes right after the button, the three facts below it. */}
      <section className="on-wall bg-wall text-white">
        <div className="awning" aria-hidden />
        <div className="mx-auto grid max-w-7xl gap-x-14 gap-y-8 px-4 pt-5 pb-8 md:px-8 md:pt-7 md:pb-10 lg:grid-cols-[24rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <div>
            <h1 className="text-lg leading-snug font-medium">{inventory.some((r) => r.incomingQty > 0) ? "Sesudah pesanan yang sudah dikirim, penjualan" : "Kalau minggu ini tidak kulakan, penjualan"} yang hilang karena stok kosong <span className="whitespace-nowrap">kira-kira</span></h1>
            <p className="mt-2 font-display text-[min(3.75rem,13.8vw)] leading-none whitespace-nowrap text-tag">{rupiah(lost)}</p>
            <p className="mt-3 text-wall-text">
              Nilai omzet, belum dikurangi modal. Dihitung dari rata-rata penjualan 4 minggu dikurangi stok dan pesanan yang sedang dikirim. {critical.length} barang habis dalam 3 hari
              {critical[0] ? `, paling cepat ${critical[0].name}` : ""}.
            </p>
            <Link href={`/asisten?tujuan=${encodeURIComponent(DEFAULT_GOAL)}`} className={`${wallButton} mt-5 w-full sm:w-auto`}>
              Siapkan belanja stok
            </Link>
          </div>

          <div className="lg:row-span-2">
            <h2 className="font-display text-[1.75rem] leading-tight">Yang harus segera dibeli</h2>
            <p className="mt-0.5 text-[15px] text-wall-text">Satu gambar = stok cukup kira-kira satu hari, satu rak = seminggu. Barang yang sudah dipesan ikut dihitung.</p>
            {low.length === 0 ? (
              <p className="mt-4 text-lg">Semua stok cukup untuk seminggu ke depan.</p>
            ) : (
              <ul className="grid gap-x-8 md:grid-cols-2">
                {low.slice(0, 10).map((r) => (
                  <ShelfRow key={r.productId} item={r} />
                ))}
              </ul>
            )}
            {low.length > 10 && (
              <Link href="/stok" className="mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:no-underline">
                Lihat {low.length - 10} barang lain di Stok
              </Link>
            )}
          </div>

          <dl className="self-start border-b border-white/25">
            <Fact label="Omzet 7 hari terakhir" value={thisWeek ? rupiah(thisWeek.revenue) : "-"} note={change === null ? "" : change === 0 ? "sama dengan minggu sebelumnya" : `${change > 0 ? "naik" : "turun"} ${Math.abs(change)}% dari minggu sebelumnya`} />
            <Fact label="Nilai jual barang lambat" value={rupiah(slowValue)} note={`${slow.length} barang dengan stok lebih dari 6 minggu`} />
            <Fact label="Kulakan lewat Kulakin bulan ini" value={rupiah(spentThisMonth)} note="belanja di luar aplikasi tidak tercatat" />
          </dl>
        </div>
      </section>

      <Page className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <h2 className="font-display text-2xl leading-tight">Pesanan terakhir</h2>
          {pos.length === 0 ? (
            <p className="mt-1 text-ink-muted">Belum ada pesanan. Setelah Anda menyetujui nota, pesanan muncul di sini.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {pos.map((po) => (
                <li key={po.id} className="flex items-start justify-between gap-3 py-2.5">
                  <span>
                    <span className="block font-semibold">{po.supplierName}</span>
                    <span className="text-[15px] text-ink-muted">
                      PO-{String(po.id).padStart(4, "0")}, {formatWib(po.createdAt)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="font-semibold">{rupiah(po.total)}</span>
                    <Badge tone={po.status === "sent" ? "ok" : po.status === "failed" ? "danger" : "warn"}>
                      {po.status === "sent" ? "Terkirim" : po.status === "failed" ? "Gagal" : po.status === "unknown" ? "Belum pasti" : "Diproses"}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Two steps without JavaScript: open the box, then confirm. */}
        <details className="self-start">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center font-semibold text-accent underline underline-offset-4 hover:no-underline [&::-webkit-details-marker]:hidden">Reset data demo</summary>
          <form action={resetDemo}>
            <p className="mb-3 text-[15px] text-ink-muted">Semua pesanan dan riwayat di toko demo Anda dihapus, lalu stok kembali ke awal. Toko pengunjung lain tidak berubah.</p>
            <button className={secondaryButton}>Ya, reset toko demo saya</button>
          </form>
        </details>
      </Page>
    </>
  );
}

// One good on its own shelf: seven places for seven days, filled as far as the stock reaches.
function ShelfRow({ item }: { item: InventoryRow }) {
  const days = item.daysWithIncoming ?? 0;
  return (
    <li className="pt-4">
      <span className="grid h-14 grid-cols-7 gap-1 px-1.5 text-[#86bfb0]" aria-hidden>
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <ProductArt key={day} name={item.name} unit={item.unit} fill={Math.max(0, Math.min(1, days - day))} className="mx-auto h-14 max-w-full" />
        ))}
      </span>
      <span className="flex items-center justify-between gap-2 border-b-[5px] border-shelf-edge bg-shelf px-2 py-1 text-[#2a1a04]">
        <span className="min-w-0 leading-snug">
          <b className="font-bold">{item.name}</b>{" "}
          <span className="text-[15px]">
            sisa {angka(item.qty)} {item.unit}
            {item.incomingQty > 0 && `, ${angka(item.incomingQty)} dipesan`}
          </span>
        </span>
        <b className={`shrink-0 rounded px-2 py-0.5 ${item.status === "menipis" ? "bg-white" : "bg-danger text-white"}`}>{item.status === "habis" ? "habis" : daysText(item.daysWithIncoming)}</b>
      </span>
    </li>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-t border-white/25 py-2.5">
      <dt className="text-[15px] text-wall-text">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
      <dd className="col-span-2 text-[15px] text-wall-text">{note}</dd>
    </div>
  );
}
