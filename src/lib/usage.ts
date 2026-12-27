// Limits for a public demo without accounts: they protect the LLM quota and the free database.
// A run counts when it makes its first model call, so unused tasks cannot eat the quota of other visitors.
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { limitFromEnv } from "./env";
import { appSecret } from "./secret";

// Per hour. Everyone on one Wi-Fi shares an address, so the limits can be raised for a live event without a new version.
const PER_VISITOR = {
  login: limitFromEnv("DEMO_LOGINS_PER_HOUR", 20),
  run: limitFromEnv("AGENT_RUNS_PER_HOUR", 30),
};
const RUNS_ALL_VISITORS = limitFromEnv("AGENT_RUNS_PER_HOUR_TOTAL", 200);

async function visitorKey() {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  return createHmac("sha256", appSecret()).update(`visitor:${ip}`).digest("base64url").slice(0, 22);
}

/** Records one use and returns true, or returns false when the hourly limit is reached. */
export async function allowUse(kind: keyof typeof PER_VISITOR): Promise<boolean> {
  const visitor = await visitorKey();
  return db.transaction(async (tx) => {
    // One at a time: without this, requests arriving together all see the same count and all pass.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`usage:${kind}`}))`);
    const [{ mine, all }] = await tx
      .select({ mine: sql<number>`(count(*) filter (where ${s.usageLog.visitor} = ${visitor}))::int`, all: sql<number>`count(*)::int` })
      .from(s.usageLog)
      .where(and(eq(s.usageLog.kind, kind), gt(s.usageLog.createdAt, sql`now() - interval '1 hour'`)));
    if (mine >= PER_VISITOR[kind] || (kind === "run" && all >= RUNS_ALL_VISITORS)) return false;
    await tx.insert(s.usageLog).values({ kind, visitor });
    if (kind === "login") await tx.delete(s.usageLog).where(lt(s.usageLog.createdAt, sql`now() - interval '1 day'`));
    return true;
  });
}
