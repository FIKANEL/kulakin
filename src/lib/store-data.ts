// Read-only queries about the store.
// Why shared: the pages and the agent's READ tools call the same functions,
// so what the owner sees on screen is exactly what the agent reasons about.
import { and, eq, gte, inArray, sql, desc } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { addDays, todayWib } from "./format";

export type StockStatus = "habis" | "kritis" | "menipis" | "aman" | "berlebih";

export type InventoryRow = {
  productId: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  sellPrice: number;
  qty: number;
  incomingQty: number; // ordered in the last 7 days, not yet arrived
  minStock: number;
  avgWeeklySales: number; // average of the last 4 weeks
  daysOfCover: number | null; // how many days current stock lasts; null = no recent sales
  daysWithIncoming: number | null; // the same, counting what is already ordered
  status: StockStatus;
};

export function stockStatus(qty: number, minStock: number, daysOfCover: number | null): StockStatus {
  if (qty <= 0) return "habis";
  if (daysOfCover !== null && daysOfCover < 3) return "kritis";
  if (qty < minStock || (daysOfCover !== null && daysOfCover < 7)) return "menipis";
  if (daysOfCover === null || daysOfCover > 42) return "berlebih";
  return "aman";
}

export async function getInventory(storeId: number): Promise<InventoryRow[]> {
  const since = addDays(todayWib(), -28);
  const rows = await db
    .select({
      productId: s.products.id,
      sku: s.products.sku,
      name: s.products.name,
      category: s.products.category,
      unit: s.products.unit,
      sellPrice: s.products.sellPrice,
      minStock: s.products.minStock,
      qty: s.inventory.qty,
      sold4w: sql<number>`coalesce((select sum(${s.sales.qty}) from ${s.sales}
        where ${s.sales.productId} = ${s.products.id} and ${s.sales.day} >= ${since}), 0)::int`,
      incoming: sql<number>`coalesce((select sum(pi.qty) from ${s.poItems} pi join ${s.purchaseOrders} po on po.id = pi.po_id
        where pi.product_id = ${s.products.id} and po.status = 'sent' and po.created_at > now() - interval '7 days'), 0)::int`,
    })
    .from(s.products)
    .innerJoin(s.inventory, eq(s.inventory.productId, s.products.id))
    .where(eq(s.products.storeId, storeId))
    .orderBy(s.products.name);

  return rows.map((r) => {
    const avgWeeklySales = Math.round((r.sold4w / 4) * 10) / 10;
    const daily = avgWeeklySales / 7;
    const daysOfCover = daily > 0 ? Math.round((r.qty / daily) * 10) / 10 : null;
    return {
      productId: r.productId,
      sku: r.sku,
      name: r.name,
      category: r.category,
      unit: r.unit,
      sellPrice: r.sellPrice,
      qty: r.qty,
      incomingQty: r.incoming,
      minStock: r.minStock,
      avgWeeklySales,
      daysOfCover,
      daysWithIncoming: daily > 0 ? Math.round(((r.qty + r.incoming) / daily) * 10) / 10 : null,
      status: stockStatus(r.qty, r.minStock, daysOfCover),
    };
  });
}

export type WeeklyTotal = { weekStart: string; units: number; revenue: number };
export type ProductTrend = {
  productId: number;
  name: string;
  unitsLast4w: number;
  unitsPrev4w: number;
  changePct: number | null;
  revenueLast4w: number;
};

export async function getSalesSummary(storeId: number, weeks = 4) {
  const today = todayWib();
  const start = addDays(today, -weeks * 7);
  // Weekly buckets counted backwards from yesterday (today is not finished yet). Oldest week first.
  const weekly = await db.execute<{ bucket: number; units: number; revenue: number }>(sql`
    select floor((${today}::date - ${s.sales.day}) / 7.0 - 0.0001)::int as bucket,
           sum(${s.sales.qty})::int as units,
           sum(${s.sales.qty} * ${s.sales.unitPrice})::bigint as revenue
    from ${s.sales} join ${s.products} on ${s.products.id} = ${s.sales.productId}
    where ${s.products.storeId} = ${storeId} and ${s.sales.day} >= ${start} and ${s.sales.day} < ${today}
    group by 1 order by 1 desc`);

  const weeklyTotals: WeeklyTotal[] = weekly.map((w) => ({
    weekStart: addDays(today, -(Number(w.bucket) + 1) * 7),
    units: Number(w.units),
    revenue: Number(w.revenue),
  }));

  const mid = addDays(today, -28);
  const prevStart = addDays(today, -56);
  const perProduct = await db.execute<{ id: number; name: string; last: number; prev: number; rev: number }>(sql`
    select p.id, p.name,
      coalesce(sum(case when sa.day >= ${mid} then sa.qty end), 0)::int as last,
      coalesce(sum(case when sa.day < ${mid} then sa.qty end), 0)::int as prev,
      coalesce(sum(case when sa.day >= ${mid} then sa.qty * sa.unit_price end), 0)::bigint as rev
    from ${s.products} p left join ${s.sales} sa on sa.product_id = p.id and sa.day >= ${prevStart}
    where p.store_id = ${storeId}
    group by p.id, p.name`);

  const trends: ProductTrend[] = perProduct.map((r) => ({
    productId: Number(r.id),
    name: r.name,
    unitsLast4w: Number(r.last),
    unitsPrev4w: Number(r.prev),
    changePct: Number(r.prev) > 0 ? Math.round(((Number(r.last) - Number(r.prev)) / Number(r.prev)) * 100) : null,
    revenueLast4w: Number(r.rev),
  }));

  const byUnits = [...trends].sort((a, b) => b.unitsLast4w - a.unitsLast4w);
  return {
    weeklyTotals,
    topSellers: byUnits.slice(0, 8),
    slowMovers: [...trends].sort((a, b) => a.unitsLast4w - b.unitsLast4w).slice(0, 8),
    allProducts: trends,
  };
}

