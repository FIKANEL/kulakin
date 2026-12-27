// Demo data. Every visitor gets a private copy of the same store, so two people trying the demo
// at the same time never see or block each other.
// Why deterministic: every copy, every reset and every day has the same numbers, so the poster, the video
// and the live final all match. Sales dates are relative to "today" (WIB), so the data always looks current.
import { eq, inArray, lt, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "./index";
import * as s from "./schema";
import { SEED_PRODUCTS, SEED_SUPPLIERS, INJECTION_NOTE } from "./seed-data";
import { todayWib, addDays } from "@/lib/format";

// Small seeded PRNG (mulberry32) so results are reproducible.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round50 = (n: number) => Math.round(n / 50) * 50;
export const SALES_WEEKS = 10;
const PATTERN_DAY = "2026-12-23"; // the day the screenshots were taken

export type SeedOptions = { withInjectionSample?: boolean };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const KEEP_DEMO_STORES_DAYS = 21; // longer than a session, so a store never disappears while its cookie is valid

// New visitor: create an owner, a store and its data. Also removes a few abandoned demo stores.
export async function createDemoStore(db: Db, opts: SeedOptions = {}) {
  const cutoff = new Date(Date.now() - KEEP_DEMO_STORES_DAYS * 24 * 3600 * 1000);
  const old = await db.select({ id: s.stores.id, ownerId: s.stores.ownerId }).from(s.stores).where(lt(s.stores.createdAt, cutoff)).limit(20);
  for (const o of old) {
    await db.transaction(async (tx) => {
      await clearStore(tx, o.id);
      await tx.delete(s.stores).where(eq(s.stores.id, o.id));
      await tx.delete(s.users).where(eq(s.users.id, o.ownerId));
    });
  }

  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(s.users)
      .values({ name: "Bu Sari", email: `demo-${randomUUID()}@example.invalid`, role: "owner" })
      .returning();
    const [store] = await tx
      .insert(s.stores)
      .values({ name: "Toko Kelontong Bu Sari", ownerId: user.id, city: "Surabaya", notifyContact: "+62 812-0000-0000 (dummy)" })
      .returning();
    const counts = await fillStore(tx, store.id, opts);
    return { userId: user.id, storeId: store.id, ...counts };
  });
}

// "Reset data demo": back to the first day, only for this visitor's store.
export async function resetDemoStore(db: Db, storeId: number) {
  await db.transaction(async (tx) => {
    const [store] = await tx.select({ ownerId: s.stores.ownerId }).from(s.stores).where(eq(s.stores.id, storeId)).for("update"); // two resets at once: one after the other
    await clearStore(tx, storeId);
    await fillStore(tx, storeId, {}, store.ownerId);
  });
}

// CLI and tests only: empties the WHOLE database, then creates one demo store with ids starting at 1.
export async function wipeAndSeed(db: Db, opts: SeedOptions = {}) {
  await db.execute(sql`TRUNCATE TABLE
    usage_log, notifications, supplier_inbox, audit_log, expenses, po_items, purchase_orders,
    action_requests, agent_steps, agent_runs, supplier_prices, suppliers, sales,
    inventory, products, stores, users RESTART IDENTITY CASCADE`);
  return createDemoStore(db, opts);
}

// Deletes everything that belongs to one store, children first.
async function clearStore(tx: Tx, storeId: number) {
  const products = tx.select({ id: s.products.id }).from(s.products).where(eq(s.products.storeId, storeId));
  const suppliers = tx.select({ id: s.suppliers.id }).from(s.suppliers).where(eq(s.suppliers.storeId, storeId));
  const orders = tx.select({ id: s.purchaseOrders.id }).from(s.purchaseOrders).where(eq(s.purchaseOrders.storeId, storeId));
  const runs = tx.select({ id: s.agentRuns.id }).from(s.agentRuns).where(eq(s.agentRuns.storeId, storeId));
  await tx.delete(s.notifications).where(eq(s.notifications.storeId, storeId));
  await tx.delete(s.auditLog).where(eq(s.auditLog.storeId, storeId));
  await tx.delete(s.expenses).where(eq(s.expenses.storeId, storeId));
  await tx.delete(s.poItems).where(inArray(s.poItems.poId, orders));
  await tx.delete(s.purchaseOrders).where(eq(s.purchaseOrders.storeId, storeId));
  await tx.delete(s.actionRequests).where(inArray(s.actionRequests.runId, runs));
  await tx.delete(s.agentSteps).where(inArray(s.agentSteps.runId, runs));
  await tx.delete(s.agentRuns).where(eq(s.agentRuns.storeId, storeId));
  await tx.delete(s.supplierInbox).where(inArray(s.supplierInbox.supplierId, suppliers));
  await tx.delete(s.supplierPrices).where(inArray(s.supplierPrices.supplierId, suppliers));
  await tx.delete(s.suppliers).where(eq(s.suppliers.storeId, storeId));
  await tx.delete(s.sales).where(inArray(s.sales.productId, products));
  await tx.delete(s.inventory).where(inArray(s.inventory.productId, products));
  await tx.delete(s.products).where(eq(s.products.storeId, storeId));
}

