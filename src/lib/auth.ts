// Minimal demo authentication: one signed cookie holding the user id.
// Why not a full auth library: the competition only needs a one-click demo login,
// and a signed cookie is easy to explain and has no external dependency.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";

export const SESSION_COOKIE = "kulakin_session";

function secret() {
  const v = process.env.AUTH_SECRET;
  if (!v || v.length < 16) throw new Error("AUTH_SECRET must be set (min 16 chars)");
  return v;
}

export function signSession(userId: number): string {
  const sig = createHmac("sha256", secret()).update(String(userId)).digest("base64url");
  return `${userId}.${sig}`;
}

export function verifySession(token: string | undefined): number | null {
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig) return null;
  const expected = createHmac("sha256", secret()).update(id).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return Number(id);
}

export type Session = { userId: number; userName: string; storeId: number; storeName: string };

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const userId = verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const [row] = await db
    .select({ userId: s.users.id, userName: s.users.name, storeId: s.stores.id, storeName: s.stores.name })
    .from(s.users)
    .innerJoin(s.stores, eq(s.stores.ownerId, s.users.id))
    .where(eq(s.users.id, userId))
    .limit(1);
  return row ?? null; // null when the demo store has been cleaned up
}