export type SupplierOffer = {
  supplierId: number;
  supplierName: string;
  unitCost: number;
  packSize: number;
  leadTimeDays: number;
  minOrder: number;
  inStock: boolean;
};

export async function getSupplierPrices(storeId: number, productIds?: number[]) {
  const where = productIds?.length
    ? and(eq(s.products.storeId, storeId), inArray(s.products.id, productIds))
    : eq(s.products.storeId, storeId);
  const rows = await db
    .select({
      productId: s.products.id,
      productName: s.products.name,
      supplierId: s.suppliers.id,
      supplierName: s.suppliers.name,
      unitCost: s.supplierPrices.unitCost,
      packSize: s.supplierPrices.packSize,
      leadTimeDays: s.suppliers.leadTimeDays,
      minOrder: s.suppliers.minOrder,
      inStock: s.supplierPrices.inStock,
    })
    .from(s.supplierPrices)
    .innerJoin(s.products, eq(s.products.id, s.supplierPrices.productId))
    .innerJoin(s.suppliers, eq(s.suppliers.id, s.supplierPrices.supplierId))
    .where(where)
    .orderBy(s.products.name, s.supplierPrices.unitCost);

  const map = new Map<number, { productId: number; productName: string; offers: SupplierOffer[] }>();
  for (const r of rows) {
    if (!map.has(r.productId)) map.set(r.productId, { productId: r.productId, productName: r.productName, offers: [] });
    map.get(r.productId)!.offers.push({
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      unitCost: r.unitCost,
      packSize: r.packSize,
      leadTimeDays: r.leadTimeDays,
      minOrder: r.minOrder,
      inStock: r.inStock,
    });
  }
  return [...map.values()];
}

export async function getSuppliers(storeId: number) {
  const rows = await db
    .select({
      id: s.suppliers.id,
      name: s.suppliers.name,
      city: s.suppliers.city,
      leadTimeDays: s.suppliers.leadTimeDays,
      minOrder: s.suppliers.minOrder,
      notes: s.suppliers.notes,
      simulateFailure: s.suppliers.simulateFailure,
      productCount: sql<number>`count(${s.supplierPrices.id})::int`,
    })
    .from(s.suppliers)
    .leftJoin(s.supplierPrices, eq(s.supplierPrices.supplierId, s.suppliers.id))
    .where(eq(s.suppliers.storeId, storeId))
    .groupBy(s.suppliers.id)
    .orderBy(s.suppliers.id);
  return rows;
}

export async function getRecentPurchaseOrders(storeId: number, limit = 10) {
  return db
    .select({
      id: s.purchaseOrders.id,
      supplierName: s.suppliers.name,
      status: s.purchaseOrders.status,
      total: s.purchaseOrders.total,
      supplierRef: s.purchaseOrders.supplierRef,
      createdAt: s.purchaseOrders.createdAt,
    })
    .from(s.purchaseOrders)
    .innerJoin(s.suppliers, eq(s.suppliers.id, s.purchaseOrders.supplierId))
    .where(eq(s.purchaseOrders.storeId, storeId))
    .orderBy(desc(s.purchaseOrders.id))
    .limit(limit);
}

export async function getExpensesSince(storeId: number, sinceIso: string) {
  const [r] = await db
    .select({ total: sql<number>`coalesce(sum(${s.expenses.amount}), 0)::bigint` })
    .from(s.expenses)
    .where(and(eq(s.expenses.storeId, storeId), gte(s.expenses.createdAt, new Date(sinceIso + "T00:00:00+07:00"))));
  return Number(r.total);
}
