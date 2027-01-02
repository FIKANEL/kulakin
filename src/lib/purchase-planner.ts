// Deterministic purchase-order planner.
// Why not let the LLM do the math: money must be exact and repeatable. The agent decides WHEN to plan
// and explains the result; this function decides the numbers.
//
// How it works, in three steps:
//   1. Need     – for each product: enough stock for `coverDays` of sales (default 14), never below its minimum.
//   2. Baskets  – try every combination of suppliers. Inside a combination each product goes to its cheapest
//                 supplier, and the budget is spent on the items that run out first.
//   3. Choice   – drop combinations that break a supplier's minimum order, then keep the one that
//                 leaves the least sales lost to empty shelves in the next 7 days (delivery time counts).
//                 Equal? Then the one that covers the most of the need for the same budget, i.e. the better prices.

import { rupiah } from "@/lib/format";

export type PlannerProduct = {
  productId: number;
  name: string;
  unit: string;
  qty: number;
  incomingQty: number; // already ordered, not yet arrived
  minStock: number;
  avgWeeklySales: number;
  sellPrice: number;
};

export type PlannerOffer = {
  productId: number;
  supplierId: number;
  supplierName: string;
  unitCost: number;
  packSize: number;
  leadTimeDays: number;
  inStock: boolean;
  minOrder: number;
};

export type Urgency = "kritis" | "menipis" | "normal";

export type DraftLine = {
  productId: number;
  productName: string;
  unit: string;
  supplierId: number;
  supplierName: string;
  qty: number;
  unitCost: number;
  subtotal: number;
  urgency: Urgency;
  daysOfCoverNow: number | null;
  reason: string;
  partial: boolean;
};

export type DeferredLine = { productId: number; productName: string; neededQty: number; estimatedCost: number; reason: string };

export type Draft = {
  budget: number;
  total: number;
  remaining: number;
  coverDays: number;
  lines: DraftLine[];
  deferred: DeferredLine[];
  suppliers: { supplierId: number; supplierName: string; total: number; minOrder: number }[];
  // Estimated sales lost in the next 7 days because shelves are empty, without and with this order.
  lostSalesWithoutOrder: number;
  lostSalesWithOrder: number;
  combinationsChecked: number;
  combinationsBelowMinOrder: number;
  supplierChoice: string; // ready-made explanation, so the agent does not invent one
  note?: string;
};

type Need = { product: PlannerProduct; daily: number; qty: number; daysOfCoverNow: number | null; urgency: Urgency };

const MAX_SUPPLIERS = 8; // 2^8 = 256 combinations keeps the search instant. The demo has 4 suppliers; a 9th would be ignored.

