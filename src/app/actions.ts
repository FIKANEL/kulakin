"use server";
// Server actions for simple form buttons (login, logout, demo maintenance).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { seedDemoData } from "@/db/seed";
import { SESSION_COOKIE, getSession, signSession } from "@/lib/auth";

export async function loginDemo() {
  let [user] = await db.select().from(s.users).where(eq(s.users.email, "demo@kulakin.app")).limit(1);
  if (!user) {
    // Empty database (fresh deploy): create the demo state on first login.
    await seedDemoData(db);
    [user] = await db.select().from(s.users).where(eq(s.users.email, "demo@kulakin.app")).limit(1);
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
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
  await seedDemoData(db);
  revalidatePath("/", "layout");
  redirect("/");
}

// Demo switch for test scenario 5: make one supplier's webhook fail.
export async function toggleSupplierFailure(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const id = Number(formData.get("supplierId"));
  const [sup] = await db.select().from(s.suppliers).where(eq(s.suppliers.id, id));
  if (!sup) return;
  await db.update(s.suppliers).set({ simulateFailure: !sup.simulateFailure }).where(eq(s.suppliers.id, id));
  await db.insert(s.auditLog).values({
    storeId: session.storeId,
    actor: `user:${session.userId}`,
    action: "supplier_failure_toggled",
    detail: { supplierId: id, simulateFailure: !sup.simulateFailure },
  });
  revalidatePath("/supplier");
}
