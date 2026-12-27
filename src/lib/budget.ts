// Reads the budget from the owner's own words, without the LLM.
// Why: the budget limit must come from the owner. If it came from the model, a mistaken model could raise it.
// Rule: exactly one clear amount, and it is about spending. Anything else gives null, and the agent has to ask.
export const MAX_BUDGET = 100_000_000;

const UNIT: Record<string, number> = { ribu: 1_000, rb: 1_000, k: 1_000, juta: 1_000_000, jt: 1_000_000 };
const WORD: Record<string, number> = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 };

// "Rp 1.500.000", "1,5 juta", "400rb", "Rp -5.000". A bare number needs 5 digits, so "2026" and "600 ml" are not money.
const AMOUNT = /(-\s*)?(rp\.?\s*)?(-\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(ribu|rb|juta|jt|k)(?:an)?\b)?/gi;
const LEFTOVER = /\b(juta|ribu|ratus|puluh|belas|jt|rb|setengah)/i; // a number word we could not read
const ABOUT_INCOME = /\b(omzet|omset|penjualan|pendapatan|pemasukan|untung|laba|laku|terjual|kemarin|(minggu|bulan|tahun) lalu)\b/i;

/** The owner's budget in Rupiah, or null when it is missing or unclear. */
export function ownerBudget(goal: string): number | null {
  const text = goal
    .toLowerCase()
    .replace(/\bse(juta|ribu|puluh|ratus)/g, "satu $1")
    .replace(/\b(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\s+(setengah\s+)?(ratus\s+|puluh\s+)?(ribu|juta)/g, (_, w, half, tens, unit) => {
      const n = (WORD[w] + (half ? 0.5 : 0)) * (tens?.startsWith("ratus") ? 100 : tens ? 10 : 1);
      return `${String(n).replace(".", ",")} ${unit}`;
    })
    .replace(/(?<!\d\s*(juta|ribu)\s*)\bsetengah juta/g, "500 ribu");

  const amounts = new Set<number>();
  let rest = text;
  for (const m of text.matchAll(AMOUNT)) {
    const [whole, minus1, rp, minus2, digits, unit] = m;
    const grouped = /^\d{1,3}([.,]\d{3})+$/.test(digits) && (!unit || UNIT[unit] === 1_000); // "1.500rb" is 1.5 million
    const n = grouped ? Number(digits.replace(/[.,]/g, "")) : Number(digits.replace(",", "."));
    if (!rp && !unit && n < 10_000) continue;
    amounts.add(Math.round(n * (unit ? UNIT[unit] : 1)) * (minus1 || minus2 ? -1 : 1));
    rest = rest.replace(whole, " ");
  }
  if (amounts.size !== 1 || LEFTOVER.test(rest) || /\d\s*(-|sampai|s\/d)\s*\d/.test(text)) return null;
  if (ABOUT_INCOME.test(text)) return null;
  return Math.min(Math.max([...amounts][0], 0), MAX_BUDGET);
}
