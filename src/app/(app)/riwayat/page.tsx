import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { getSession } from "@/lib/auth";
import { rupiah, formatWib } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, th, td, tdNum, type Tone } from "@/components/ui";

const ACTION_LABEL: Record<string, string> = {
  demo_reset: "Data demo direset",
  agent_run_started: "Tugas diberikan ke agen",
  approval_requested: "Agen meminta persetujuan",
  action_approved: "Pemilik menyetujui",
  action_approved_with_edits: "Pemilik mengubah lalu menyetujui",
  action_rejected: "Pemilik menolak",
  purchase_orders_submitted: "Pesanan dikirim ke supplier",
  supplier_failure_toggled: "Simulasi gangguan supplier diubah",
};

const REQ_STATUS: Record<string, [Tone, string]> = {
  pending: ["warn", "Menunggu"],
  approved: ["info", "Disetujui"],
  executed: ["accent", "Dijalankan"],
  failed: ["danger", "Gagal sebagian/semua"],
  rejected: ["neutral", "Ditolak"],
};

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
      <PageHeader title="Riwayat aksi" description="Semua aksi penting yang diajukan agen dan keputusan Anda. Tercatat permanen di audit log." />

      <Card>
        <CardHeader title="Permintaan persetujuan" />
        {requests.length === 0 ? (
          <EmptyState>Belum ada aksi yang diajukan agen.</EmptyState>
        ) : (
          <Table
            head={
              <tr>
                <th className={th}>Waktu</th>
                <th className={th}>Aksi</th>
                <th className={th}>Dari tugas</th>
                <th className={`${th} text-right`}>Dampak</th>
                <th className={th}>Status</th>
              </tr>
            }
          >
            {requests.map(({ r, goal }) => {
              const [tone, label] = REQ_STATUS[r.status] ?? ["neutral", r.status];
              return (
                <tr key={r.id}>
                  <td className={`${td} whitespace-nowrap text-ink-muted`}>{formatWib(r.createdAt)}</td>
                  <td className={td}>{r.toolName === "submit_purchase_order" ? "Kirim pesanan ke supplier" : "Kirim pesan WhatsApp (simulasi)"}</td>
                  <td className={td}>
                    <Link href={`/asisten?run=${r.runId}`} className="text-accent-strong underline-offset-2 hover:underline">
                      {goal.length > 60 ? goal.slice(0, 60) + "..." : goal}
                    </Link>
                    {r.decisionNote && <p className="text-xs text-ink-faint">Catatan: {r.decisionNote}</p>}
                  </td>
                  <td className={tdNum}>{r.impactRupiah ? rupiah(r.impactRupiah) : "-"}</td>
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
          <CardHeader title="Audit log" hint="50 kejadian terakhir." />
          <ul className="divide-y divide-line">
            {audit.map((a) => (
              <li key={a.id} className="px-4 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="text-xs text-ink-faint">{formatWib(a.createdAt)}</span>
                </div>
                <p className="font-mono text-[11px] text-ink-faint">{a.actor}</p>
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
                  <p className="text-xs text-ink-faint">
                    ke {n.recipient} · {formatWib(n.createdAt)}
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
