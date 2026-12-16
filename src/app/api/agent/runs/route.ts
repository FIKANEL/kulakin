// POST: start a new agent run from a high-level goal. GET: list recent runs.
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { requireSession, badRequest } from "@/lib/api";
import { createRun } from "@/lib/agent/runner";
import { listRuns } from "@/lib/agent/state";

const RUNS_PER_HOUR = 30; // protects the LLM quota on a public demo

export async function POST(req: Request) {
  const { session, res } = await requireSession();
  if (!session) return res;

  const body = z.object({ goal: z.string().trim().min(3).max(500) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return badRequest("Tujuan harus diisi (3-500 karakter).");

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.agentRuns)
    .where(and(eq(s.agentRuns.storeId, session.storeId), gt(s.agentRuns.createdAt, sql`now() - interval '1 hour'`)));
  if (n >= RUNS_PER_HOUR) return badRequest("Batas demo tercapai (30 tugas per jam). Coba lagi nanti.", 429);

  const busy = await db
    .select({ id: s.agentRuns.id })
    .from(s.agentRuns)
    .where(and(eq(s.agentRuns.storeId, session.storeId), eq(s.agentRuns.status, "awaiting_approval")))
    .limit(1);
  if (busy.length) return badRequest("Masih ada aksi yang menunggu persetujuan. Putuskan dulu sebelum memberi tugas baru.", 409);

  const run = await createRun({ storeId: session.storeId, userId: session.userId, goal: body.data.goal });
  return NextResponse.json({ runId: run.id });
}

export async function GET() {
  const { session, res } = await requireSession();
  if (!session) return res;
  return NextResponse.json({ runs: await listRuns(session.storeId) });
}
