// Deterministic purchase-order planner.
// Why not let the LLM do the math: money must be exact and repeatable. The agent decides WHEN to plan
// and explains the result; this function decides the numbers.
//
// How it works, in three steps:
//   1. Need     – for each product: enough stock for `coverDays` of sales (default 14), never below its minimum.
//   2. Baskets  – try every combination of suppliers. Inside a combination each product goes to its cheapest
//                 supplier, and the budget is spent on the items that run out first.
//   3. Choice   – drop combinations that break a supplier's minimum order, then keep the one that
//                 leaves the least sales lost to empty shelves in the next 7 days.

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

const MAX_SUPPLIERS = 8; // 2^8 = 256 combinations; keeps the search instant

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
    basket.lostSales = lostSalesNext7Days(input.products, basket.bought);
    if (!best || basket.lostSales < best.lostSales || (basket.lostSales === best.lostSales && basket.total < best.total)) best = basket;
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
    supplierChoice: `Dari ${checked} kombinasi supplier, ${belowMin} gugur karena tidak mencapai minimum order. Yang dipilih paling menekan penjualan hilang minggu ini.`,
    note:
      lines.length > 0
        ? undefined
        : needs.length === 0
          ? "Stok semua barang masih cukup, tidak perlu belanja."
          : "Budget ini belum mencapai minimum order supplier mana pun.",
  };
}

export function urgencyOf(available: number, daysOfCover: number | null): Urgency {
  if (available <= 0 || (daysOfCover !== null && daysOfCover < 3)) return "kritis";
  return daysOfCover !== null && daysOfCover < 7 ? "menipis" : "normal";
}

export function lostSalesNext7Days(products: PlannerProduct[], bought: Map<number, number>): number {
  return products.reduce((sum, p) => {
    const missing = p.avgWeeklySales - p.qty - p.incomingQty - (bought.get(p.productId) ?? 0);
    return sum + Math.max(0, Math.round(missing)) * p.sellPrice;
  }, 0);
}

type Basket = {
  bought: Map<number, number>; // productId -> qty
  offerOf: Map<number, PlannerOffer>;
  total: number;
  suppliers: { supplierId: number; supplierName: string; total: number; minOrder: number }[];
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

  const suppliers = new Map<number, Basket["suppliers"][number]>();
  for (const [id, qty] of bought) {
    const o = offerOf.get(id)!;
    const cur = suppliers.get(o.supplierId) ?? { supplierId: o.supplierId, supplierName: o.supplierName, total: 0, minOrder: o.minOrder };
    cur.total += qty * o.unitCost;
    suppliers.set(o.supplierId, cur);
  }
  return { bought, offerOf, total: budget - remaining, suppliers: [...suppliers.values()], lostSales: 0 };
}
