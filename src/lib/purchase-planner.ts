// Deterministic purchase-order planner.
// Why not let the LLM do the math: money must be exact and repeatable. The agent decides WHEN to plan
// and explains the result; this function decides the numbers.
//
// Rule of thumb used by small shops: keep enough stock for `coverDays` (default 14) of sales,
// never below the product's minimum stock. Spend the budget on the most urgent items first.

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

export type DraftLine = {
  productId: number;
  productName: string;
  unit: string;
  supplierId: number;
  supplierName: string;
  qty: number;
  unitCost: number;
  subtotal: number;
  urgency: "kritis" | "menipis" | "normal";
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
  suppliers: { supplierId: number; supplierName: string; total: number; minOrder: number; belowMinOrder: boolean }[];
};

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

  type Candidate = Omit<DraftLine, "partial"> & { neededQty: number; packSize: number; velocity: number; minOrder: number };
  const candidates: Candidate[] = [];
  const deferred: DeferredLine[] = [];

  for (const p of input.products) {
    if (input.onlyProductIds?.length && !input.onlyProductIds.includes(p.productId)) continue;
    if (input.excludeProductIds?.includes(p.productId)) continue;

    const daily = p.avgWeeklySales / 7;
    const target = Math.max(p.minStock, Math.ceil(daily * coverDays));
    const needed = target - p.qty - p.incomingQty;
    if (needed <= 0) continue;

    const offers = input.offers.filter((o) => o.productId === p.productId && o.inStock).sort((a, b) => a.unitCost - b.unitCost);
    const best = offers[0];
    if (!best) {
      deferred.push({ productId: p.productId, productName: p.name, neededQty: needed, estimatedCost: 0, reason: "Tidak ada supplier yang punya stok." });
      continue;
    }

    const qty = Math.ceil(needed / best.packSize) * best.packSize;
    const daysOfCoverNow = daily > 0 ? Math.round(((p.qty + p.incomingQty) / daily) * 10) / 10 : null;
    const urgency = p.qty <= 0 || (daysOfCoverNow !== null && daysOfCoverNow < 3) ? "kritis" : daysOfCoverNow !== null && daysOfCoverNow < 7 ? "menipis" : "normal";

    candidates.push({
      productId: p.productId,
      productName: p.name,
      unit: p.unit,
      supplierId: best.supplierId,
      supplierName: best.supplierName,
      qty,
      unitCost: best.unitCost,
      subtotal: qty * best.unitCost,
      urgency,
      daysOfCoverNow,
      neededQty: needed,
      packSize: best.packSize,
      velocity: p.avgWeeklySales * p.sellPrice,
      minOrder: best.minOrder,
      reason:
        daysOfCoverNow === null
          ? `Stok di bawah minimum (${p.qty}/${p.minStock}).`
          : `Stok cukup ${daysOfCoverNow} hari, laku ±${p.avgWeeklySales}/minggu. Target ${coverDays} hari.`,
    });
  }

  // Most urgent first (fewest days of stock left); ties broken by sales value per week.
  candidates.sort((a, b) => (a.daysOfCoverNow ?? 0) - (b.daysOfCoverNow ?? 0) || b.velocity - a.velocity);

  let remaining = budget;
  const lines: DraftLine[] = [];
  for (const c of candidates) {
    if (c.subtotal <= remaining) {
      lines.push({ ...strip(c), partial: false });
      remaining -= c.subtotal;
      continue;
    }
    // Not enough money for the full amount: buy as many whole packs as the budget allows, but only for urgent items.
    const packs = Math.floor(remaining / (c.unitCost * c.packSize));
    if (packs > 0 && c.urgency !== "normal") {
      const qty = packs * c.packSize;
      lines.push({ ...strip(c), qty, subtotal: qty * c.unitCost, partial: true, reason: c.reason + " Dibeli sebagian karena budget." });
      remaining -= qty * c.unitCost;
      deferred.push({
        productId: c.productId,
        productName: c.productName,
        neededQty: c.qty - qty,
        estimatedCost: (c.qty - qty) * c.unitCost,
        reason: "Sisa kebutuhan ditunda karena budget.",
      });
    } else {
      deferred.push({ productId: c.productId, productName: c.productName, neededQty: c.qty, estimatedCost: c.subtotal, reason: "Ditunda karena budget tidak cukup." });
    }
  }

  const bySupplier = new Map<number, { supplierId: number; supplierName: string; total: number; minOrder: number }>();
  for (const l of lines) {
    const minOrder = candidates.find((c) => c.productId === l.productId)?.minOrder ?? 0;
    const cur = bySupplier.get(l.supplierId) ?? { supplierId: l.supplierId, supplierName: l.supplierName, total: 0, minOrder };
    cur.total += l.subtotal;
    bySupplier.set(l.supplierId, cur);
  }

  const total = lines.reduce((s, l) => s + l.subtotal, 0);
  return {
    budget,
    total,
    remaining: budget - total,
    coverDays,
    lines,
    deferred,
    suppliers: [...bySupplier.values()].map((s) => ({ ...s, belowMinOrder: s.total < s.minOrder })),
  };

  function strip(c: Candidate): Omit<DraftLine, "partial"> {
    const { neededQty: _n, packSize: _p, velocity: _v, minOrder: _m, ...rest } = c;
    void _n; void _p; void _v; void _m;
    return rest;
  }
}
