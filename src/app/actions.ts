"use server";
// Server actions for simple form buttons (login, logout, demo maintenance).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { createDemoStore, resetDemoStore } from "@/db/seed";
import { parseId } from "@/lib/api";
import { allowUse } from "@/lib/usage";
import { SESSION_COOKIE, SESSION_DAYS, getSession, signSession } from "@/lib/auth";

export async function loginDemo() {
  if (await getSession()) redirect("/"); // keep the store this visitor already has
  if (!(await allowUse("login"))) redirect("/masuk?penuh=1");
  // Every login gets its own copy of the store.
  const { userId } = await createDemoStore(db);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  });
  redirect("/");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/masuk");
}

// "Reset Data Demo": allowed maintenance after code freeze (restores the seed state).
export async function resetDemo() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  await resetDemoStore(db, session.storeId);
  revalidatePath("/", "layout");
  redirect("/");
}

// Demo switch for test scenario 5: make one supplier's webhook fail.
export async function toggleSupplierFailure(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const id = parseId(String(formData.get("supplierId")));
  if (!id) return;
  const [sup] = await db.select().from(s.suppliers).where(and(eq(s.suppliers.id, id), eq(s.suppliers.storeId, session.storeId)));
  if (!sup) return;
  await db.update(s.suppliers).set({ simulateFailure: !sup.simulateFailure }).where(eq(s.suppliers.id, id));
  await db.insert(s.auditLog).values({
    storeId: session.storeId,
    actor: `user:${session.userId}`,
    action: "supplier_failure_toggled",
    detail: { supplierId: id, supplier: sup.name, simulateFailure: !sup.simulateFailure },
  });
  revalidatePath("/supplier");
}
