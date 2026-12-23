"use client";
// The agent workspace: goal input, live plan, the order waiting for approval, and the agent trace.
// It drives the run by calling /advance repeatedly while the run status is "running".
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, LoaderCircle, Minus } from "lucide-react";
import type { RunState, ApprovalCard } from "@/lib/agent/state";
import { angka, rupiah, formatWib } from "@/lib/format";
import { NotaTable, Stamp, itemKey, notaProblem } from "@/components/nota";
import { Badge, Card, CardHeader, primaryButton, secondaryButton, type Tone } from "@/components/ui";
import { TracePanel, TOOL_LABEL } from "./trace";

const EXAMPLES = [
  "Siapkan belanja stok minggu ini, budget Rp 1.500.000.",
  "Budget saya cuma Rp 400.000, apa yang paling penting dibeli dulu?",
  "Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?",
];

type RecentRun = { id: number; goal: string; status: string; createdAt: string };
type UrgentItem = { id: number; name: string; qty: number; unit: string; days: number };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function AssistantClient({ initial, initialGoal, urgent, recentRuns }: { initial: RunState | null; initialGoal: string; urgent: UrgentItem[]; recentRuns: RecentRun[] }) {
  const router = useRouter();
  const [state, setState] = useState<RunState | null>(initial);
  const [goal, setGoal] = useState(initialGoal);
  const [busy, setBusy] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);
  const driving = useRef(false);

  const status = state?.run.status;

  // Advance loop: one request = one model turn. Stops when the run waits for approval or ends.
  const drive = useCallback(async (runId: number) => {
    if (driving.current) return;
    driving.current = true;
    let idle = 0;
    let lastLength = -1;
    try {
      while (true) {
        const res = await fetch(`/api/agent/runs/${runId}/advance`, { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setState(data);
        if (data.run.status !== "running") break;
        // No new step means another tab (or an interrupted request) holds the lock: wait instead of hammering the server.
        idle = data.trace.length === lastLength ? idle + 1 : 0;
        lastLength = data.trace.length;
        if (idle > 40) throw new Error("Agen tidak merespons. Coba lanjutkan lagi.");
        if (idle > 0) await wait(2500);
      }
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
    } finally {
      driving.current = false;
    }
  }, []);

  useEffect(() => {
    // Resume an unfinished run after a page refresh (scheduled, so it runs outside the effect body).
    if (initial?.run.status !== "running") return;
    const t = setTimeout(() => void drive(initial.run.id), 0);
    return () => clearTimeout(t);
  }, [initial, drive]);

  async function start(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setNetError(null);
    try {
      const res = await fetch("/api/agent/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal: text }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setGoal("");
      window.history.replaceState(null, "", `/asisten?run=${data.runId}`); // no re-render, the loop keeps running
      const st = await fetch(`/api/agent/runs/${data.runId}`).then((r) => r.json());
      setState(st);
      window.scrollTo({ top: 0 });
      await drive(data.runId);
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function decided() {
    if (!state) return;
    setNetError(null);
    const st = await fetch(`/api/agent/runs/${state.run.id}`).then((r) => r.json());
    setState(st);
    if (st.run.status === "running") await drive(state.run.id);
    router.refresh();
  }

  const goalForm = (
    <Card className="p-4">
      <label htmlFor="goal" className="font-bold">
        {state ? "Tugas berikutnya" : "Mau belanja apa, budgetnya berapa?"}
      </label>
      <textarea
        id="goal"
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        rows={3}
        maxLength={500}
        className="mt-2 w-full resize-none rounded border border-line-strong bg-surface px-3 py-2"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void start(goal);
        }}
      />
      <button onClick={() => void start(goal)} disabled={busy || goal.trim().length < 3} className={`${primaryButton} mt-2 w-full sm:w-auto`}>
        Kerjakan
      </button>
      <p className="mt-5 text-sm text-ink-muted">Atau pakai contoh ini:</p>
      <ul className="mt-1 divide-y divide-line border-y border-line">
        {EXAMPLES.map((ex) => (
          <li key={ex}>
            <button onClick={() => setGoal(ex)} className="min-h-11 w-full py-2 text-left text-[15px] text-accent hover:underline">
              {ex}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );

  if (!state) {
    return (
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <div className="flex flex-col gap-6 lg:col-span-3">
          {goalForm}
          {netError && <ErrorCard message={netError} />}
          <RecentRuns runs={recentRuns} />
        </div>
        <Card className="lg:col-span-2">
          <CardHeader title="Habis dalam 3 hari" hint="Ini yang akan didahulukan agen." />
          <ul className="divide-y divide-line">
            {urgent.map((u) => (
              <li key={u.id} className="flex items-baseline justify-between gap-3 px-4 py-2 text-[15px]">
                <span>{u.name}</span>
                <span className="shrink-0 text-ink-muted tabular-nums">
                  sisa {angka(u.qty)} {u.unit}, <b className="text-danger">{angka(u.days)} hari</b>
                </span>
              </li>
            ))}
            {urgent.length === 0 && <li className="px-4 py-4 text-[15px] text-ink-muted">Tidak ada. Stok aman.</li>}
          </ul>
        </Card>
      </div>
    );
  }

  const finished = status === "completed" || status === "failed";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-5">
      <div className="flex flex-col gap-6 lg:col-span-3">
        <Card>
          <div className="flex items-start justify-between gap-3 px-4 pt-3">
            <p className="text-lg leading-snug font-bold">{state.run.goal}</p>
            <RunStatusBadge status={state.run.status} />
          </div>
          <Plan plan={state.run.plan} running={status === "running"} />
        </Card>

        {status === "completed" && state.run.finalMessage && (
          <Card>
            <CardHeader title="Laporan agen" />
            <Report text={state.run.finalMessage} />
          </Card>
        )}

        {status === "failed" && <ErrorCard message={state.run.errorMessage ?? "Agen berhenti."} note="Pesanan yang belum Anda setujui tidak dikirim. Anda bisa memberi tugas baru." />}

        {state.approvals.map((a) => (a.status === "pending" ? <PendingApproval key={a.id} card={a} onDecided={decided} /> : <DecidedApproval key={a.id} card={a} />))}

        {netError && (
          <ErrorCard
            message={netError}
            action={
              status === "running" ? (
                <button
                  onClick={() => {
                    setNetError(null);
                    void drive(state.run.id);
                  }}
                  className={secondaryButton}
                >
                  Lanjutkan
                </button>
              ) : null
            }
          />
        )}

        {finished && goalForm}
        <RecentRuns runs={recentRuns.filter((r) => r.id !== state.run.id)} />
      </div>

      <div className="lg:sticky lg:top-6 lg:col-span-2">
        <TracePanel trace={state.trace} running={status === "running" && !netError} />
      </div>
    </div>
  );
}

// The model answers in plain text with "- " lists; show those as a real list.
function Report({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <div className="space-y-1.5 px-4 py-3 leading-relaxed">
      {lines.map((l, i) =>
        l.startsWith("- ") ? (
          <p key={i} className="relative pl-4 before:absolute before:left-0 before:content-['–']">
            {l.slice(2)}
          </p>
        ) : (
          <p key={i}>{l}</p>
        ),
      )}
    </div>
  );
}

function ErrorCard({ message, note, action }: { message: string; note?: string; action?: React.ReactNode }) {
  return (
    <section role="alert" className="rounded border border-danger bg-danger-soft p-4">
      <p className="font-bold text-danger">{message}</p>
      {note && <p className="mt-1 text-[15px]">{note}</p>}
      {action && <div className="mt-3">{action}</div>}
    </section>
  );
}

const RUN_STATUS: Record<string, [Tone, string]> = {
  running: ["accent", "Sedang dikerjakan"],
  awaiting_approval: ["warn", "Menunggu Anda"],
  completed: ["ok", "Selesai"],
  failed: ["danger", "Berhenti"],
};

function RunStatusBadge({ status }: { status: string }) {
  const [tone, label] = RUN_STATUS[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

function Plan({ plan, running }: { plan: RunState["run"]["plan"]; running: boolean }) {
  if (plan.length === 0) {
    return <p className="px-4 pt-1 pb-3 text-[15px] text-ink-muted">{running ? "Agen sedang menyusun rencana." : "Dijawab langsung, tanpa rencana kerja."}</p>;
  }
  return (
    <ol className="px-4 pt-2 pb-3" aria-label="Rencana agen">
      {plan.map((st) => (
        <li key={st.id} className="flex items-start gap-2.5 py-1">
          <span
            className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border ${
              st.status === "done" ? "border-accent bg-accent text-white" : st.status === "in_progress" ? "border-2 border-accent" : "border-line-strong"
            }`}
            role="img"
            aria-label={{ done: "selesai", in_progress: "sedang dikerjakan", skipped: "dilewati", pending: "belum" }[st.status]}
          >
            {st.status === "done" && <Check size={14} strokeWidth={3} aria-hidden />}
            {st.status === "skipped" && <Minus size={14} aria-hidden />}
          </span>
          <span className={st.status === "in_progress" ? "font-bold" : st.status === "skipped" ? "text-ink-faint line-through" : ""}>{st.title}</span>
        </li>
      ))}
    </ol>
  );
}

function PendingApproval({ card, onDecided }: { card: ApprovalCard; onDecided: () => Promise<void> }) {
  const items = card.items ?? [];
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [itemKey(i), i.qty])));
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);

  // The decision is the one thing the owner must not miss, also on a phone.
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const total = items.reduce((sum, i) => sum + (qty[itemKey(i)] ?? 0) * i.unitCost, 0);
  const edited = items.some((i) => qty[itemKey(i)] !== i.qty);
  const problem = items.length ? notaProblem(items, qty) : null;
  const overBudget = card.budget !== undefined && total > card.budget ? total - card.budget : 0;

  async function decide(decision: "approve" | "reject") {
    if (sending) return; // first guard against double clicks; the server is the real guard
    setSending(true);
    setError(null);
    try {
      const body =
        decision === "approve"
          ? { decision, items: items.length ? items.map((i) => ({ product_id: i.productId, supplier_id: i.supplierId, qty: qty[itemKey(i)] ?? 0 })) : undefined }
          : { decision, note: note || undefined };
      const res = await fetch(`/api/agent/actions/${card.id}/decide`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok && !data.alreadyDecided) throw new Error(data.error);
      await onDecided();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSending(false);
    }
  }

  return (
    <section ref={box} className="scroll-mt-28 border border-nota-line bg-nota" aria-label="Persetujuan diperlukan">
      <div className="px-3 pt-3 pb-3 sm:px-4">
        <h2 className="text-xl font-bold text-accent-strong">{items.length ? "Nota pesanan, menunggu persetujuan Anda" : `${TOOL_LABEL[card.toolName] ?? card.toolName}, menunggu persetujuan Anda`}</h2>
        <p className="mt-1.5 leading-relaxed">{card.reason}</p>
        {card.lostSales && !edited && card.lostSales.without > card.lostSales.with && (
          <p className="mt-2 text-[15px]">
            Perkiraan penjualan hilang minggu ini turun dari <b>{rupiah(card.lostSales.without)}</b> menjadi <b>{rupiah(card.lostSales.with)}</b>.
          </p>
        )}
      </div>

      {items.length > 0 && <NotaTable items={items} qty={qty} disabled={sending} onChange={(k, v) => setQty({ ...qty, [k]: v })} />}
      {card.message && <p className="border-y-2 border-accent bg-surface px-4 py-3 whitespace-pre-line">{card.message}</p>}

      <div className="px-3 py-3 sm:px-4">
        {card.budget !== undefined && (
          <p className={`text-[15px] ${overBudget ? "font-bold text-danger" : "text-ink-muted"}`}>
            {overBudget ? `Lebih ${rupiah(overBudget)} dari budget ${rupiah(card.budget)}. Boleh dilanjutkan kalau memang mau.` : `Budget ${rupiah(card.budget)}, sisa ${rupiah(card.budget - total)}.`}
          </p>
        )}
        {(problem || error) && (
          <p role="alert" className="mt-1 text-[15px] font-bold text-danger">
            {error ?? problem}
          </p>
        )}

        {rejecting ? (
          <div className="mt-3">
            <label htmlFor={`note-${card.id}`} className="text-[15px]">
              Alasan menolak, boleh dikosongkan
            </label>
            <input id={`note-${card.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="mt-1 h-11 w-full rounded border border-nota-line bg-surface px-3" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => void decide("reject")} disabled={sending} className="min-h-11 rounded bg-danger px-4 font-bold text-white disabled:opacity-60">
                {sending ? "Menolak..." : "Tolak pesanan"}
              </button>
              <button onClick={() => setRejecting(false)} disabled={sending} className={secondaryButton}>
                Kembali
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => void decide("approve")} disabled={sending || !!problem} className={`${primaryButton} flex-1 sm:flex-none`}>
              {sending && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
              {sending ? "Mengirim..." : edited ? "Setujui yang sudah diubah" : items.length ? "Setujui dan kirim" : "Setujui"}
            </button>
            <button onClick={() => setRejecting(true)} disabled={sending} className={secondaryButton}>
              Tolak
            </button>
          </div>
        )}
        <p className="mt-2 text-sm text-ink-muted">Belum ada yang dikirim. Jumlah boleh diubah dulu.</p>
      </div>
    </section>
  );
}

function DecidedApproval({ card }: { card: ApprovalCard }) {
  const items = card.items ?? [];
  const rejected = card.status === "rejected";
  const failed = card.status === "failed";
  return (
    <section className="border border-nota-line bg-nota" aria-label="Pesanan yang sudah diputuskan">
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
        <h2 className="text-lg font-bold text-accent-strong">{items.length ? "Nota pesanan" : TOOL_LABEL[card.toolName]}</h2>
        <Stamp text={rejected ? "Ditolak" : failed ? "Gagal kirim" : card.status === "approved" ? "Disetujui" : "Terkirim"} tone={rejected || failed ? "danger" : "ok"} />
      </div>
      {items.length > 0 && <NotaTable items={items} qty={Object.fromEntries(items.map((i) => [itemKey(i), i.qty]))} />}
      {card.message && <p className="border-t-2 border-accent bg-surface px-4 py-3 whitespace-pre-line">{card.message}</p>}
    </section>
  );
}

function RecentRuns({ runs }: { runs: RecentRun[] }) {
  if (runs.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Tugas sebelumnya" />
      <ul className="divide-y divide-line">
        {runs.map((r) => (
          <li key={r.id}>
            <Link href={`/asisten?run=${r.id}`} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[15px] hover:bg-sunken">
              <span className="min-w-0">
                <span className="block truncate">{r.goal}</span>
                <span className="text-sm text-ink-muted">{formatWib(r.createdAt)}</span>
              </span>
              <RunStatusBadge status={r.status} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

