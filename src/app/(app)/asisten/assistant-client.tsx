"use client";
// The agent workspace: goal input, live plan, the order waiting for approval, and the agent trace.
// It drives the run by calling /advance repeatedly while the run status is "running".
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, LoaderCircle, Minus } from "lucide-react";
import type { RunState, ApprovalCard } from "@/lib/agent/state";
import { ownerBudget } from "@/lib/budget";
import { angka, rupiah, formatWib } from "@/lib/format";
import { NotaTable, Stamp, itemKey, notaProblem } from "@/components/nota";
import { Badge, Card, CardHeader, primaryButton, secondaryButton, type Tone } from "@/components/ui";
import { TracePanel, TOOL_LABEL } from "./trace";

const EXAMPLES = [
  "Siapkan belanja stok minggu ini, budget Rp 1.500.000.",
  "Uang saya cuma Rp 1.000.000. Rokok jangan dibeli dulu.",
  "Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?",
];

type RecentRun = { id: number; goal: string; status: string; createdAt: string; failedOrders: boolean };
type UrgentItem = { id: number; name: string; qty: number; unit: string; days: number };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Offline extends Error {}

// One place that talks to the API, so every failure becomes a sentence the owner understands.
async function api<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Offline("Koneksi terputus. Cek internet Anda, lalu coba lagi.");
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data as T;
  if (data?.alreadyDecided) return data as T;
  if (res.status === 404) throw new Error("Tugas ini sudah tidak ada. Mungkin data demo baru direset dari tab lain.");
  throw new Error(data?.error ?? "Server sedang bermasalah. Coba lagi sebentar lagi.");
}

