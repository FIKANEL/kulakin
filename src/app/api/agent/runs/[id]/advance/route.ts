// POST: advance the run by one model turn, then return the new state.
// The browser calls this repeatedly while the run is "running", so every step shows up live.
import { NextResponse } from "next/server";
import { requireSession, badRequest, parseId, baseUrlFrom } from "@/lib/api";
import { allowUse } from "@/lib/usage";
import { advanceRun, stopRun } from "@/lib/agent/runner";
import { getRunState } from "@/lib/agent/state";

export const maxDuration = 60;

export async function POST(req: Request, ctx: RouteContext<"/api/agent/runs/[id]/advance">) {
  const { session, res } = await requireSession();
  if (!session) return res;
  const id = parseId((await ctx.params).id);
  if (!id) return badRequest("ID tidak valid.");
  const before = await getRunState(id, session.storeId);
  if (!before) return badRequest("Tugas tidak ditemukan.", 404);

  if (before.run.status === "running" && before.run.stepCount === 0 && !(await allowUse("run"))) {
    await stopRun(id, "Batas pemakaian demo per jam sudah tercapai. Coba lagi nanti.");
  } else {
    await advanceRun(id, baseUrlFrom(req));
  }
  const after = await getRunState(id, session.storeId);
  if (!after) return badRequest("Tugas tidak ditemukan.", 404); // the store was reset while the model was working
  return NextResponse.json(after);
}