export function planPurchase(input: {
  products: PlannerProduct[];
  offers: PlannerOffer[];
  budget: number;
  coverDays?: number;
  onlyProductIds?: number[];
  excludeProductIds?: number[];
}): Draft {
  const coverDays = input.coverDays ?? 14;
  const budget = Math.max(0, Math.floor(input.budget));

  // Step 1: what does the store need?
  const needs: Need[] = [];
  for (const p of input.products) {
    if (input.onlyProductIds?.length && !input.onlyProductIds.includes(p.productId)) continue;
    if (input.excludeProductIds?.includes(p.productId)) continue;
    const daily = p.avgWeeklySales / 7;
    const qty = Math.max(p.minStock, Math.ceil(daily * coverDays)) - p.qty - p.incomingQty;
    if (qty <= 0) continue;
    const daysOfCoverNow = daily > 0 ? Math.round(((p.qty + p.incomingQty) / daily) * 10) / 10 : null;
    needs.push({ product: p, daily, qty, daysOfCoverNow, urgency: urgencyOf(p.qty + p.incomingQty, daysOfCoverNow) });
  }
  // Runs out first = bought first. Ties: the product that earns more per week.
  needs.sort(
    (a, b) =>
      (a.daysOfCoverNow ?? 999) - (b.daysOfCoverNow ?? 999) ||
      b.product.avgWeeklySales * b.product.sellPrice - a.product.avgWeeklySales * a.product.sellPrice,
  );

  const offers = input.offers.filter((o) => o.inStock);
  const supplierIds = [...new Set(offers.map((o) => o.supplierId))].slice(0, MAX_SUPPLIERS);

  // Steps 2 and 3: try every supplier combination, keep the best valid one.
  let best: Basket | null = null;
  let checked = 0;
  let belowMin = 0;
  for (let mask = 1; mask < 1 << supplierIds.length; mask++) {
    const allowed = new Set(supplierIds.filter((_, i) => mask & (1 << i)));
    const basket = fillBasket(needs, offers.filter((o) => allowed.has(o.supplierId)), budget, coverDays);
    checked++;
    if (basket.suppliers.some((s) => s.total < s.minOrder)) {
      belowMin++;
      continue;
    }
    basket.lostSales = lostSalesNext7Days(input.products, arrivals(basket));
    if (!best || isBetter(basket, best)) best = basket;
  }

  const bought = best?.bought ?? new Map<number, number>();
  const lines: DraftLine[] = [];
  const deferred: DeferredLine[] = [];
  for (const n of needs) {
    const p = n.product;
    const got = bought.get(p.productId) ?? 0;
    const offer = best?.offerOf.get(p.productId) ?? cheapest(offers, p.productId);
    if (!offer) {
      deferred.push({ productId: p.productId, productName: p.name, neededQty: n.qty, estimatedCost: 0, reason: "Tidak ada supplier yang punya stok." });
      continue;
    }
    const target = Math.ceil(n.qty / offer.packSize) * offer.packSize;
    if (got > 0) {
      lines.push({
        productId: p.productId,
        productName: p.name,
        unit: p.unit,
        supplierId: offer.supplierId,
        supplierName: offer.supplierName,
        qty: got,
        unitCost: offer.unitCost,
        subtotal: got * offer.unitCost,
        urgency: n.urgency,
        daysOfCoverNow: n.daysOfCoverNow,
        partial: got < target,
        reason: n.daysOfCoverNow === null ? `Stok ${p.qty}, minimum ${p.minStock}.` : `Stok cukup ${n.daysOfCoverNow} hari, laku ${p.avgWeeklySales} per minggu.`,
      });
    }
    if (got < target) {
      deferred.push({
        productId: p.productId,
        productName: p.name,
        neededQty: target - got,
        estimatedCost: (target - got) * offer.unitCost,
        reason: got > 0 ? "Sisa kebutuhan menunggu budget berikutnya." : "Tidak masuk budget atau minimum order supplier.",
      });
    }
  }

  const total = best?.total ?? 0;
  const without = lostSalesNext7Days(input.products, new Map());
  return {
    budget,
    total,
    remaining: budget - total,
    coverDays,
    lines,
    deferred,
    suppliers: best?.suppliers ?? [],
    lostSalesWithoutOrder: without,
    lostSalesWithOrder: best ? best.lostSales : without,
    combinationsChecked: checked,
    combinationsBelowMinOrder: belowMin,
    supplierChoice: choiceText(best),
    note:
      lines.length > 0
        ? undefined
        : emptyReason(input, needs, offers, budget),
  };
}

// Why nothing can be ordered. The agent passes this on, so it has to name the real cause.
function emptyReason(input: { products: PlannerProduct[]; onlyProductIds?: number[] }, needs: Need[], offers: PlannerOffer[], budget: number) {
  const only = input.onlyProductIds?.length ? input.products.filter((p) => input.onlyProductIds!.includes(p.productId)) : null;
  if (only?.length === 0) return "Barang yang diminta tidak ada di daftar toko ini.";
  if (needs.length === 0) return only ? `Stok ${only.map((p) => p.name).join(", ")} masih cukup untuk target ini.` : "Stok semua barang masih cukup, tidak perlu belanja.";
  const neededIds = new Set(needs.map((n) => n.product.productId));
  const relevantOffers = offers.filter((o) => neededIds.has(o.productId));
  if (relevantOffers.length === 0) {
    return "Saat ini tidak ada supplier yang menyediakan stok untuk barang yang dibutuhkan.";
  }
  // What the needs would cost at the cheapest offers. Below every minimum order: more budget would not help.
  const cost = needs.reduce((sum, n) => {
    const packs = relevantOffers
      .filter((o) => o.productId === n.product.productId)
      .map((o) => Math.ceil(n.qty / o.packSize) * o.packSize * o.unitCost);
    return packs.length ? sum + Math.min(...packs) : sum;
  }, 0);
  const lowestMinimum = Math.min(...relevantOffers.map((o) => o.minOrder));
  if (cost < lowestMinimum && budget >= cost) return `Kebutuhan barang ini hanya sekitar ${rupiah(cost)}, belum mencapai minimum order supplier (paling rendah ${rupiah(lowestMinimum)}). Tambahkan barang lain supaya bisa dipesan.`;
  return "Budget ini belum mencapai minimum order supplier mana pun.";
}

