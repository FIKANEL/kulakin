// Helpers shared by API route handlers.
import { NextResponse } from "next/server";
import { getSession } from "./auth";

export async function requireSession() {
  const session = await getSession();
  if (!session) return { session: null, res: NextResponse.json({ error: "Anda sudah keluar dari toko demo. Muat ulang halaman ini untuk masuk lagi." }, { status: 401 }) } as const;
  return { session, res: null } as const;
}

// Base URL of this app, used to call the internal mock supplier API over real HTTP.
export function baseUrlFrom(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  return new URL(req.url).origin;
}

// Ids from the address bar: whole positive numbers that fit a PostgreSQL integer, otherwise null.
export function parseId(text: string): number | null {
  return /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
}

// What people type. PostgreSQL refuses half emojis and control characters, so they are replaced before saving.
export const cleanText = (text: string) => text.toWellFormed().replace(/\p{Cc}/gu, " ").trim();

export function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
