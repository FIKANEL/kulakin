import { describe, expect, it } from "vitest";
import { amountsIn, limitInNote, ownerBudget } from "@/lib/budget";

describe("ownerBudget", () => {
  it.each([
    ["Siapkan belanja stok minggu ini, budget Rp 1.500.000.", 1_500_000],
    ["Uang saya cuma Rp 1.000.000. Rokok jangan dibeli dulu.", 1_000_000],
    ["belanja 1,5 juta", 1_500_000],
    ["budget 1.5jt", 1_500_000],
    ["modal 400rb", 400_000],
    ["budgetnya 500k", 500_000],
    ["budget sejuta", 1_000_000],
    ["budget 1.500rb", 1_500_000],
    ["budget dua juta", 2_000_000],
    ["budget satu setengah juta", 1_500_000],
    ["budget lima ratus ribu", 500_000],
    ["budget setengah juta", 500_000],
    ["paling banyak 5 jutaan", 5_000_000],
    ["budget 750000", 750_000],
    ["Beli beras 5 kg 2 karung, budget 300 ribu", 300_000],
    ["Stok untuk akhir tahun 2026, budget 1 juta", 1_000_000],
    ["Belanja barang yang paling laku, budget Rp 1.500.000", 1_500_000],
    ["Belanja sesuai penjualan minggu lalu, budget Rp 1.500.000", 1_500_000],
    ["Belanja barang biar untung, budget 1,5 juta", 1_500_000],
    ["Belanja stok, budget 1 juta. Hubungi saya di 081234567890", 1_000_000],
    ["budget Rp 1 500 000", 1_500_000],
    ["budget Rp 0", 0],
    ["budget Rp -500.000", 0],
    ["budget Rp 900.000.000.000", 100_000_000],
    ["Stok tanggal 01.01.2027, budget 1 juta", 1_000_000],
    ["budget Rp 1.500.000,00", 1_500_000],
  ])("reads: %s", (goal, expected) => expect(ownerBudget(goal)).toBe(expected));

  // Unclear on purpose: guessing here once let the agent spend five times what the owner meant.
  it.each([
    "Siapkan belanja stok minggu ini",
    "Beli air mineral 600 ml dan beras 5 kg",
    "Uang saya 5 juta, tapi untuk belanja cukup 1 juta saja",
    "Uang di laci Rp 3.000.000. Belanja stok Rp 1.000.000 saja.",
    "Total penjualan kemarin 4 juta, belanjakan 1 juta saja",
    "Budget 1 juta, jangan lebih dari 900 ribu",
    "Modal toko 10 juta, minggu ini belanja 800 ribu",
    "Omzet minggu lalu 5 juta. Siapkan belanja stok secukupnya.",
    "Beras maksimal Rp 70.000 per karung, budget Rp 1.000.000",
    "budget 2 juta setengah",
    "budget 1-1,5 juta",
    "budget dua belas juta",
    "Belanja 2 juta tapi rokok maksimal 300 ribu",
    "budget antara 1 juta sampai 2 juta",
    "Persiapan akhir tahun 2026",
    "Belanja stok, hubungi saya di 081234567890",
    "Belanja stok, saya masih punya utang Rp 2.000.000",
    "Uang kas Rp 5.000.000, pakai 20% saja",
    "Sisakan 1.500.000 dari kas",
    "budget 1.5.2jt",
    "budget 1,5,5jt",
    "budget Rp 1.500.00",
    "budget Rp 1.500,000",
    "budget 1.500.000,50",
  ])("asks: %s", (goal) => expect(ownerBudget(goal)).toBeNull());
});

describe("limitInNote: a refusal note can lower the budget", () => {
  it.each([
    ["Terlalu mahal, paling Rp 1.000.000", 1_000_000],
    ["jangan lebih dari 1 juta, kemarin kebanyakan", 1_000_000],
    ["maksimal 1 juta, minyak 35.000 kemahalan", 1_000_000],
    ["kurangi Rp 200.000", null],
    ["minyak Rp 35.000 kemahalan, ganti yang lain", null],
    ["kopi maksimal 50 ribu", null],
    ["Minyak goreng cukup 6", null],
  ])("%s", (note, expected) => expect(limitInNote(note)).toBe(expected));
});

describe("amounts written with cents", () => {
  it("keeps the limit in a refusal note", () => {
    expect(limitInNote("maksimal Rp 1.000.000,00")).toBe(1_000_000);
    expect(limitInNote("maksimal Rp 1.000.000,50")).toBe(1_000_000);
  });
  it("keeps the amount for the report check", () => expect(amountsIn("total Rp 9.999.999,00")).toEqual([9_999_999]));
});
