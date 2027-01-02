import { describe, expect, it } from "vitest";
import { angka, daysText, rupiah } from "@/lib/format";

describe("format guards", () => {
  it("renders non-finite numbers as dash", () => {
    expect(rupiah(NaN)).toBe("-");
    expect(rupiah(Infinity)).toBe("-");
    expect(angka(-Infinity)).toBe("-");
  });

  it("clamps negative days to zero", () => {
    expect(daysText(-5)).toBe("0 hari");
  });

  it("keeps normal formatting", () => {
    expect(rupiah(1500)).toContain("1.500");
    expect(angka(209.84)).toBe("209,8");
    expect(daysText(90)).toBe("90 hari");
    expect(daysText(91)).toBe("> 90 hari");
    expect(daysText(null)).toBe("-");
  });
});