export function AssistantClient({ initial, initialGoal, urgent, recentRuns }: { initial: RunState | null; initialGoal: string; urgent: UrgentItem[]; recentRuns: RecentRun[] }) {
  const router = useRouter();
  const [state, setState] = useState<RunState | null>(initial);
  // The agent asked for the budget: put the request back in the box, so the owner only adds the number.
  const unanswered = !!state && state.run.status === "completed" && (state.needsBudget || (state.approvals.length === 0 && /budget[^.]*\?/i.test(state.run.finalMessage ?? "") && ownerBudget(state.run.goal) === null));
  const [typed, setGoal] = useState<string | null>(initialGoal || null);
  const goal = typed ?? (unanswered ? state.run.goal : "");
  const [busy, setBusy] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);
  const following = useRef(false);
  const decidedHere = useRef(false);

  const status = state?.run.status;
  const runId = initial?.run.id;

  // Follows the run until it needs the owner or ends. One /advance request = one model turn.
  const follow = useCallback(async () => {
    if (!runId || following.current) return;
    following.current = true;
    setNetError(null);
    let idle = 0;
    let lastLength = -1;
    try {
      let data = await api<RunState>(`/api/agent/runs/${runId}`);
      while (true) {
        setState(data);
        const sending = data.run.status === "awaiting_approval" && !data.approvals.some((a) => a.status === "pending"); // approved in another tab or before a refresh
        if (data.run.status !== "running" && !sending) break;
        // No new step means someone else is working on this run: wait instead of hammering the server.
        idle = data.trace.length === lastLength ? idle + 1 : 0;
        lastLength = data.trace.length;
        if (idle > 60) throw new Error("Agen tidak merespons. Coba lanjutkan lagi.");
        if (idle > 0) await wait(1500);
        data = await api<RunState>(`/api/agent/runs/${runId}/advance`, {});
      }
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
    } finally {
      following.current = false;
    }
  }, [runId]);

  useEffect(() => {
    // Always starts from the server's state: after Back or a refresh the page may hold an old copy.
    const t = setTimeout(() => void follow(), 0);
    return () => clearTimeout(t);
  }, [follow]);

  async function start(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setNetError(null);
    try {
      const { runId: id } = await api<{ runId: number }>("/api/agent/runs", { goal: text });
      router.push(`/asisten?run=${id}`); // the page for this run takes over and follows it
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function decided(message?: string) {
    decidedHere.current = true;
    await follow();
    if (message) setNetError(message);
    router.refresh();
  }

  // After a decision the result must be on screen, also on a phone where the order form is long.
  const ended = status === "completed" || status === "failed";
  useEffect(() => {
    if (!ended || !decidedHere.current) return;
    const report = document.getElementById("laporan");
    report?.scrollIntoView({ block: "start" });
    report?.focus({ preventScroll: true });
  }, [ended]);

  // Refused with a note: the improved order replaces the old one at the top, so bring it into view.
  const pendingId = state?.approvals.find((a) => a.status === "pending")?.id;
  useEffect(() => {
    if (pendingId && decidedHere.current) document.getElementById(`nota-${pendingId}`)?.scrollIntoView({ block: "start" });
  }, [pendingId]);

  const goalForm = (
    <Card className="p-4">
      <label htmlFor="goal" className="font-bold">
        {unanswered ? "Lengkapi permintaan Anda dengan satu angka budget" : state ? "Tugas berikutnya" : "Mau belanja apa, budgetnya berapa?"}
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
        {busy ? "Memulai..." : "Kerjakan"}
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
      <p className="sr-only" role="status">
        {RUN_STATUS[status ?? ""]?.[1]}
      </p>
      <div className="flex flex-col gap-6 lg:col-span-3">
        <Card>
          <div className="flex items-start justify-between gap-3 px-4 pt-3">
            <p className="min-w-0 text-lg leading-snug font-bold wrap-anywhere">{state.run.goal}</p>
            <RunStatusBadge status={status === "awaiting_approval" && !pendingId ? "sending" : state.run.status} failedOrders={state.orders.some((o) => o.status !== "sent")} />
          </div>
          <Plan plan={state.run.plan} running={status === "running"} failed={status === "failed"} />
        </Card>

        {status === "completed" && (
          <Card>
            <div id="laporan" tabIndex={-1} className="scroll-mt-36 focus:outline-none md:scroll-mt-6">
              <CardHeader title="Laporan agen" />
            </div>
            <OrderFacts state={state} />
            {state.run.finalMessage && <Report text={state.run.finalMessage} />}
          </Card>
        )}

        {status === "failed" && <ErrorCard message={state.run.errorMessage ?? "Agen berhenti."} note={state.orders.length ? undefined : "Tidak ada pesanan yang dikirim. Anda bisa memberi tugas baru."} />}

        {[...state.approvals].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.id - a.id).map((a) => (a.status === "pending" ? <PendingApproval key={a.id} card={a} runId={state.run.id} lastTry={state.approvals.some((x) => x.status === "rejected")} onDecided={decided} /> : <DecidedApproval key={a.id} card={a} />))}

        {netError && (
          <ErrorCard
            message={netError}
            action={
              status === "running" || status === "awaiting_approval" ? (
                <button onClick={() => void follow()} className={secondaryButton}>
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

// Written by code from the order records, never by the model.
const ORDER_STATUS = { sent: ["ok", "Terkirim"], failed: ["danger", "Gagal"], unknown: ["warn", "Belum pasti"], sending: ["warn", "Diproses"] } as const;

function OrderFacts({ state }: { state: RunState }) {
  const { orders, approvals } = state;
  if (orders.length === 0) {
    const refused = approvals.some((a) => a.status === "rejected");
    const messaged = approvals.some((a) => a.toolName === "send_notification" && a.status === "executed");
    return (
      <p className="border-b border-line px-4 py-3 last:border-b-0">
        <b>Tidak ada pesanan yang dikirim.</b> {refused && (state.run.errorMessage ? `Anda menolak notanya, tetapi nota perbaikan belum sempat disusun: ${state.run.errorMessage}` : approvals.length > 1 ? "Nota perbaikannya juga Anda tolak. Satu tugas hanya punya satu nota perbaikan, jadi beri tugas baru kalau masih mau diubah." : "Anda menolaknya, jadi tidak ada uang yang keluar. Kalau mau, beri tugas baru dengan permintaan yang berbeda.")}
        {state.needsBudget && "Budgetnya belum jelas. Tulis lagi permintaannya dengan satu angka, misalnya: belanja stok, budget Rp 1.000.000. "}
        {!refused && !messaged && !state.needsBudget && !state.run.finalMessage && "Penjelasan agen tidak ditampilkan karena tidak cocok dengan catatan toko. Coba tulis ulang permintaannya. "}
        {messaged && "Pesan WhatsApp (simulasi) sudah tercatat di Riwayat."}
      </p>
    );
  }
  return (
    <>
    <ul className="divide-y divide-line border-b border-line last:border-b-0">
      {orders.map((o) => (
        <li key={o.poNumber} className="flex items-baseline justify-between gap-3 px-4 py-2">
          <span>
            <b>{o.supplier}</b> <span className="whitespace-nowrap text-sm text-ink-muted">{o.poNumber}</span>
            {o.error && <span className="block text-sm text-danger">{o.error}</span>}
          </span>
          <span className="shrink-0 text-right tabular-nums">
            {rupiah(o.total)} <Badge tone={ORDER_STATUS[o.status][0]}>{ORDER_STATUS[o.status][1]}</Badge>
          </span>
        </li>
      ))}
    </ul>
      {orders.some((o) => o.status !== "sent") && (
        <p className="px-4 py-3 text-[15px]">Pengeluaran hanya dicatat untuk pesanan yang terkirim. Untuk mencoba lagi yang gagal, beri tugas baru.</p>
      )}
    </>
  );
}

// The model answers in plain text with "- " lists; show those as a real list.
function Report({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <div className="space-y-1.5 px-4 py-3 leading-relaxed wrap-anywhere">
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
  sending: ["accent", "Sedang dikirim"],
  completed: ["ok", "Selesai"],
  failed: ["danger", "Berhenti"],
};

function RunStatusBadge({ status, failedOrders }: { status: string; failedOrders?: boolean }) {
  if (status === "completed" && failedOrders) return <Badge tone="danger">Ada pesanan gagal</Badge>;
  const [tone, label] = RUN_STATUS[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

function Plan({ plan, running, failed }: { plan: RunState["run"]["plan"]; running: boolean; failed: boolean }) {
  if (plan.length === 0) {
    return <p className="px-4 pt-1 pb-3 text-[15px] text-ink-muted">{running ? "Agen sedang menyusun rencana." : failed ? "Berhenti sebelum rencana selesai disusun." : "Dijawab langsung, tanpa rencana kerja."}</p>;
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

function PendingApproval({ card, runId, lastTry, onDecided }: { card: ApprovalCard; runId: number; lastTry: boolean; onDecided: (message?: string) => Promise<void> }) {
  const items = card.items ?? [];
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [itemKey(i), i.qty])));
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false); // the answer to a decision got lost: it may have been carried out
  const box = useRef<HTMLElement>(null);

  // The decision is the one thing the owner must not miss, also on a phone or with a screen reader.
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
    box.current?.focus({ preventScroll: true });
  }, []);
  // "Kembali" takes the reject form away: put the focus back on the order instead of nowhere.
  const wasRejecting = useRef(false);
  useEffect(() => {
    if (wasRejecting.current && !rejecting) box.current?.focus({ preventScroll: true });
    wasRejecting.current = rejecting;
  }, [rejecting]);

  const total = items.reduce((sum, i) => sum + Math.max(0, qty[itemKey(i)] ?? 0) * i.unitCost, 0);
  const edited = items.some((i) => qty[itemKey(i)] !== i.qty);
  const problem = items.length ? notaProblem(items, qty) : null;
  const left = (card.budget ?? 0) - (card.alreadySpent ?? 0);
  const overBudget = card.budget !== undefined && total > left ? total - left : 0;

  async function decide(decision: "approve" | "reject") {
    if (sending) return; // first guard against double clicks; the server is the real guard
    setSending(true);
    setError(null);
    try {
      const body =
        decision === "approve"
          ? { decision, shown_total: items.length ? total : undefined, items: items.length ? items.map((i) => ({ product_id: i.productId, supplier_id: i.supplierId, qty: qty[itemKey(i)] ?? 0 })) : undefined }
          : { decision, note: note.trim() || undefined };
      const r = await api<{ alreadyDecided?: boolean; error?: string }>(`/api/agent/actions/${card.id}/decide`, body);
      await onDecided(r.alreadyDecided ? r.error : undefined);
    } catch (e) {
      setUnsure(e instanceof Offline);
      setError(e instanceof Error ? e.message : String(e));
      setSending(false);
    }
  }

  // Asks the server what happened to the lost decision before the owner may decide again.
  async function checkAgain() {
    try {
      const now = await api<RunState>(`/api/agent/runs/${runId}`);
      if (now.approvals.find((a) => a.id === card.id)?.status !== "pending") return void (await onDecided());
      setUnsure(false);
      setError("Pilihan Anda tadi belum sampai. Belum ada yang dikirim, silakan ulangi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section id={`nota-${card.id}`} ref={box} tabIndex={-1} className="scroll-mt-36 md:scroll-mt-6 border border-nota-line bg-nota focus:outline-none" aria-label="Persetujuan diperlukan">
      <div className="px-3 pt-3 pb-3 sm:px-4">
        <h2 className="text-xl font-bold text-accent-strong">{items.length ? "Nota pesanan, menunggu persetujuan Anda" : `${TOOL_LABEL[card.toolName] ?? card.toolName}, menunggu persetujuan Anda`}</h2>
        <p className="mt-1.5 leading-relaxed wrap-anywhere">{card.reason}</p>
        {card.lostSales && !edited && card.lostSales.without > card.lostSales.with && (
          <p className="mt-2 text-[15px]">
            Kalau tidak belanja, penjualan yang hilang minggu ini kira-kira <b>{rupiah(card.lostSales.without)}</b>. Dengan nota ini <b>{rupiah(card.lostSales.with)}</b>.
          </p>
        )}
      </div>

      {card.deferred && card.deferred.length > 0 && !edited && (
        <p className="px-3 pb-3 text-[15px] sm:px-4">
          Belum kebagian budget: {card.deferred.slice(0, 3).join(", ")}
          {card.deferred.length > 3 && ` dan ${card.deferred.length - 3} barang lain`}.
        </p>
      )}
      {items.length > 0 && <NotaTable items={items} qty={qty} disabled={sending} onChange={(k, v) => {
        setError(null);
        setQty({ ...qty, [k]: v });
      }} />}
      {card.message && <p className="border-y-2 border-accent bg-surface px-4 py-3 whitespace-pre-line">{card.message}</p>}

      <div className="px-3 py-3 sm:px-4">
        {card.budget !== undefined && (
          <p className={`text-[15px] ${overBudget ? "font-bold text-danger" : "text-ink-muted"}`}>
            {overBudget ? `Lebih ${rupiah(overBudget)} dari budget ${rupiah(card.budget)}. Boleh dilanjutkan kalau memang mau.` : `Budget ${rupiah(card.budget)}, ${card.alreadySpent ? `sudah dipesan ${rupiah(card.alreadySpent)}, ` : ""}sisa ${rupiah(left - total)}.`}
          </p>
        )}
        {(problem || error) && (
          <p role="alert" className="mt-1 text-[15px] font-bold text-danger">
            {error ?? problem}
          </p>
        )}

        {unsure ? (
          <button onClick={() => void checkAgain()} className={`${primaryButton} mt-3`}>
            Cek hasilnya
          </button>
        ) : rejecting ? (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void decide("reject");
            }}
          >
            <label htmlFor={`note-${card.id}`} className="text-[15px]">
              {lastTry ? "Alasan menolak, boleh dikosongkan. Tugas ini akan ditutup." : "Apa yang perlu diubah? Agen menyusun satu nota baru. Kosongkan kalau batal saja."}
            </label>
            <input id={`note-${card.id}`} autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="mt-1 h-11 w-full rounded border border-nota-line bg-surface px-3" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={sending} className="min-h-11 rounded bg-danger px-4 font-bold text-white disabled:opacity-60">
                {sending ? "Menolak..." : note.trim() && !lastTry ? "Tolak dan minta perbaikan" : "Tolak pesanan"}
              </button>
              <button type="button" onClick={() => setRejecting(false)} disabled={sending} className={secondaryButton}>
                Kembali
              </button>
            </div>
          </form>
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
        <p className="mt-2 text-sm text-ink-muted">{unsure ? "Pilihan Anda mungkin sudah sampai. Cek dulu sebelum memutuskan lagi." : "Belum ada yang dikirim. Jumlah boleh diubah dulu."}</p>
      </div>
    </section>
  );
}

function DecidedApproval({ card }: { card: ApprovalCard }) {
  const items = card.items ?? [];
  const rejected = card.status === "rejected";
  const failed = card.status === "failed";
  const partial = card.status === "partial";
  return (
    <section className="border border-nota-line bg-nota" aria-label="Pesanan yang sudah diputuskan">
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
        <h2 className="text-lg font-bold text-accent-strong">{items.length ? "Nota pesanan" : TOOL_LABEL[card.toolName]}</h2>
        <Stamp text={rejected ? "Ditolak" : failed ? "Gagal kirim" : partial ? "Terkirim sebagian" : card.status === "approved" ? "Disetujui" : "Terkirim"} tone={rejected || failed || partial ? "danger" : "ok"} />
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
              <RunStatusBadge status={r.status} failedOrders={r.failedOrders} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

