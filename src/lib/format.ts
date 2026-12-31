// Formatting helpers. All user-facing money is Rupiah, all times are WIB (Asia/Jakarta).

// The space does not break, so "Rp" never ends a line without its number.
export function rupiah(n: number): string {
  if (!Number.isFinite(n)) return "-";
  return "Rp\u00a0" + Math.round(n).toLocaleString("id-ID");
}

// Indonesian number: 209,8 and 1.500.
export function angka(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("id-ID", { maximumFractionDigits: digits });
}

// Stock that lasts very long: one sale more or less would swing the number, so no false precision.
export function daysText(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "-";
  const safe = Math.max(0, days);
  return safe > 90 ? "> 90 hari" : `${angka(safe)} hari`;
}

// Today's date in WIB as YYYY-MM-DD.
export function todayWib(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatWib(date: Date | string): string {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(date)) + " WIB"
  );
}

export function formatDateId(isoDate: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(isoDate + "T00:00:00Z"),
  );
}
