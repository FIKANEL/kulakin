import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getRunState, listRuns } from "@/lib/agent/state";
import { getInventory } from "@/lib/store-data";
import { PageHeader } from "@/components/ui";
import { AssistantClient } from "./assistant-client";

export default async function AssistantPage({ searchParams }: PageProps<"/asisten">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const { run, tujuan } = await searchParams;

  // Open the requested run, or continue an unfinished one so a refresh never loses the approval card.
  let runId = typeof run === "string" ? Number(run) : null;
  if (!runId) {
    const [open] = await db
      .select({ id: s.agentRuns.id })
      .from(s.agentRuns)
      .where(and(eq(s.agentRuns.storeId, session.storeId), inArray(s.agentRuns.status, ["running", "awaiting_approval"])))
      .orderBy(desc(s.agentRuns.id))
      .limit(1);
    runId = open?.id ?? null;
  }
  const [initial, runs, inventory] = await Promise.all([
    runId ? getRunState(runId, session.storeId) : null,
    listRuns(session.storeId, 8),
    getInventory(session.storeId),
  ]);
  const urgent = inventory
    .filter((r) => r.daysOfCover !== null && r.daysOfCover < 3)
    .sort((a, b) => a.daysOfCover! - b.daysOfCover!)
    .slice(0, 8)
    .map((r) => ({ id: r.productId, name: r.name, qty: r.qty, unit: r.unit, days: r.daysOfCover! }));

  return (
    <>
      <PageHeader title="Asisten kulakan" description="Tidak ada pesanan atau pesan yang terkirim sebelum Anda setujui." />
      <AssistantClient
        key={initial?.run.id ?? "new"}
        initial={initial}
        initialGoal={typeof tujuan === "string" ? tujuan.slice(0, 500) : ""}
        urgent={urgent}
        recentRuns={runs.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))}
      />
    </>
  );
}
