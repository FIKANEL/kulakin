// POST: start a new agent run from a high-level goal. GET: list recent runs.
import { NextResponse } from "next/server";
import { z } from "zod";
import { gt, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireSession, badRequest } from "@/lib/api";
import { createRun, RunBusyError } from "@/lib/agent/runner";
import { listRuns } from "@/lib/agent/state";

// Protects the LLM quota on a public demo: per visitor, and for all visitors together.
const RUNS_PER_HOUR = 30;
const RUNS_PER_HOUR_TOTAL = Number(process.env.AGENT_RUNS_PER_HOUR_TOTAL ?? 200);

export async function POST(req: Request) {
  const { session, res } = await requireSession();
  if (!session) return res;

  const body = z.object({ goal: z.string().trim().min(3).max(500) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return badRequest("Tujuan harus diisi (3-500 karakter).");

  const [{ n, all }] = await db
    .select({ n: sql<number>`(count(*) filter (where ${s.agentRuns.storeId} = ${session.storeId}))::int`, all: sql<number>`count(*)::int` })
    .from(s.agentRuns)
    .where(gt(s.agentRuns.createdAt, sql`now() - interval '1 hour'`));
  if (n >= RUNS_PER_HOUR || all >= RUNS_PER_HOUR_TOTAL) return badRequest("Batas pemakaian demo per jam sudah tercapai. Coba lagi beberapa menit lagi.", 429);

  try {
    const run = await createRun({ storeId: session.storeId, userId: session.userId, goal: body.data.goal });
    return NextResponse.json({ runId: run.id });
  } catch (e) {
    if (e instanceof RunBusyError) return badRequest(e.message, 409);
    throw e;
  }
}

export async function GET() {
  const { session, res } = await requireSession();
  if (!session) return res;
  return NextResponse.json({ runs: await listRuns(session.storeId) });
}
