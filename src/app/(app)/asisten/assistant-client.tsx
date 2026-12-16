"use client";
// The agent workspace: goal input, live plan, agent trace, and the approval card.
// It drives the run by calling /advance repeatedly while the run status is "running".
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleSlash,
  Hourglass,
  Loader,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import type { RunState, TraceEntry, ApprovalCard } from "@/lib/agent/state";
import { rupiah, formatWib } from "@/lib/format";
import { Badge, Card, CardHeader, type Tone } from "@/components/ui";

const EXAMPLES = [
  "Siapkan belanja stok minggu ini, budget Rp 1.500.000.",
  "Budget saya cuma Rp 400.000, apa yang paling penting dibeli dulu?",
  "Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?",
];

const TOOL_LABEL: Record<string, string> = {
  set_plan: "Menyusun rencana",
  update_plan: "Memperbarui rencana",
  get_inventory: "Cek stok",
  get_sales_summary: "Analisa penjualan",
  get_supplier_prices: "Cek harga supplier",
  draft_purchase_order: "Hitung draft pesanan",
  submit_purchase_order: "Kirim pesanan ke supplier",
  send_notification: "Kirim pesan WhatsApp (simulasi)",
};

const RISK_TONE: Record<string, Tone> = { META: "neutral", READ: "info", COMPUTE: "accent", WRITE: "warn" };
const RISK_LABEL: Record<string, string> = { META: "rencana", READ: "baca", COMPUTE: "hitung", WRITE: "perlu izin" };

type RecentRun = { id: number; goal: string; status: string; createdAt: string };

export function AssistantClient({ initial, recentRuns }: { initial: RunState | null; recentRuns: RecentRun[] }) {
  const router = useRouter();
  const [state, setState] = useState<RunState | null>(initial);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);
  const driving = useRef(false);

  const status = state?.run.status;

  // Advance loop: one request = one model turn. Stops when the run waits for approval or ends.
  const drive = useCallback(async (runId: number) => {
    if (driving.current) return;
    driving.current = true;
    try {
      for (let i = 0; i < 40; i++) {
        const res = await fetch(`/api/agent/runs/${runId}/advance`, { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setState(data);
        if (data.run.status !== "running") break;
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

  const pending = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const finished = status === "completed" || status === "failed";
  const canStart = !state || finished;

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="flex flex-col gap-6 lg:col-span-2">
        {canStart && (
          <Card className="p-4">
            <label htmlFor="goal" className="text-sm font-semibold">
              {state ? "Tugas baru" : "Apa yang perlu dikerjakan?"}
            </label>
            <textarea
              id="goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Contoh: Siapkan belanja stok minggu ini, budget Rp 1.500.000."
              className="mt-2 w-full resize-none rounded-md border border-line-strong bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void start(goal);
              }}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button key={ex} onClick={() => setGoal(ex)} className="rounded border border-line px-2 py-1 text-left text-xs text-ink-muted hover:border-line-strong hover:text-ink">
                  {ex}
                </button>
              ))}
            </div>
            <button
              onClick={() => void start(goal)}
              disabled={busy || goal.trim().length < 3}
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-50"
            >
              {busy ? <Loader size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
              Jalankan agen
            </button>
          </Card>
        )}

        {state && (
          <Card>
            <CardHeader title="Tujuan" action={<RunStatusBadge status={state.run.status} />} />
            <p className="px-4 py-3 text-sm">{state.run.goal}</p>
          </Card>
        )}

        {state && <PlanPanel plan={state.run.plan} status={state.run.status} />}

        {pending.map((a) => (
          <ApprovalPanel key={a.id} card={a} onDecided={decided} />
        ))}

        {state?.run.status === "completed" && state.run.finalMessage && (
          <Card className="border-accent/40">
            <CardHeader title="Hasil" />
            <p className="whitespace-pre-line px-4 py-3 text-sm leading-relaxed">{state.run.finalMessage}</p>
          </Card>
        )}

        {state?.run.status === "failed" && (
          <Card className="border-danger/40 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-danger">
              <CircleAlert size={16} aria-hidden /> Agen berhenti
            </p>
            <p className="mt-1 text-sm text-ink-muted">{state.run.errorMessage}</p>
            <p className="mt-2 text-xs text-ink-faint">Tidak ada aksi yang dijalankan tanpa persetujuan. Anda bisa memberi tugas baru.</p>
          </Card>
        )}

        {netError && (
          <Card className="border-danger/40 p-4">
            <p className="text-sm text-danger">{netError}</p>
            {state && status === "running" && (
              <button onClick={() => { setNetError(null); void drive(state.run.id); }} className="mt-2 rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium hover:bg-sunken">
                Coba lagi
              </button>
            )}
          </Card>
        )}

        <RecentRuns runs={recentRuns} activeId={state?.run.id} />
      </div>

      <div className="lg:col-span-3">
        <TracePanel trace={state?.trace ?? []} running={status === "running"} />
      </div>
    </div>
  );
}

