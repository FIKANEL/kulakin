// Reads the budget from the owner's own words, without the LLM.
// Why: the budget limit must come from the owner. If it came from the model, a mistaken model could raise it.
export const MAX_BUDGET = 100_000_000;

const UNIT: Record<string, number> = { ribu: 1_000, rb: 1_000, k: 1_000, juta: 1_000_000, jt: 1_000_000 };
// "Rp 1.500.000", "1,5 juta", "400rb", "Rp -5.000". A bare number needs "Rp" or at least 4 digits ("5 kg" is not money).
const AMOUNT = /(-\s*)?(rp\.?\s*)?(-\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(ribu|rb|juta|jt|k)\b)?/gi;
const KEYWORD = /(budget|anggaran|modal|dana|uang(nya)?|maksimal|maks|total)\W*(\w+\W+){0,3}$/i;

/** The owner's budget in Rupiah, or null when none is stated (or it is unclear which amount is the budget). */
export function ownerBudget(goal: string): number | null {
  const text = goal.replace(/\bsejuta\b/gi, "1 juta").replace(/\bsetengah juta\b/gi, "500 ribu");
  const found: { value: number; keyword: boolean }[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [, minus1, rp, minus2, digits, unit] = m;
    const grouped = /^\d{1,3}([.,]\d{3})+$/.test(digits) && !unit;
    const n = grouped ? Number(digits.replace(/[.,]/g, "")) : Number(digits.replace(",", "."));
    if (!rp && !unit && n < 1_000) continue;
    const value = Math.round(n * (unit ? UNIT[unit.toLowerCase()] : 1)) * (minus1 || minus2 ? -1 : 1);
    found.push({ value, keyword: KEYWORD.test(text.slice(0, m.index)) });
  }
  const named = found.filter((f) => f.keyword);
  const pick = named.length === 1 ? named[0] : found.length === 1 ? found[0] : null;
  return pick ? Math.min(Math.max(pick.value, 0), MAX_BUDGET) : null;
}
