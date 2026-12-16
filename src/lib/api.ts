// Helpers shared by API route handlers.
import { NextResponse } from "next/server";
import { getSession } from "./auth";

export async function requireSession() {
  const session = await getSession();
  if (!session) return { session: null, res: NextResponse.json({ error: "Silakan masuk dulu." }, { status: 401 }) } as const;
  return { session, res: null } as const;
}

// Base URL of this app, used to call the internal mock supplier API over real HTTP.
export function baseUrlFrom(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  return new URL(req.url).origin;
}

export function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
