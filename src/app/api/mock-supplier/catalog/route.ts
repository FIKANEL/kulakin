// MOCK supplier API: public read-only price catalog (useful to show the integration in the demo).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";

export async function GET(req: Request) {
  const supplierId = Number(new URL(req.url).searchParams.get("supplier_id"));
  if (!Number.isInteger(supplierId)) return NextResponse.json({ error: "supplier_id wajib" }, { status: 400 });
  const rows = await db
    .select({ product: s.products.name, sku: s.products.sku, unit_cost: s.supplierPrices.unitCost, pack_size: s.supplierPrices.packSize })
    .from(s.supplierPrices)
    .innerJoin(s.products, eq(s.products.id, s.supplierPrices.productId))
    .where(eq(s.supplierPrices.supplierId, supplierId));
  return NextResponse.json({ supplier_id: supplierId, items: rows });
}