function RunStatusBadge({ status }: { status: string }) {
  const map: Record<string, [Tone, string]> = {
    running: ["info", "Berjalan"],
    awaiting_approval: ["warn", "Menunggu persetujuan"],
    completed: ["accent", "Selesai"],
    failed: ["danger", "Berhenti"],
  };
  const [tone, label] = map[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

function PlanPanel({ plan, status }: { plan: RunState["run"]["plan"]; status: string }) {
  return (
    <Card>
      <CardHeader title="Rencana" hint="Disusun agen dari tujuan Anda." />
      {plan.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-3 text-sm text-ink-muted">
          {status === "running" ? <Loader size={14} className="animate-spin" aria-hidden /> : null}
          {status === "running" ? "Agen sedang menyusun rencana..." : "Tidak ada rencana."}
        </p>
      ) : (
        <ol className="space-y-1 px-4 py-3">
          {plan.map((st) => (
            <li key={st.id} className="flex items-start gap-2.5 text-sm">
              <span className="mt-0.5 shrink-0">
                {st.status === "done" ? (
                  <CircleCheck size={16} className="text-accent" aria-label="selesai" />
                ) : st.status === "in_progress" ? (
                  <CircleDot size={16} className="text-info" aria-label="sedang dikerjakan" />
                ) : st.status === "skipped" ? (
                  <CircleSlash size={16} className="text-ink-faint" aria-label="dilewati" />
                ) : (
                  <Circle size={16} className="text-line-strong" aria-label="belum" />
                )}
              </span>
              <span className={st.status === "done" ? "text-ink-muted" : st.status === "skipped" ? "text-ink-faint line-through" : ""}>{st.title}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function ApprovalPanel({ card, onDecided }: { card: ApprovalCard; onDecided: () => Promise<void> }) {
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries((card.items ?? []).map((i) => [`${i.productId}:${i.supplierId}`, i.qty])));
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const items = card.items ?? [];
  const total = items.reduce((sum, i) => sum + (qty[`${i.productId}:${i.supplierId}`] ?? 0) * i.unitCost, 0);
  const edited = items.some((i) => qty[`${i.productId}:${i.supplierId}`] !== i.qty);
  const bySupplier = [...new Set(items.map((i) => i.supplierName))];

  async function decide(decision: "approve" | "reject") {
    if (sending) return; // first guard against double clicks; the server is the real guard
    setSending(true);
    setError(null);
    try {
      const body =
        decision === "approve"
          ? {
              decision,
              items: items.length ? items.map((i) => ({ product_id: i.productId, supplier_id: i.supplierId, qty: qty[`${i.productId}:${i.supplierId}`] ?? 0 })) : undefined,
            }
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
    <section className="rounded-lg border-2 border-warn/60 bg-surface" aria-label="Persetujuan diperlukan">
      <div className="flex items-start gap-3 border-b border-line bg-warn-soft px-4 py-3">
        <ShieldAlert size={20} className="mt-0.5 shrink-0 text-warn" aria-hidden />
        <div>
          <h2 className="text-sm font-semibold text-ink">Perlu persetujuan Anda</h2>
          <p className="text-xs text-ink-muted">
            {TOOL_LABEL[card.toolName] ?? card.toolName}. Belum ada yang dikirim sampai Anda menyetujui.
          </p>
        </div>
      </div>

      <div className="px-4 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Alasan agen</p>
        <p className="mt-1 text-sm leading-relaxed">{card.reason}</p>
      </div>

      {items.length > 0 && (
        <div className="border-t border-line">
          {bySupplier.map((supName) => (
            <div key={supName}>
              <p className="bg-sunken/60 px-4 py-1.5 text-xs font-medium text-ink-muted">{supName}</p>
              <ul className="divide-y divide-line">
                {items
                  .filter((i) => i.supplierName === supName)
                  .map((i) => {
                    const k = `${i.productId}:${i.supplierId}`;
                    return (
                      <li key={k} className="flex items-center gap-3 px-4 py-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{i.productName}</p>
                          <p className="text-xs text-ink-faint">
                            {rupiah(i.unitCost)} / {i.unit} · kelipatan {i.packSize}
                          </p>
                        </div>
                        <input
                          type="number"
                          aria-label={`Jumlah ${i.productName}`}
                          min={0}
                          step={i.packSize}
                          value={qty[k] ?? 0}
                          disabled={sending}
                          onChange={(e) => setQty({ ...qty, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                          className={`w-20 rounded-md border px-2 py-1 text-right text-sm tabular-nums ${qty[k] !== i.qty ? "border-warn bg-warn-soft" : "border-line-strong"}`}
                        />
                        <p className="w-24 text-right text-sm tabular-nums">{rupiah((qty[k] ?? 0) * i.unitCost)}</p>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {card.message && (
        <div className="border-t border-line px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Isi pesan</p>
          <p className="mt-1 whitespace-pre-line rounded-md bg-sunken px-3 py-2 text-sm">{card.message}</p>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-line px-4 py-3">
        <p className="text-sm text-ink-muted">{edited ? "Total setelah diubah" : "Total"}</p>
        <p className="text-lg font-semibold tabular-nums">{rupiah(items.length ? total : card.impactRupiah)}</p>
      </div>

      {rejecting && (
        <div className="border-t border-line px-4 py-3">
          <label htmlFor={`note-${card.id}`} className="text-xs font-medium text-ink-muted">
            Alasan menolak (opsional)
          </label>
          <input
            id={`note-${card.id}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            className="mt-1 w-full rounded-md border border-line-strong px-3 py-1.5 text-sm"
            placeholder="Misalnya: minggu ini mau hemat dulu"
          />
        </div>
      )}

      {error && <p className="px-4 pb-2 text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
        {!rejecting ? (
          <>
            <button
              onClick={() => void decide("approve")}
              disabled={sending || (items.length > 0 && total === 0)}
              className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-50"
            >
              {sending ? <Loader size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />}
              {edited ? "Setujui versi yang diubah" : "Setujui"}
            </button>
            <button onClick={() => setRejecting(true)} disabled={sending} className="inline-flex items-center gap-2 rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-sunken">
              <X size={16} aria-hidden /> Tolak
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => void decide("reject")}
              disabled={sending}
              className="inline-flex items-center gap-2 rounded-md bg-danger px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {sending ? <Loader size={16} className="animate-spin" aria-hidden /> : <X size={16} aria-hidden />}
              Tolak aksi ini
            </button>
            <button onClick={() => setRejecting(false)} disabled={sending} className="rounded-md px-3 py-2 text-sm text-ink-muted hover:text-ink">
              Batal
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function TracePanel({ trace, running }: { trace: TraceEntry[]; running: boolean }) {
  return (
    <Card>
      <CardHeader title="Agent Trace" hint="Setiap langkah agen: pemanggilan tool, input, output, durasi, dan keputusan Anda." />
      {trace.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-ink-muted">Jejak kerja agen akan muncul di sini.</p>
      ) : (
        <ol className="divide-y divide-line">
          {trace.map((t) => (
            <TraceRow key={`${t.type}-${t.seq}`} entry={t} />
          ))}
          {running && (
            <li className="flex items-center gap-2 px-4 py-3 text-sm text-ink-muted">
              <Loader size={14} className="animate-spin" aria-hidden /> Agen sedang bekerja...
            </li>
          )}
        </ol>
      )}
    </Card>
  );
}

function TraceRow({ entry }: { entry: TraceEntry }) {
  const time = new Date(entry.at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (entry.type === "goal") {
    return (
      <li className="px-4 py-2.5 text-sm">
        <span className="text-xs text-ink-faint">{time}</span> <span className="font-medium">Tujuan dari pemilik:</span> {entry.text}
      </li>
    );
  }
  if (entry.type === "thought") {
    return (
      <li className="px-4 py-2.5 text-sm text-ink-muted">
        <span className="text-xs text-ink-faint">{time}</span> Model memutuskan langkah berikutnya
        {entry.callCount ? ` (${entry.callCount} tool)` : ""}
        {entry.durationMs ? <span className="text-xs text-ink-faint"> · {(entry.durationMs / 1000).toFixed(1)} dtk</span> : null}
        {entry.text && entry.callCount > 0 && <p className="mt-1 text-xs text-ink">{entry.text}</p>}
      </li>
    );
  }
  if (entry.type === "decision") {
    return (
      <li className={`px-4 py-2.5 text-sm ${entry.decision === "approve" ? "bg-accent-soft/50" : "bg-danger-soft/50"}`}>
        <span className="text-xs text-ink-faint">{time}</span>{" "}
        <span className="font-medium">
          Pemilik {entry.decision === "approve" ? (entry.edited ? "mengubah lalu menyetujui" : "menyetujui") : "menolak"}
        </span>{" "}
        {TOOL_LABEL[entry.tool] ?? entry.tool}
        {entry.note ? ` — "${entry.note}"` : ""}
      </li>
    );
  }
  if (entry.type === "error") {
    return (
      <li className="px-4 py-2.5 text-sm text-danger">
        <span className="text-xs text-ink-faint">{time}</span> Error: {entry.message}
      </li>
    );
  }

  const icon =
    entry.state === "running" ? (
      <Loader size={14} className="animate-spin text-info" aria-hidden />
    ) : entry.state === "awaiting_approval" ? (
      <Hourglass size={14} className="text-warn" aria-hidden />
    ) : entry.state === "error" ? (
      <CircleAlert size={14} className="text-danger" aria-hidden />
    ) : entry.state === "rejected" ? (
      <X size={14} className="text-danger" aria-hidden />
    ) : (
      <CircleCheck size={14} className="text-accent" aria-hidden />
    );

  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm hover:bg-sunken/50">
          <ChevronRight size={14} className="shrink-0 text-ink-faint transition-transform group-open:rotate-90" aria-hidden />
          {icon}
          <span className="font-medium">{TOOL_LABEL[entry.name] ?? entry.name}</span>
          <code className="hidden font-mono text-xs text-ink-faint sm:inline">{entry.name}</code>
          <Badge tone={RISK_TONE[entry.risk] ?? "neutral"}>{RISK_LABEL[entry.risk] ?? entry.risk}</Badge>
          <span className="ml-auto shrink-0 text-xs text-ink-faint">
            {entry.state === "awaiting_approval" ? "menunggu izin" : entry.durationMs !== null ? `${entry.durationMs} ms` : time}
          </span>
        </summary>
        <div className="grid gap-2 px-4 pb-3 sm:grid-cols-2">
          <JsonBlock label="Input" value={entry.args} />
          <JsonBlock label="Output" value={entry.output ?? (entry.state === "awaiting_approval" ? "Ditahan sampai pemilik memutuskan." : "-")} />
        </div>
      </details>
    </li>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium text-ink-muted">{label}</p>
      <pre className="max-h-64 overflow-auto rounded-md bg-sunken p-2 font-mono text-[11px] leading-relaxed text-ink">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function RecentRuns({ runs, activeId }: { runs: RecentRun[]; activeId?: number }) {
  if (runs.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Tugas sebelumnya" />
      <ul className="divide-y divide-line">
        {runs.map((r) => (
          <li key={r.id}>
            <Link href={`/asisten?run=${r.id}`} className={`block px-4 py-2 text-sm hover:bg-sunken/50 ${r.id === activeId ? "bg-sunken/60" : ""}`}>
              <p className="truncate">{r.goal}</p>
              <p className="text-xs text-ink-faint">
                {formatWib(r.createdAt)} · <RunStatusText status={r.status} />
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RunStatusText({ status }: { status: string }) {
  return <>{{ running: "berjalan", awaiting_approval: "menunggu persetujuan", completed: "selesai", failed: "berhenti" }[status] ?? status}</>;
}
