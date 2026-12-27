// The one server secret. It signs session cookies and supplier webhooks; the text before ":" keeps the uses apart.
import { createHmac, timingSafeEqual } from "node:crypto";

export function appSecret() {
  const v = process.env.AUTH_SECRET;
  if (!v || v.length < 16) throw new Error("AUTH_SECRET must be set (min 16 chars)");
  return v;
}

export function sign(purpose: "session" | "webhook", text: string) {
  return createHmac("sha256", appSecret()).update(`${purpose}:${text}`).digest("base64url");
}

export function isSignedBy(purpose: "session" | "webhook", text: string, signature: string) {
  const a = Buffer.from(signature);
  const b = Buffer.from(sign(purpose, text));
  return a.length === b.length && timingSafeEqual(a, b);
}
