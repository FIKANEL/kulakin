import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getRunState, listRuns } from "@/lib/agent/state";
import { PageHeader } from "@/components/ui";
import { AssistantClient } from "./assistant-client";

export default async function AssistantPage({ searchParams }: PageProps<"/asisten">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const { run } = await searchParams;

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
  const [initial, runs] = await Promise.all([runId ? getRunState(runId, session.storeId) : null, listRuns(session.storeId, 8)]);

  return (
    <>
      <PageHeader
        title="Asisten kulakan"
        description="Beri tujuan dalam kalimat biasa. Agen menyusun rencana, membaca data toko secara otomatis, lalu meminta persetujuan Anda sebelum mengirim pesanan atau pesan apa pun."
      />
      <AssistantClient
        key={initial?.run.id ?? "new"}
        initial={initial}
        recentRuns={runs.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))}
      />
    </>
  );
}
