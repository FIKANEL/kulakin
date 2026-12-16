// POST: advance the run by one model turn, then return the new state.
// The browser calls this repeatedly while the run is "running", so every step shows up live.
import { NextResponse } from "next/server";
import { requireSession, badRequest, baseUrlFrom } from "@/lib/api";
import { advanceRun } from "@/lib/agent/runner";
import { getRunState } from "@/lib/agent/state";

export const maxDuration = 60;

export async function POST(req: Request, ctx: RouteContext<"/api/agent/runs/[id]/advance">) {
  const { session, res } = await requireSession();
  if (!session) return res;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return badRequest("ID tidak valid.");
  const before = await getRunState(id, session.storeId);
  if (!before) return badRequest("Tugas tidak ditemukan.", 404);

  await advanceRun(id, baseUrlFrom(req));
  return NextResponse.json(await getRunState(id, session.storeId));
}
