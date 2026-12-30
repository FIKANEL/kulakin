// "How many days will this last?" for one line of the nota: seven boxes, one per day, filled with today's stock and with the nota.
// Everything is computed from numbers the agent already read (stock, sales per week) and the supplier's delivery time.
import { angka } from "@/lib/format";

export type StockNow = { qty: number; incoming: number; weekly: number };

const part = (value: number, day: number) => Math.max(0, Math.min(1, value - day)) * 100;

export function DayGauge({ stock, added, leadTimeDays, className = "" }: { stock: StockNow; added: number; leadTimeDays: number; className?: string }) {
  const daily = stock.weekly / 7;
  if (daily <= 0) return <span className={`text-[15px] text-ink-muted ${className}`}>Belum laku 4 minggu ini</span>;
  const now = (stock.qty + stock.incoming) / daily;
  // The goods arrive after the shelf is already empty: the boxes in between stay empty, and the text says when it fills again.
  const late = added > 0 && leadTimeDays > now;
  const from = late ? leadTimeDays : now;
  const until = from + added / daily;
  return (
    <span className={`block text-[15px] max-sm:leading-snug ${className}`}>
      <span className="mb-0.5 flex gap-[3px]" aria-hidden>
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <span key={day} className="relative h-3 max-w-4 min-w-1.5 flex-1 overflow-hidden rounded-[2px] border border-ink-muted bg-white @2xl:h-3.5 @2xl:max-w-[18px]">
            <span className="absolute inset-y-0 left-0 bg-wall" style={{ width: `${part(now, day)}%` }} />
            <span className="nota-stripes absolute inset-y-0" style={{ left: `${part(from, day)}%`, width: `${part(until, day) - part(from, day)}%` }} />
          </span>
        ))}
      </span>
      {added <= 0 ? (
        <>
          <b>{angka(now)} hari</b>, tidak ditambah
        </>
      ) : late ? (
        <>
          {/* Empty first, then filled again: one line on phones, the days in full where there is room. */}
          <b className="text-danger">
            {now > 0 ? (
              <>
                Habis<span className="@lg:hidden"> dulu</span><span className="hidden @lg:inline"> dalam {angka(now)} hari</span>
              </>
            ) : (
              "Kosong"
            )}
          </b>
          , terisi<span className="hidden @lg:inline"> lagi</span> hari ke-{leadTimeDays}<span className="hidden @lg:inline"> saat barang datang</span>
        </>
      ) : (
        <>
          {angka(now)} jadi <b>{angka(until)} hari</b>
        </>
      )}
    </span>
  );
}

export function GaugeLegend() {
  const box = "mr-1.5 inline-block h-3 w-4 rounded-[2px] border border-ink-muted align-[-1px]";
  return (
    <p className="text-[15px] text-ink-muted">
      <b className="font-semibold text-ink">
        Kira-kira <span className="max-sm:hidden">cukup berapa </span>hari<span className="max-sm:hidden">.</span>
        <span className="sm:hidden">:</span>
      </b>
      <span className="max-sm:hidden"> Satu kotak satu hari:</span>{" "}
      <span className="whitespace-nowrap max-sm:mr-1.5">
        <span className={`${box} bg-wall`} />
        stok<span className="max-sm:hidden"> sekarang,</span>
      </span>{" "}
      <span className="whitespace-nowrap max-sm:mr-1.5">
        <span className={`${box} nota-stripes`} />
        <span className="max-sm:hidden">tambahan dari </span>nota ini<span className="max-sm:hidden">,</span>
      </span>{" "}
      <span className="whitespace-nowrap">
        <span className={`${box} bg-white`} />
        <span className="max-sm:hidden">masih </span>kosong<span className="max-sm:hidden">.</span>
      </span>
    </p>
  );
}
