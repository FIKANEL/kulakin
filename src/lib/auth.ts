// Minimal demo authentication: one signed cookie holding the user id and an expiry date.
// Why not a full auth library: the competition only needs a one-click demo login,
// and a signed cookie is easy to explain and has no external dependency.
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { isSignedBy, sign } from "./secret";

export const SESSION_COOKIE = "kulakin_session";

export const SESSION_DAYS = 14;

// Cookie = "<user id>.<expiry>.<signature>". Changing the id or the expiry breaks the signature.
export function signSession(userId: number): string {
  const body = `${userId}.${Date.now() + SESSION_DAYS * 24 * 3600 * 1000}`;
  return `${body}.${sign("session", body)}`;
}

export function verifySession(token: string | undefined): number | null {
  const [id, expires, signature] = (token ?? "").split(".");
  if (!id || !expires || !signature || !isSignedBy("session", `${id}.${expires}`, signature)) return null;
  return Number(expires) > Date.now() ? Number(id) : null;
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
