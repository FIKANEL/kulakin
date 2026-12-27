import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getSession } from "@/lib/auth";
import { rupiah, formatWib } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, th, td, tdNum, type Tone } from "@/components/ui";

export const metadata = { title: "Riwayat" };

const ACTION_LABEL: Record<string, string> = {
  demo_created: "Toko demo dibuat",
  demo_reset: "Data demo direset",
  agent_run_started: "Tugas diberikan ke agen",
  approval_requested: "Agen meminta persetujuan",
  action_approved: "Pemilik menyetujui",
  action_approved_with_edits: "Pemilik mengubah lalu menyetujui",
  action_rejected: "Pemilik menolak",
  purchase_orders_submitted: "Pesanan dikirim ke supplier",
  supplier_failure_toggled: "Uji gangguan supplier",
};

const REQ_STATUS: Record<string, [Tone, string]> = {
  pending: ["warn", "Menunggu"],
  approved: ["accent", "Disetujui"],
  executed: ["ok", "Terkirim"],
  partial: ["warn", "Terkirim sebagian"],
  failed: ["danger", "Gagal"],
  rejected: ["neutral", "Ditolak"],
};

function actionLabel(action: string, detail: unknown) {
  const results = (detail as { results?: { status: string }[] } | null)?.results;
  if (results?.length && results.every((r) => r.status === "failed")) return "Pesanan gagal dikirim";
  return ACTION_LABEL[action] ?? action;
}

// One readable line per audit entry: who did it, and the number that matters.
function describe(actor: string, detail: unknown): string {
  const d = detail as { goal?: string; summary?: string; note?: string | null; total?: number; results?: { status: string }[]; simulateFailure?: boolean; supplier?: string };
  if (d.simulateFailure !== undefined) return `Pemilik: ${d.supplier ?? "supplier"} ${d.simulateFailure ? "dibuat gangguan" : "dipulihkan"}`;
  const who = actor.startsWith("user:") ? "Pemilik" : actor.startsWith("agent:") ? `Agen, tugas ${actor.split(":")[2]}` : "Sistem";
  const failed = d.results?.filter((r) => r.status === "failed").length ?? 0;
  const what = d.goal ?? d.summary ?? d.note ?? (d.results ? `${d.results.length} pesanan, ${rupiah(d.total ?? 0)}${failed ? `, ${failed} gagal` : ""}` : null);
  return what ? `${who}: ${what}` : who;
}

export default async function HistoryPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");

  const [requests, audit, notes] = await Promise.all([
    db
      .select({ r: s.actionRequests, goal: s.agentRuns.goal })
      .from(s.actionRequests)
      .innerJoin(s.agentRuns, eq(s.agentRuns.id, s.actionRequests.runId))
      .where(eq(s.agentRuns.storeId, session.storeId))
      .orderBy(desc(s.actionRequests.id))
      .limit(30),
    db.select().from(s.auditLog).where(eq(s.auditLog.storeId, session.storeId)).orderBy(desc(s.auditLog.id)).limit(50),
    db.select().from(s.notifications).where(eq(s.notifications.storeId, session.storeId)).orderBy(desc(s.notifications.id)).limit(10),
  ]);

  return (
    <>
      <PageHeader title="Riwayat" description="Semua yang diajukan agen, keputusan Anda, dan hasilnya. Terhapus hanya kalau data demo direset." />

      <Card>
        <CardHeader title="Permintaan persetujuan" />
        {requests.length === 0 ? (
          <EmptyState>Belum ada aksi yang diajukan agen.</EmptyState>
        ) : (
          <Table
            head={
              <tr>
                <th className={`${th} hidden lg:table-cell`}>Waktu</th>
                <th className={`${th} hidden xl:table-cell`}>Aksi</th>
                <th className={th}>Tugas</th>
                <th className={`${th} text-right`}>Nilai</th>
                <th className={th}>Status</th>
              </tr>
            }
          >
            {requests.map(({ r, goal }) => {
              const [tone, label] = REQ_STATUS[r.status] ?? ["neutral", r.status];
              return (
                <tr key={r.id}>
                  <td className={`${td} hidden whitespace-nowrap text-ink-muted lg:table-cell`}>{formatWib(r.createdAt)}</td>
                  <td className={`${td} hidden xl:table-cell`}>{r.toolName === "submit_purchase_order" ? "Kirim pesanan ke supplier" : "Kirim pesan WhatsApp (simulasi)"}</td>
                  <td className={`${td} wrap-anywhere`}>
                    <Link href={`/asisten?run=${r.runId}`} className="text-accent underline underline-offset-2 hover:no-underline">
                      {goal.length > 60 ? goal.slice(0, 60) + "..." : goal}
                    </Link>
                    <p className="text-sm text-ink-muted lg:hidden">{formatWib(r.createdAt)}</p>
                    {r.decisionNote && <p className="text-sm text-ink-faint">Catatan: {r.decisionNote}</p>}
                  </td>
                  <td className={tdNum}>
                    {r.impactRupiah ? rupiah(r.impactRupiah) : "-"}
                    {r.status === "partial" && <span className="block text-sm text-ink-muted">terkirim {rupiah((r.result as { totalSent: number }).totalSent)}</span>}
                  </td>
                  <td className={td}>
                    <Badge tone={tone}>{label}</Badge>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Catatan kejadian" hint="Siapa melakukan apa, terbaru di atas." />
          <ul className="divide-y divide-line">
            {audit.map((a) => (
              <li key={a.id} className="px-4 py-2.5 text-[15px]">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{actionLabel(a.action, a.detail)}</span>
                  <span className="text-sm text-ink-faint">{formatWib(a.createdAt)}</span>
                </div>
                <p className="text-sm text-ink-muted wrap-anywhere">{describe(a.actor, a.detail)}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Pesan WhatsApp (simulasi)" hint="Tidak dikirim sungguhan." />
          {notes.length === 0 ? (
            <EmptyState>Belum ada pesan.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {notes.map((n) => (
                <li key={n.id} className="px-4 py-2.5 text-sm">
                  <p className="text-sm text-ink-faint">
                    ke {n.recipient}, {formatWib(n.createdAt)}
                  </p>
                  <p className="mt-1 whitespace-pre-line">{n.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
