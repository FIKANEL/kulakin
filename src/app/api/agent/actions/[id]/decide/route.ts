// POST: the owner's decision on a pending WRITE action (approve, approve with edits, reject).
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession, badRequest, cleanText, parseId, baseUrlFrom } from "@/lib/api";
import { decideAction } from "@/lib/agent/approvals";

export const maxDuration = 60;

const Body = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
    items: z.array(z.object({ product_id: z.number().int(), supplier_id: z.number().int(), qty: z.number().int().min(0).max(10_000) })).optional(),
    note: z.string().transform(cleanText).pipe(z.string().max(300)).optional(),
    shown_total: z.number().int().optional(),
  }),
  z.object({ decision: z.literal("reject"), note: z.string().transform(cleanText).pipe(z.string().max(300)).optional() }),
]);

export async function POST(req: Request, ctx: RouteContext<"/api/agent/actions/[id]/decide">) {
  const { session, res } = await requireSession();
  if (!session) return res;
  const id = parseId((await ctx.params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!id || !parsed.success) return badRequest("Jumlah tidak valid. Isi angka bulat, paling banyak 10.000 per barang.");

  const d = parsed.data;
  const result = await decideAction(
    id,
    session.userId,
    session.storeId,
    d.decision === "approve" ? { decision: "approve", editedItems: d.items, note: d.note, shownTotal: d.shown_total } : { decision: "reject", note: d.note },
    baseUrlFrom(req),
  );
  if (!result.ok) return NextResponse.json(result, { status: result.alreadyDecided ? 409 : 400 });
  return NextResponse.json(result);
}