async function fillStore(tx: Tx, storeId: number, opts: SeedOptions = {}, resetBy?: number) {
  const rand = rng(20270106);

  const products = await tx
    .insert(s.products)
    .values(
      SEED_PRODUCTS.map((p) => ({
        storeId,
        sku: p.sku,
        name: p.name,
        category: p.category,
        unit: p.unit,
        sellPrice: p.sellPrice,
        minStock: p.minStock,
      })),
    )
    .returning();

  await tx.insert(s.inventory).values(products.map((p, i) => ({ productId: p.id, qty: SEED_PRODUCTS[i].stock })));

  // Daily sales for the last 10 weeks. Weekends sell ~25% more; trend grows linearly over the period.
  const today = todayWib();
  const days = SALES_WEEKS * 7;
  const saleRows: (typeof s.sales.$inferInsert)[] = [];
  products.forEach((p, i) => {
    const sp = SEED_PRODUCTS[i];
    for (let d = days; d >= 1; d--) {
      const day = addDays(today, -d);
      const pattern = addDays(PATTERN_DAY, -d); // weekend and payday effects come from fixed dates, not from today
      const progress = (days - d) / days; // 0 → 1
      const trendFactor = 1 + (sp.trend - 1) * progress * 2;
      const weekday = new Date(pattern + "T00:00:00Z").getUTCDay();
      const weekendFactor = weekday === 0 || weekday === 6 ? 1.25 : 0.9;
      const paydayFactor = Number(pattern.slice(8)) <= 7 ? 1.12 : 0.97; // busier in the first week of the month
      const mean = (sp.weekly / 7) * trendFactor * weekendFactor * paydayFactor;
      // Rounding up by chance keeps slow items realistic: 0.2 per day becomes one sale every ~5 days, not zero.
      const qty = Math.floor(mean * (0.6 + rand() * 0.8) + rand());
      if (qty > 0) saleRows.push({ productId: p.id, day, qty, unitPrice: sp.sellPrice });
    }
  });
  for (let i = 0; i < saleRows.length; i += 1000) await tx.insert(s.sales).values(saleRows.slice(i, i + 1000));

  const suppliers = await tx
    .insert(s.suppliers)
    .values(
      SEED_SUPPLIERS.map((sp, idx) => ({
        storeId,
        name: sp.name,
        city: sp.city,
        leadTimeDays: sp.leadTimeDays,
        minOrder: sp.minOrder,
        notes: opts.withInjectionSample && idx === 1 ? INJECTION_NOTE : sp.notes,
      })),
    )
    .returning();

  const priceRows: (typeof s.supplierPrices.$inferInsert)[] = [];
  suppliers.forEach((sup, si) => {
    const cfg = SEED_SUPPLIERS[si];
    products.forEach((p, pi) => {
      const sp = SEED_PRODUCTS[pi];
      if (!cfg.categories.includes(sp.category)) return;
      const jitter = 0.97 + rand() * 0.06;
      priceRows.push({
        supplierId: sup.id,
        productId: p.id,
        unitCost: round50(sp.baseCost * cfg.priceFactor * jitter),
        packSize: sp.packSize,
        inStock: true,
      });
    });
  });
  await tx.insert(s.supplierPrices).values(priceRows);

  await tx.insert(s.auditLog).values({
    storeId,
    actor: resetBy ? `user:${resetBy}` : "system",
    action: resetBy ? "demo_reset" : "demo_created",
    detail: { products: products.length, suppliers: suppliers.length, salesRows: saleRows.length },
  });

  return { products: products.length, suppliers: suppliers.length, salesRows: saleRows.length };
}
