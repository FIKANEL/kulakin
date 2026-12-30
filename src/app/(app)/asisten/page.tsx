import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getSession } from "@/lib/auth";
import { parseId } from "@/lib/api";
import { getRunState, listRuns } from "@/lib/agent/state";
import { getInventory } from "@/lib/store-data";
import { Page, PageHeader } from "@/components/ui";
import { AssistantClient } from "./assistant-client";

export const metadata = { title: "Asisten" };

export default async function AssistantPage({ searchParams }: PageProps<"/asisten">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const { run, tujuan } = await searchParams;

  // Open the requested run, or continue an unfinished one so a refresh never loses the approval card.
  // The address always names the run, so Back, refresh and a second tab all show the same thing.
  const runId = typeof run === "string" ? parseId(run) : null;
  if (!runId) {
    const [open] = await db
      .select({ id: s.agentRuns.id })
      .from(s.agentRuns)
      .where(and(eq(s.agentRuns.storeId, session.storeId), inArray(s.agentRuns.status, ["running", "awaiting_approval"])))
      .orderBy(desc(s.agentRuns.id))
      .limit(1);
    if (open) redirect(`/asisten?run=${open.id}`);
  }
  const [initial, runs, inventory] = await Promise.all([
    runId ? getRunState(runId, session.storeId) : null,
    listRuns(session.storeId, 8),
    getInventory(session.storeId),
  ]);
  const urgent = inventory
    .filter((r) => r.daysWithIncoming !== null && r.daysWithIncoming < 3)
    .sort((a, b) => a.daysWithIncoming! - b.daysWithIncoming!)
    .slice(0, 8)
    .map((r) => ({ id: r.productId, name: r.name, qty: r.qty + r.incomingQty, unit: r.unit, days: r.daysWithIncoming! }));

  return (
    <Page>
      <PageHeader title="Asisten kulakan" description="Tidak ada pesanan atau pesan yang terkirim sebelum Anda setujui." />
      {run !== undefined && !initial && (
        <p role="alert" className="mb-6 rounded-lg border-2 border-line-strong bg-surface px-4 py-3">
          Tugas itu tidak ditemukan. Mungkin data demo sudah direset. Anda bisa memberi tugas baru di bawah.
        </p>
      )}
      <AssistantClient
        key={initial?.run.id ?? "new"}
        initial={initial}
        initialGoal={typeof tujuan === "string" ? tujuan.slice(0, 500) : ""}
        urgent={urgent}
        recentRuns={runs.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))}
      />
    </Page>
  );
}
