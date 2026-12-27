// MOCK supplier API (for the demo only): receives purchase orders by webhook.
// - Verifies an HMAC signature so random visitors cannot post orders.
// - Honors Idempotency-Key: the same key always returns the same supplier reference (no duplicate orders).
// - Can simulate an outage (Supplier page switch) to demonstrate error handling.
import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { isSignedBy } from "@/lib/secret";

const Order = z.looseObject({ supplier_id: z.number().int(), po_number: z.string(), total: z.number().int() });

export async function POST(req: Request) {
  const raw = await req.text();
  const key = req.headers.get("idempotency-key");
  if (!key) return NextResponse.json({ error: "Idempotency-Key wajib" }, { status: 400 });
  // The key is part of the signature, so a copied webhook cannot be replayed as a new order.
  if (!isSignedBy("webhook", `${key}.${raw}`, req.headers.get("x-signature") ?? "")) {
    return NextResponse.json({ error: "Tanda tangan webhook tidak valid" }, { status: 401 });
  }

  const parsed = Order.safeParse(JSON.parse(raw));
  if (!parsed.success) return NextResponse.json({ error: "Isi pesanan tidak valid" }, { status: 400 });
  const body = parsed.data;
  const [supplier] = await db.select().from(s.suppliers).where(eq(s.suppliers.id, body.supplier_id));
  if (!supplier) return NextResponse.json({ error: "Supplier tidak dikenal" }, { status: 404 });

  const [existing] = await db.select().from(s.supplierInbox).where(eq(s.supplierInbox.idempotencyKey, key));
  if (existing) return NextResponse.json({ accepted: true, supplier_ref: existing.supplierRef, duplicate: true });

  if (body.total < supplier.minOrder) {
    return NextResponse.json({ error: `Di bawah minimum order ${supplier.name}` }, { status: 422 });
  }

  if (supplier.simulateFailure) {
    await new Promise((r) => setTimeout(r, 1200));
    return NextResponse.json({ error: `Server ${supplier.name} sedang gangguan (simulasi)` }, { status: 503 });
  }

  const ref = `${supplier.name.split(" ").map((w) => w[0]).join("").toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
  const inserted = await db
    .insert(s.supplierInbox)
    .values({ supplierId: supplier.id, idempotencyKey: key, payload: body, supplierRef: ref })
    .onConflictDoNothing()
    .returning();
  if (!inserted.length) {
    const [again] = await db.select().from(s.supplierInbox).where(eq(s.supplierInbox.idempotencyKey, key));
    return NextResponse.json({ accepted: true, supplier_ref: again.supplierRef, duplicate: true });
  }
  return NextResponse.json({ accepted: true, supplier_ref: ref, estimated_delivery_days: supplier.leadTimeDays });
}
