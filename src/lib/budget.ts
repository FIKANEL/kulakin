// Reads the budget from the owner's own words, without the LLM.
// Why: the budget limit must come from the owner. If it came from the model, a mistaken model could raise it.
// Rule: exactly one clear amount, and it is about spending. Anything else gives null, and the agent has to ask.
export const MAX_BUDGET = 100_000_000;

const UNIT: Record<string, number> = { ribu: 1_000, rb: 1_000, k: 1_000, juta: 1_000_000, jt: 1_000_000 };
const WORD: Record<string, number> = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 };

// "Rp 1.500.000", "1,5 juta", "400rb", "Rp -5.000". A bare number needs 5 digits, so "2026" and "600 ml" are not money.
const AMOUNT = /(-\s*)?(rp\.?\s*)?(-\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(ribu|rb|juta|jt|k)(?:an)?\b)?/gi;
const LEFTOVER = /\b(juta|ribu|ratus|puluh|belas|jt|rb|setengah)/i; // a number word we could not read
// Words that make a number something else than a shopping budget, unless "budget" (or similar) stands right before it.
const NOT_BUDGET = /\b(omzet|omset|penjualan|pendapatan|pemasukan|untung|laba|kemarin|(minggu|bulan|tahun) lalu|h?utang|cicilan|tagihan|kas|laci|tabungan|saldo|gaji|harga(nya)?)\b/i;
const SAYS_BUDGET = /\b(budget(nya)?|anggaran(nya)?|modal(nya)?|belanja(kan)?|maks(imal|imum)?)\s+(\S+\s+){0,2}$/;
const NEEDS_MATH = /%|\bpersen\b|\bsisa(kan|in)?\b|\bseparuh\b|\bsetengahnya\b/i; // "keep 1.5 million of it": the owner has to say the result

// Every amount of money in the text, with the words before it in the same clause.
function readAmounts(source: string) {
  const text = source
    .toLowerCase()
    .replace(/\brp\.?\s*\d{1,3}( \d{3})+\b/g, (m) => m.replace(/ (?=\d{3})/g, "."))
    .replace(/(\d{1,3}(?:([.,])\d{3})+)(?!\2)[.,]00(?!\d)/g, "$1") // "1.500.000,00" is the formal way to write it
    .replace(/\+?\b(62|0)8[\d\s-]{7,}/g, " ") // phone numbers
    .replace(/\bse(juta|ribu|puluh|ratus)/g, "satu $1")
    .replace(/\b(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\s+(setengah\s+)?(ratus\s+|puluh\s+)?(ribu|juta)/g, (_, w, half, tens, unit) => {
      const n = (WORD[w] + (half ? 0.5 : 0)) * (tens?.startsWith("ratus") ? 100 : tens ? 10 : 1);
      return `${String(n).replace(".", ",")} ${unit}`;
    })
    .replace(/(?<!\d\s*(juta|ribu)\s*)\bsetengah juta/g, "500 ribu");

  const found: { amount: number; before: string }[] = [];
  let rest = text;
  let malformed = false;
  for (const m of text.matchAll(AMOUNT)) {
    const [whole, minus1, rp, minus2, digits, unit] = m;
    const grouped = /^\d{1,3}([.,]\d{3})+$/.test(digits) && (!unit || UNIT[unit] === 1_000); // "1.500rb" is 1.5 million
    const n = grouped ? Number(digits.replace(/[.,]/g, "")) : Number(digits.replace(",", "."));
    if (!rp && !unit && n < 10_000) continue;
    const start = m.index!;
    const end = start + whole.length;
    if (
      /\d[.,]$/.test(text.slice(0, start)) ||
      /^[.,]\d/.test(text.slice(end)) ||
      (digits.includes(".") && digits.includes(","))
    ) malformed = true; // still counted below: a limit in a note and the report check must not lose it
    const before = text.slice(0, start).split(/[,;!?\n]|\.\s/).at(-1)!;
    found.push({ amount: Math.round(n * (unit ? UNIT[unit] : 1)) * (minus1 || minus2 ? -1 : 1), before });
    rest = rest.replace(whole, " ");
  }
  return { text, found, unclear: malformed || LEFTOVER.test(rest) || /\d\s*(-|sampai|s\/d)\s*\d/.test(text) };
}

/** The owner's budget in Rupiah, or null when it is missing or unclear. */
export function ownerBudget(goal: string): number | null {
  const { text, found, unclear } = readAmounts(goal);
  if (unclear || new Set(found.map((f) => f.amount)).size !== 1 || NEEDS_MATH.test(text)) return null;
  if (NOT_BUDGET.test(text) && !found.some((f) => SAYS_BUDGET.test(f.before))) return null;
  return Math.min(Math.max(found[0].amount, 0), MAX_BUDGET);
}

// "maksimal 1 juta", "paling 1 juta saja", "jangan lebih dari 1 juta" in a refusal note. Other amounts there are prices
// or differences ("kurangi Rp 200.000", "minyak Rp 35.000 kemahalan"), so only the model reads them.
const SAYS_LIMIT = /\b(budget(nya)?|anggaran(nya)?|total(nya)?|maks(imal|imum)?|paling( banyak| mahal)?|jangan (lebih|lewat)( dari)?)\s+(\S+\s+)?$/;

/** A new limit the owner wrote while refusing an order, or null. */
export function limitInNote(note: string): number | null {
  const limits = readAmounts(note).found.filter((f) => SAYS_LIMIT.test(f.before) && f.amount >= 100_000);
  return limits.length ? Math.min(...limits.map((f) => f.amount)) : null;
}

/** All amounts written in a text, in Rupiah: "3 juta rupiah" and "Rp 3.000.000" are the same. */
export const amountsIn = (text: string) => readAmounts(text).found.map((f) => f.amount);
