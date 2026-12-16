// GET: current state of a run (plan, trace, approvals).
import { NextResponse } from "next/server";
import { requireSession, badRequest } from "@/lib/api";
import { getRunState } from "@/lib/agent/state";

export async function GET(_req: Request, ctx: RouteContext<"/api/agent/runs/[id]">) {
  const { session, res } = await requireSession();
  if (!session) return res;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return badRequest("ID tidak valid.");
  const state = await getRunState(id, session.storeId);
  if (!state) return badRequest("Tugas tidak ditemukan.", 404);
  return NextResponse.json(state);
}
