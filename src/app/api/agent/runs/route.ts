// POST: start a new agent run from a high-level goal.
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession, badRequest } from "@/lib/api";
import { createRun, RunBusyError } from "@/lib/agent/runner";

export async function POST(req: Request) {
  const { session, res } = await requireSession();
  if (!session) return res;

  const body = z.object({ goal: z.string().transform((v) => v.replace(/\p{Cc}/gu, " ").trim()).pipe(z.string().min(3).max(500)) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return badRequest("Tujuan harus diisi (3-500 karakter).");

  try {
    const run = await createRun({ storeId: session.storeId, userId: session.userId, goal: body.data.goal });
    return NextResponse.json({ runId: run.id });
  } catch (e) {
    if (e instanceof RunBusyError) return badRequest(e.message, 409);
    throw e;
  }
}
