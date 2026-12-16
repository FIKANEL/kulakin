// Resets the database to a known demo state.
// Why deterministic: every reset produces the same numbers, so the demo video and the live final behave the same.
// Sales dates are relative to "today" (WIB), so the data always looks current.
import { sql } from "drizzle-orm";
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

export type SeedOptions = { withInjectionSample?: boolean };

export async function seedDemoData(db: Db, opts: SeedOptions = {}) {
  const rand = rng(20270106);

  await db.execute(sql`TRUNCATE TABLE
    notifications, supplier_inbox, audit_log, expenses, po_items, purchase_orders,
    action_requests, agent_steps, agent_runs, supplier_prices, suppliers, sales,
    inventory, products, stores, users RESTART IDENTITY CASCADE`);

  const [user] = await db
    .insert(s.users)
    .values({ name: "Bu Sari (akun demo)", email: "demo@kulakin.app", role: "owner" })
    .returning();
  const [store] = await db
    .insert(s.stores)
    .values({ name: "Toko Kelontong Bu Sari", ownerId: user.id, city: "Surabaya", notifyContact: "+62 812-0000-0000 (dummy)" })
    .returning();

  const products = await db
    .insert(s.products)
    .values(
      SEED_PRODUCTS.map((p) => ({
        storeId: store.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        unit: p.unit,
        sellPrice: p.sellPrice,
        minStock: p.minStock,
      })),
    )
    .returning();

  await db.insert(s.inventory).values(products.map((p, i) => ({ productId: p.id, qty: SEED_PRODUCTS[i].stock })));

  // Daily sales for the last 10 weeks. Weekends sell ~25% more; trend grows linearly over the period.
  const today = todayWib();
  const days = SALES_WEEKS * 7;
  const saleRows: (typeof s.sales.$inferInsert)[] = [];
  products.forEach((p, i) => {
    const sp = SEED_PRODUCTS[i];
    for (let d = days; d >= 1; d--) {
      const day = addDays(today, -d);
      const progress = (days - d) / days; // 0 → 1
      const trendFactor = 1 + (sp.trend - 1) * progress * 2;
      const weekday = new Date(day + "T00:00:00Z").getUTCDay();
      const weekendFactor = weekday === 0 || weekday === 6 ? 1.25 : 0.9;
      const mean = (sp.weekly / 7) * trendFactor * weekendFactor;
      const qty = Math.max(0, Math.round(mean * (0.6 + rand() * 0.8)));
      if (qty > 0) saleRows.push({ productId: p.id, day, qty, unitPrice: sp.sellPrice });
    }
  });
  for (let i = 0; i < saleRows.length; i += 1000) await db.insert(s.sales).values(saleRows.slice(i, i + 1000));

  const suppliers = await db
    .insert(s.suppliers)
    .values(
      SEED_SUPPLIERS.map((sp, idx) => ({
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
  await db.insert(s.supplierPrices).values(priceRows);

  await db.insert(s.auditLog).values({
    storeId: store.id,
    actor: "system",
    action: "demo_reset",
    detail: { products: products.length, suppliers: suppliers.length, salesRows: saleRows.length },
  });

  return { userId: user.id, storeId: store.id, products: products.length, suppliers: suppliers.length, salesRows: saleRows.length };
}
