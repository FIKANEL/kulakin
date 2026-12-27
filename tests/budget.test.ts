import { describe, expect, it } from "vitest";
import { ownerBudget } from "@/lib/budget";

describe("ownerBudget", () => {
  it.each([
    ["Siapkan belanja stok minggu ini, budget Rp 1.500.000.", 1_500_000],
    ["Budget saya cuma Rp 400.000, apa yang paling penting dibeli dulu?", 400_000],
    ["belanja 1,5 juta", 1_500_000],
    ["budget 1.5jt", 1_500_000],
    ["modal 400rb", 400_000],
    ["budgetnya 500k", 500_000],
    ["budget sejuta", 1_000_000],
    ["budget 750000", 750_000],
    ["Beli beras 5 kg 2 karung, budget 300 ribu", 300_000],
    ["Beras maksimal Rp 70.000 per karung, budget Rp 1.000.000", null], // two limits: ask instead of guessing
    ["Harga beras Rp 70.000, budget Rp 1.000.000", 1_000_000],
    ["budget Rp 0", 0],
    ["budget Rp -500.000", 0],
    ["budget Rp 900.000.000.000", 100_000_000],
    ["Siapkan belanja stok minggu ini", null],
    ["Beli air mineral 600 ml dan beras 5 kg", null],
  ])("%s", (goal, expected) => expect(ownerBudget(goal)).toBe(expected));
});

it("reads the example goals of the assistant page", () => {
  expect(ownerBudget("Uang saya cuma Rp 1.000.000. Rokok jangan dibeli dulu.")).toBe(1_000_000);
});