// Plain words for the owner; the numbers behind it are in combinationsChecked and combinationsBelowMinOrder.
function choiceText(best: Basket | null) {
  if (!best) return "";
  const names = new Intl.ListFormat("id-ID", { type: "conjunction" }).format(best.suppliers.map((x) => x.supplierName));
  return `${names} dipilih karena minimum order-nya tercapai. Dari kombinasi supplier yang dicoba, ini yang paling sedikit menyisakan rak kosong minggu ini.`;
}

export function urgencyOf(available: number, daysOfCover: number | null): Urgency {
  if (available <= 0 || (daysOfCover !== null && daysOfCover < 3)) return "kritis";
  return daysOfCover !== null && daysOfCover < 7 ? "menipis" : "normal";
}

// Sales value (not profit) lost to empty shelves in the next 7 days. Goods only help from the day they arrive.
export function lostSalesNext7Days(products: PlannerProduct[], arriving: Map<number, { qty: number; leadTimeDays: number }>): number {
  return products.reduce((sum, p) => {
    const have = p.qty + p.incomingQty;
    const missing = p.avgWeeklySales - have;
    if (missing <= 0) return sum;
    const daily = p.avgWeeklySales / 7;
    const order = arriving.get(p.productId);
    const daysHelped = order ? Math.max(0, 7 - Math.max(have / daily, order.leadTimeDays)) : 0;
    const saved = order ? Math.min(order.qty, daily * daysHelped) : 0;
    return sum + Math.max(0, Math.round(missing - saved)) * p.sellPrice;
  }, 0);
}

function isBetter(a: Basket, b: Basket) {
  if (a.lostSales !== b.lostSales) return a.lostSales < b.lostSales;
  if (a.needCovered !== b.needCovered) return a.needCovered > b.needCovered;
  return a.total < b.total;
}

function arrivals(b: Basket) {
  return new Map([...b.bought].map(([id, qty]) => [id, { qty, leadTimeDays: b.offerOf.get(id)!.leadTimeDays }]));
}

type Basket = {
  bought: Map<number, number>; // productId -> qty
  offerOf: Map<number, PlannerOffer>;
  total: number;
  suppliers: { supplierId: number; supplierName: string; total: number; minOrder: number }[];
  needCovered: number; // sales value of the need this basket fills
  lostSales: number;
};

function cheapest(offers: PlannerOffer[], productId: number) {
  return offers.filter((o) => o.productId === productId).sort((a, b) => a.unitCost - b.unitCost)[0];
}

// Spends the budget in rounds, so a small budget is not swallowed by one product:
// first everything gets 3 days of stock, then 7 days, then the full target.
function fillBasket(needs: Need[], offers: PlannerOffer[], budget: number, coverDays: number): Basket {
  const bought = new Map<number, number>();
  const offerOf = new Map<number, PlannerOffer>();
  let remaining = budget;

  const buyUpTo = (n: Need, targetQty: number) => {
    const id = n.product.productId;
    const offer = offerOf.get(id) ?? cheapest(offers, id);
    if (!offer) return;
    offerOf.set(id, offer);
    const have = bought.get(id) ?? 0;
    const packCost = offer.unitCost * offer.packSize;
    const wanted = Math.ceil(Math.max(0, targetQty - have) / offer.packSize);
    const affordable = Math.floor(remaining / packCost);
    // Buying part of the need only makes sense for items that are about to run out.
    const packs = wanted <= affordable ? wanted : n.urgency !== "normal" ? affordable : 0;
    if (packs <= 0) return;
    bought.set(id, have + packs * offer.packSize);
    remaining -= packs * packCost;
  };

  for (const days of [3, 7]) {
    if (days >= coverDays) continue;
    for (const n of needs) buyUpTo(n, Math.ceil(n.daily * days) - n.product.qty - n.product.incomingQty);
  }
  for (const n of needs) buyUpTo(n, n.qty);

  const needCovered = needs.reduce((sum, n) => sum + Math.min(bought.get(n.product.productId) ?? 0, n.qty) * n.product.sellPrice, 0);
  const suppliers = new Map<number, Basket["suppliers"][number]>();
  for (const [id, qty] of bought) {
    const o = offerOf.get(id)!;
    const cur = suppliers.get(o.supplierId) ?? { supplierId: o.supplierId, supplierName: o.supplierName, total: 0, minOrder: o.minOrder };
    cur.total += qty * o.unitCost;
    suppliers.set(o.supplierId, cur);
  }
  return { bought, offerOf, total: budget - remaining, suppliers: [...suppliers.values()], needCovered, lostSales: 0 };
}
