// Unit tests for the deterministic purchase planner (no database needed).
import { describe, expect, it } from "vitest";
import { planPurchase, type PlannerOffer, type PlannerProduct, lostSalesNext7Days } from "@/lib/purchase-planner";

const products: PlannerProduct[] = [
  // ~1 day of stock left: critical
  { productId: 1, name: "Minyak", unit: "pouch", qty: 3, incomingQty: 0, minStock: 10, avgWeeklySales: 21, sellPrice: 38000 },
  // ~5 days left: low
  { productId: 2, name: "Gula", unit: "bks", qty: 10, incomingQty: 0, minStock: 12, avgWeeklySales: 14, sellPrice: 18500 },
  // plenty of stock: not ordered
  { productId: 3, name: "Sirup", unit: "btl", qty: 30, incomingQty: 0, minStock: 4, avgWeeklySales: 1, sellPrice: 22000 },
  // low, but already ordered: not ordered again
  { productId: 4, name: "Telur", unit: "kg", qty: 2, incomingQty: 60, minStock: 12, avgWeeklySales: 28, sellPrice: 30000 },
];

const offers: PlannerOffer[] = [
  { productId: 1, supplierId: 10, supplierName: "A", unitCost: 34000, packSize: 6, leadTimeDays: 1, inStock: true, minOrder: 0 },
  { productId: 1, supplierId: 11, supplierName: "B", unitCost: 33000, packSize: 6, leadTimeDays: 1, inStock: true, minOrder: 0 },
  { productId: 2, supplierId: 10, supplierName: "A", unitCost: 16500, packSize: 10, leadTimeDays: 1, inStock: true, minOrder: 0 },
  { productId: 3, supplierId: 10, supplierName: "A", unitCost: 18000, packSize: 12, leadTimeDays: 1, inStock: true, minOrder: 0 },
  { productId: 4, supplierId: 10, supplierName: "A", unitCost: 27000, packSize: 5, leadTimeDays: 1, inStock: true, minOrder: 0 },
];

describe("planPurchase", () => {
  it("orders what is needed for 14 days, in whole packs, from the cheapest supplier", () => {
    const d = planPurchase({ products, offers, budget: 5_000_000 });
    const minyak = d.lines.find((l) => l.productId === 1)!;
    // need = 42 - 3 = 39 -> 7 packs of 6 = 42
    expect(minyak.qty).toBe(42);
    expect(minyak.qty % 6).toBe(0);
    expect(minyak.supplierId).toBe(11); // cheaper
    expect(d.lines.find((l) => l.productId === 3)).toBeUndefined(); // enough stock
    expect(d.lines.find((l) => l.productId === 4)).toBeUndefined(); // already incoming
    expect(d.total).toBeLessThanOrEqual(d.budget);
  });

  it("never exceeds the budget and buys the most urgent item first (scenario 2)", () => {
    const d = planPurchase({ products, offers, budget: 500_000 });
    expect(d.total).toBeLessThanOrEqual(500_000);
    expect(d.lines[0].productId).toBe(1); // critical item first
    expect(d.deferred.length).toBeGreaterThan(0); // something was postponed and is explained
    expect(d.deferred.every((x) => x.reason.length > 0)).toBe(true);
  });

  it("spreads a tight budget over several urgent items instead of one", () => {
    const d = planPurchase({ products, offers, budget: 900_000 });
    const ids = d.lines.map((l) => l.productId);
    expect(ids).toContain(1);
    expect(ids).toContain(2);
    expect(d.total).toBeLessThanOrEqual(900_000);
  });

  it("returns an empty draft when the budget is zero", () => {
    const d = planPurchase({ products, offers, budget: 0 });
    expect(d.lines).toHaveLength(0);
    expect(d.total).toBe(0);
  });

  it("respects minimum orders: moves items to a supplier it can actually order from", () => {
    // B is cheaper for product 1, but wants at least 2 million. A sells both with a reachable minimum.
    const strict = offers.map((o) => ({ ...o, minOrder: o.supplierId === 11 ? 2_000_000 : 300_000 }));
    const d = planPurchase({ products, offers: strict, budget: 1_000_000 });
    expect(d.lines.length).toBeGreaterThan(0);
    expect(d.lines.every((l) => l.supplierId === 10)).toBe(true);
    expect(d.suppliers.every((s) => s.total >= s.minOrder)).toBe(true);
    expect(d.combinationsBelowMinOrder).toBeGreaterThan(0);
  });

  it("explains itself when the budget is below every minimum order", () => {
    const d = planPurchase({ products, offers: offers.map((o) => ({ ...o, minOrder: 900_000 })), budget: 500_000 });
    expect(d.lines).toHaveLength(0);
    expect(d.note).toMatch(/minimum order/);
  });

  it("names the real reason when only a few goods were asked for", () => {
    const strict = offers.map((o) => ({ ...o, minOrder: 900_000 }));
    const few = products.map((p) => (p.productId === products[0].productId ? { ...p, minStock: p.qty + 1, avgWeeklySales: 0 } : p));
    expect(planPurchase({ products: few, offers: strict, budget: 5_000_000, onlyProductIds: [products[0].productId] }).note).toMatch(/Kebutuhan barang ini hanya/);
    expect(planPurchase({ products, offers, budget: 5_000_000, onlyProductIds: [9999] }).note).toMatch(/tidak ada di daftar toko/);
  });

  it("reports the sales saved by the order", () => {
    const d = planPurchase({ products, offers, budget: 5_000_000 });
    // without an order: 18 pouches of oil (21 - 3) and 4 bags of sugar (14 - 10) cannot be sold
    expect(d.lostSalesWithoutOrder).toBe(18 * 38000 + 4 * 18500);
    expect(d.lostSalesWithOrder).toBe(0);
  });

  it("with money to spare it picks the better prices, not the smallest total", () => {
    const two: PlannerOffer[] = [
      { productId: 1, supplierId: 10, supplierName: "Mahal", unitCost: 36000, packSize: 6, leadTimeDays: 1, inStock: true, minOrder: 0 },
      { productId: 1, supplierId: 11, supplierName: "Murah", unitCost: 33000, packSize: 6, leadTimeDays: 1, inStock: true, minOrder: 0 },
      { productId: 2, supplierId: 10, supplierName: "Mahal", unitCost: 17500, packSize: 10, leadTimeDays: 1, inStock: true, minOrder: 0 },
      { productId: 2, supplierId: 11, supplierName: "Murah", unitCost: 16500, packSize: 10, leadTimeDays: 1, inStock: true, minOrder: 0 },
    ];
    const d = planPurchase({ products, offers: two, budget: 1_900_000 });
    expect(d.lines.every((l) => l.supplierName === "Murah")).toBe(true);
  });

  it("explains when no supplier stocks the goods that need buying", () => {
    const empty = planPurchase({ products, offers: [], budget: 5_000_000 });
    expect(empty.lines).toHaveLength(0);
    expect(empty.note).not.toMatch(/Infinity|∞|Rp 0/);
    expect(empty.note).toMatch(/tidak ada supplier yang menyediakan stok/);
    const out = planPurchase({ products, offers: offers.map((o) => ({ ...o, inStock: false })), budget: 5_000_000 });
    expect(out.lines).toHaveLength(0);
    expect(out.note).not.toMatch(/Infinity|∞|Rp 0/);
    expect(out.note).toMatch(/tidak ada supplier yang menyediakan stok/);
  });

  it("explains when offers exist only for products that are not needed", () => {
    const onlyOther = offers.filter((o) => o.productId !== 1);
    const d = planPurchase({ products, offers: onlyOther, budget: 5_000_000, onlyProductIds: [1] });
    expect(d.lines).toHaveLength(0);
    expect(d.note).not.toMatch(/Infinity|∞|Rp 0/);
    expect(d.note).toMatch(/tidak ada supplier yang menyediakan stok/);
  });

  it("goods that arrive late do not save the sales of the days before", () => {
    const p = [{ ...products[0], qty: 0, incomingQty: 0, avgWeeklySales: 70, sellPrice: 1000 }];
    expect(lostSalesNext7Days(p, new Map())).toBe(70_000);
    expect(lostSalesNext7Days(p, new Map([[p[0].productId, { qty: 70, leadTimeDays: 0 }]]))).toBe(0);
    expect(lostSalesNext7Days(p, new Map([[p[0].productId, { qty: 70, leadTimeDays: 2 }]]))).toBe(20_000);
  });
});
