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
import { GaugeLegend, type StockNow } from "@/components/day-gauge";
import { NotaTable, Stamp, Total, itemKey, notaProblem } from "@/components/nota";
import { ProductArt } from "@/components/product-art";
import { Badge, Card, CardHeader, primaryButton, secondaryButton, type Tone } from "@/components/ui";
import { stockFrom } from "./findings";
import { TracePanel, TOOL_LABEL } from "./trace";

const EXAMPLES = [
  "Siapkan belanja stok minggu ini, budget Rp 1.500.000.",
  "Uang saya cuma Rp 1.000.000. Rokok jangan dibeli dulu.",
  "Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?",
];

type RecentRun = { id: number; goal: string; status: string; createdAt: string; failedOrders: boolean };
type UrgentItem = { id: number; name: string; qty: number; unit: string; days: number };

// "Rp" stays on the same line as its number (display only).
const rp = (text: string) => text.replace(/(Rp\.?) (?=\d)/g, "$1\u00a0");

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const API_TIMEOUT_MS = 65_000;

class Offline extends Error {}

// One place that talks to the API, so every failure becomes a sentence the owner understands.
async function api<T>(url: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  let res: Response;
  let data;
  try {
    res = await fetch(
      url,
      body === undefined
        ? { signal: controller.signal }
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: controller.signal },
    );
    // Read inside the time limit: an answer that stops halfway is a lost connection, other unreadable text is a server error.
    data = await res.json().catch((e) => {
      if (e instanceof SyntaxError) return null;
      throw e;
    });
  } catch {
    throw new Offline(
      controller.signal.aborted
        ? "Koneksi terlalu lama tidak merespons. Cek internet Anda, lalu coba lagi."
        : "Koneksi terputus. Cek internet Anda, lalu coba lagi.",
    );
  } finally {
    clearTimeout(timer);
  }
  if (res.ok && data) return data as T;
  if (data?.alreadyDecided) return data as T;
  if (res.status === 404) throw new Error("Tugas ini sudah tidak ada. Mungkin data demo baru direset dari tab lain.");
  throw new Error(data?.error ?? "Server sedang bermasalah. Coba lagi sebentar lagi.");
}

export function AssistantClient({ initial, initialGoal, urgent, recentRuns }: { initial: RunState | null; initialGoal: string; urgent: UrgentItem[]; recentRuns: RecentRun[] }) {
  useRoomForKeyboard();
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
    <Card className="p-4 sm:p-5">
      <label htmlFor="goal" className="block font-display text-2xl leading-tight">
        {unanswered ? "Lengkapi permintaan Anda dengan satu angka budget" : state ? "Tugas berikutnya" : "Mau belanja apa, budgetnya berapa?"}
      </label>
      <textarea
        id="goal"
        data-typing="goal"
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        rows={3}
        maxLength={500}
        className="mt-3 w-full resize-none rounded-lg border-2 border-line-strong bg-surface px-3 py-2 text-lg leading-snug"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void start(goal);
        }}
      />
      <button onClick={() => void start(goal)} disabled={busy || goal.trim().length < 3} className={`${primaryButton} mt-2 w-full sm:w-auto sm:px-10`}>
        {busy ? "Memulai..." : "Kerjakan"}
      </button>
      <p className="mt-5 text-[15px] text-ink-muted">Atau pakai contoh ini:</p>
      <ul className="mt-1 divide-y divide-line border-y border-line">
        {EXAMPLES.map((ex) => (
          <li key={ex}>
            <button onClick={() => setGoal(ex)} className="min-h-12 w-full py-2 text-left font-medium text-accent hover:underline">
              {rp(ex)}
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
              <li key={u.id} className="flex items-center gap-3 px-4 py-2">
                <ProductArt name={u.name} unit={u.unit} className="w-8 shrink-0 text-ink-faint" />
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="block font-semibold">{u.name}</span>
                  <span className="text-[15px] text-ink-muted">
                    sisa {angka(u.qty)} {u.unit}
                  </span>
                </span>
                <b className="shrink-0 text-danger">{angka(u.days)} hari</b>
              </li>
            ))}
            {urgent.length === 0 && <li className="px-4 py-4 text-ink-muted">Tidak ada. Stok aman.</li>}
          </ul>
        </Card>
      </div>
    );
  }

  const finished = status === "completed" || status === "failed";
  const running = status === "running" && !netError;
  const stock = stockFrom(state.trace);
  // Wide screens: the agent's work on the left, what it made and what the owner decides on the right.
  // Phones: request, then the nota or the report, then the trace. While the agent works its trace comes first.
  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <p className="sr-only" role="status">
        {RUN_STATUS[status ?? ""]?.[1]}
      </p>
      <section className="order-1 self-start rounded-xl rounded-bl-sm bg-wall px-4 py-4 text-white sm:px-5" aria-label="Permintaan Anda">
        <div className="flex flex-wrap items-start justify-between gap-x-3">
          <p className="text-[15px] text-wall-text">Permintaan Anda</p>
          <RunStatusBadge status={status === "awaiting_approval" && !pendingId ? "sending" : state.run.status} failedOrders={state.orders.some((o) => o.status !== "sent")} />
        </div>
        <p className="mt-1 text-xl leading-snug font-bold wrap-anywhere">{rp(state.run.goal)}</p>
        <Plan plan={state.run.plan} running={status === "running"} failed={status === "failed"} waiting={status === "awaiting_approval" || state.approvals.length > 0} sent={state.orders.filter((o) => o.status === "sent").length} orders={state.orders.length} />
      </section>

      <div className={`flex min-w-0 flex-col gap-6 lg:order-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 ${status === "running" ? "order-3" : "order-2"}`}>
        {status === "completed" && (
          <Card>
            <div id="laporan" tabIndex={-1} className="scroll-mt-4 focus:outline-none md:scroll-mt-0">
              <CardHeader title="Laporan agen" />
            </div>
            <OrderFacts state={state} />
            {state.run.finalMessage && <Report text={state.run.finalMessage} />}
          </Card>
        )}

        {status === "failed" && <ErrorCard message={state.run.errorMessage ?? "Agen berhenti."} note={state.orders.length ? undefined : "Tidak ada pesanan yang dikirim. Anda bisa memberi tugas baru."} />}

        {running && state.approvals.length === 0 && (
          <p className="flex min-h-44 items-center justify-center rounded border-2 border-dashed border-line-strong px-8 py-10 text-center text-ink-muted lg:min-h-96">
            <span className="max-w-xs">Kalau ada yang perlu dikirim, notanya muncul di sini dan menunggu persetujuan Anda.</span>
          </p>
        )}

        {[...state.approvals].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.id - a.id).map((a) => (a.status === "pending" ? <PendingApproval key={a.id} card={a} runId={state.run.id} stock={stock} lastTry={state.approvals.some((x) => x.status === "rejected")} onDecided={decided} /> : <DecidedApproval key={a.id} card={a} />))}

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

      <div className={`lg:order-3 lg:col-start-1 lg:row-start-2 ${status === "running" ? "order-2" : "order-3"}`}>
        <TracePanel trace={state.trace} running={running} />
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
        <b className="block font-display text-2xl leading-tight">Tidak ada pesanan yang dikirim.</b> {refused && (state.run.errorMessage ? `Anda menolak notanya, tetapi nota perbaikan belum sempat disusun: ${state.run.errorMessage}` : approvals.length > 1 ? "Nota perbaikannya juga Anda tolak. Satu tugas hanya punya satu nota perbaikan, jadi beri tugas baru kalau masih mau diubah." : "Anda menolaknya, jadi tidak ada uang yang keluar. Kalau mau, beri tugas baru dengan permintaan yang berbeda.")}
        {state.needsBudget && "Budgetnya belum jelas. Tulis lagi permintaannya dengan satu angka, misalnya: belanja stok, budget Rp 1.000.000. "}
        {!refused && !messaged && !state.needsBudget && !state.run.finalMessage && "Penjelasan agen tidak ditampilkan karena tidak cocok dengan catatan toko. Coba tulis ulang permintaannya. "}
        {messaged && "Pesan WhatsApp (simulasi) sudah tercatat di Riwayat."}
      </p>
    );
  }
  const sent = orders.filter((o) => o.status === "sent");
  const sentTotal = sent.reduce((sum, o) => sum + o.total, 0);
  return (
    <>
      <p className="px-4 pt-3 pb-2 text-lg leading-snug font-semibold">
        <span className="block font-display text-[min(2.25rem,10vw)] leading-tight">{rupiah(sentTotal)}</span>
        {sent.length === orders.length ? `terkirim ke ${sent.length} supplier.` : sent.length ? `terkirim. ${orders.length - sent.length} dari ${orders.length} pesanan tidak terkirim.` : "terkirim. Tidak ada pesanan yang sampai."}
      </p>
    <ul className="divide-y divide-line border-y border-line last:border-b-0">
      {orders.map((o) => (
        <li key={o.poNumber} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2.5">
          <span className="min-w-0 grow basis-28">
            <b>{o.supplier}</b> <span className="whitespace-nowrap text-[15px] text-ink-muted">{o.poNumber}</span>
            {o.error && <span className="block text-[15px] text-danger">{o.error}</span>}
          </span>
          <span className="flex flex-col items-end gap-1 text-right sm:shrink-0 sm:flex-row sm:items-baseline sm:gap-2">
            {rupiah(o.total)} <Badge tone={ORDER_STATUS[o.status][0]}>{ORDER_STATUS[o.status][1]}</Badge>
          </span>
        </li>
      ))}
    </ul>
      {orders.some((o) => o.status !== "sent") && (
        <p className="px-4 py-3">Pengeluaran hanya dicatat untuk pesanan yang terkirim. Untuk mencoba lagi yang gagal, beri tugas baru.</p>
      )}
    </>
  );
}

// The model answers in plain text with "- " lists; show those as a real list.
function Report({ text }: { text: string }) {
  const lines = rp(text).split("\n").map((l) => l.trim()).filter(Boolean);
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
    <section role="alert" className="rounded-lg border-2 border-danger bg-surface p-4">
      <p className="text-lg leading-snug font-bold text-danger">{message}</p>
      {note && <p className="mt-1">{note}</p>}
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

// The checklist the agent wrote for itself, on the green card with the request.
function Plan({ plan, running, failed, waiting, sent, orders }: { plan: RunState["run"]["plan"]; running: boolean; failed: boolean; waiting: boolean; sent: number; orders: number }) {
  // The run marks the sending step as skipped when not every order arrived. Say what really happened instead of crossing it out.
  const undelivered = orders > sent ? (sent > 0 ? `${sent} dari ${orders} terkirim` : "gagal") : "";
  if (plan.length === 0) {
    return <p className="mt-2 text-wall-text">{running ? "Agen sedang menyusun rencana." : failed ? "Berhenti sebelum rencana selesai disusun." : waiting ? "Langsung minta izin, tanpa rencana kerja." : "Dijawab langsung, tanpa rencana kerja."}</p>;
  }
  return (
    <ol className="mt-3 border-t border-white/25 pt-2" aria-label="Rencana agen">
      {plan.map((st, i) => (
        <li key={st.id} className="flex items-start gap-2.5 py-1 leading-snug">
          <span
            className={`mt-px flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 text-[13px] leading-none font-bold transition-colors duration-200 ${
              st.status === "done" ? "border-tag bg-tag text-wall-deep" : st.status === "in_progress" ? "border-tag" : "border-white/60"
            }`}
            role="img"
            aria-label={{ done: "selesai", in_progress: "sedang dikerjakan", skipped: undelivered || "dilewati", pending: "belum" }[st.status]}
          >
            {st.status === "done" && <Check size={14} strokeWidth={4} aria-hidden />}
            {st.status === "skipped" && <Minus size={14} aria-hidden />}
            {(st.status === "pending" || st.status === "in_progress") && <span aria-hidden>{i + 1}</span>}
          </span>
          <span className={st.status === "in_progress" ? "font-bold" : st.status === "skipped" && !undelivered ? "text-wall-text line-through" : ""}>
            {rp(st.title)}
            {st.status === "skipped" && undelivered && <b>, {undelivered}</b>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function PendingApproval({ card, runId, stock, lastTry, onDecided }: { card: ApprovalCard; runId: number; stock?: Record<number, StockNow>; lastTry: boolean; onDecided: (message?: string) => Promise<void> }) {
  const items = card.items ?? [];
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [itemKey(i), i.qty])));
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false); // the answer to a decision got lost: it may have been carried out
  const [checking, setChecking] = useState(false);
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

  const [wholeReason, setWholeReason] = useState(lastTry); // an improved order says what was changed, so show all of it
  const { ref: reason, cut } = useCutText();
  const canReadMore = (card.items?.length ?? 0) > 0 && !wholeReason && cut;
  const leftOut = card.deferred?.length ?? 0;
  const bar = useBarHeight();
  useEffect(keepLineInView, [qty]); // longer numbers can wrap the lines above
  const count = items.filter((i) => qty[itemKey(i)] > 0).length;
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
    if (checking) return;
    setChecking(true);
    try {
      const now = await api<RunState>(`/api/agent/runs/${runId}`);
      if (now.approvals.find((a) => a.id === card.id)?.status !== "pending") return void (await onDecided());
      setUnsure(false);
      setError("Pilihan Anda tadi belum sampai. Belum ada yang dikirim, silakan ulangi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  }

  return (
    <section id={`nota-${card.id}`} ref={box} tabIndex={-1} className="nota-edge -mx-2 scroll-mt-1 bg-nota focus:outline-none sm:mx-0 md:scroll-mt-0" aria-label="Persetujuan diperlukan">
      <div className={`grid gap-x-8 gap-y-1 px-3 pt-2 pb-1 sm:gap-y-3 sm:px-5 sm:pt-4 sm:pb-3 ${card.lostSales ? "xl:grid-cols-[1fr_17rem]" : ""}`}>
        <div>
          <h2 className="leading-tight text-accent-strong">
            <span className="block font-display text-[min(2rem,7.8vw)]">{items.length ? "Nota pesanan" : (TOOL_LABEL[card.toolName] ?? card.toolName)}</span>
            <span className="sr-only">, </span>
            <span className="text-lg font-bold">menunggu persetujuan Anda</span>
          </h2>
          {/* Phones: the head stays short, so the first goods are in view together with the decision bar. */}
          <p ref={reason} tabIndex={-1} className={`mt-1 focus:outline-none leading-snug wrap-anywhere sm:mt-1.5 sm:leading-normal ${items.length > 0 && !wholeReason ? "max-sm:line-clamp-2" : ""}`}>{rp(card.reason)}</p>
          <p className="font-semibold max-sm:text-[15px]">
            Belum ada yang dikirim.{items.length > 0 && <> Jumlah boleh diubah<span className="max-sm:hidden"> dulu</span>.</>}
          </p>
          {(leftOut > 0 || canReadMore) && (
            <div className="relative z-1 -my-2 flex flex-wrap gap-x-5">
              {leftOut > 0 && (
                <a href={`#ditunda-${card.id}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4 hover:no-underline max-sm:text-[15px] sm:min-h-9">
                  {leftOut} barang belum kebagian budget
                </a>
              )}
              {canReadMore && (
                <button
                  onClick={() => {
                    setWholeReason(true);
                    reason.current?.focus();
                  }}
                  className="min-h-11 text-[15px] text-accent underline underline-offset-4 sm:hidden"
                >
                  Baca alasan
                </button>
              )}
            </div>
          )}
        </div>
        {card.lostSales && card.lostSales.without > card.lostSales.with && <LostSales without={card.lostSales.without} withNota={card.lostSales.with} edited={edited} />}
      </div>

      {items.length > 0 && stock && (
        <div className="px-3 pb-1.5 sm:px-5 sm:pb-2.5">
          <GaugeLegend />
        </div>
      )}
      {items.length > 0 && <NotaTable items={items} qty={qty} stock={stock} disabled={sending} onChange={(k, v) => {
        setError(null);
        setQty({ ...qty, [k]: v });
      }} />}
      {card.message && <p className="border-y-2 border-accent bg-surface px-4 py-3 whitespace-pre-line sm:px-5">{card.message}</p>}
      {card.deferred && card.deferred.length > 0 && <Deferred id={`ditunda-${card.id}`} names={card.deferred} edited={edited} />}

      {/* The decision stays in reach while the owner scrolls through the goods. */}
      <div ref={bar} className="sticky bottom-[calc(var(--tabbar)+var(--keyboard))] z-10 select-none border-2 border-accent bg-surface px-3 py-2.5 shadow-[0_-10px_20px_-14px_rgb(9_63_53/0.55)] sm:-mx-2 sm:px-5 sm:py-3">
        {(rejecting || unsure) && error && (
          <p role="alert" className="leading-snug font-bold text-danger">
            {error}
          </p>
        )}

        {unsure ? (
          <div className="pt-2">
            <p className="mb-2 text-[15px]">Pilihan Anda mungkin sudah sampai. Cek dulu sebelum memutuskan lagi.</p>
            <button onClick={() => void checkAgain()} disabled={checking} className={`${primaryButton} w-full sm:w-auto`}>
              {checking ? "Mengecek…" : "Cek hasilnya"}
            </button>
          </div>
        ) : rejecting ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void decide("reject");
            }}
          >
            <label htmlFor={`note-${card.id}`} className="leading-snug font-semibold">
              {lastTry ? "Alasan menolak, boleh dikosongkan. Tugas ini akan ditutup." : "Apa yang perlu diubah? Agen menyusun satu nota baru. Kosongkan kalau batal saja."}
            </label>
            <input id={`note-${card.id}`} data-typing="note" autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="mt-1.5 h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-lg" />
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setRejecting(false)} disabled={sending} className={secondaryButton}>
                Kembali
              </button>
              <button disabled={sending} className={`${primaryButton} flex-1 bg-danger hover:bg-[#8f1d13] sm:flex-none`}>
                {sending ? "Menolak..." : note.trim() && !lastTry ? "Tolak dan minta perbaikan" : "Tolak pesanan"}
              </button>
            </div>
          </form>
        ) : (
          <div className="gap-6 sm:flex sm:items-center sm:justify-between">
            <div className="min-w-0">
              {items.length > 0 && (
                <p className="flex flex-wrap items-baseline justify-between gap-x-2 sm:block">
                  <Total value={total} className="text-[min(1.75rem,6.3vw)] leading-tight sm:block" />
                  {card.budget !== undefined && (
                    <span className={overBudget && !problem ? "font-bold text-danger" : "bar-info text-[15px] text-ink-muted"}>
                      {overBudget && !problem ? `Lebih ${rupiah(overBudget)} dari budget ${rupiah(card.budget)}. Boleh dilanjutkan kalau memang mau.` : <>
                        {count} barang, <span className="hidden sm:inline">budget {rupiah(card.budget)}, </span>
                        {card.alreadySpent ? `sudah dipesan ${rupiah(card.alreadySpent)}, ` : ""}
                        {overBudget ? `lebih ${rupiah(overBudget)}` : `sisa ${rupiah(left - total)}`}
                      </>}
                    </span>
                  )}
                </p>
              )}
              {(problem || error) && (
                <p role="alert" className="leading-snug font-bold text-danger">
                  {error ?? problem}
                </p>
              )}
            </div>
            <div className={`decide-buttons flex shrink-0 gap-2 ${items.length || error ? "mt-2 sm:mt-0" : ""}`}>
              <button onClick={() => setRejecting(true)} disabled={sending} className={secondaryButton}>
                Tolak
              </button>
              <button onClick={() => void decide("approve")} disabled={sending || !!problem} className={`${primaryButton} flex-1 sm:flex-none`}>
                {sending && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
                {sending ? "Mengirim..." : edited ? "Setujui yang sudah diubah" : items.length ? "Setujui dan kirim" : "Setujui"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// Phones: when the on-screen keyboard opens, keep the edited line in view and the approve bar above the keyboard.
// Android shortens the page by itself (interactiveWidget in layout.tsx); iPhones only cover it, so the covered height is measured.
// The layout follows the keyboard, not the focus: a tap on a button takes the focus away first, and if the bar moved
// at that moment the tap would land next to the button.
function useRoomForKeyboard() {
  useEffect(() => {
    const root = document.documentElement;
    const view = window.visualViewport;
    if (!view) return;
    let tallest = window.innerHeight;
    let width = window.innerWidth;
    const sync = () => {
      tallest = window.innerWidth === width ? Math.max(tallest, window.innerHeight) : window.innerHeight; // a turned phone starts over
      width = window.innerWidth;
      const covered = view.scale > 1.05 ? 0 : Math.max(0, window.innerHeight - view.height - view.offsetTop);
      const field = document.activeElement instanceof HTMLElement && document.activeElement.dataset.typing ? document.activeElement : null;
      const open = covered > 80 || tallest - window.innerHeight > 120;
      root.style.setProperty("--keyboard", covered > 80 ? `${Math.round(covered)}px` : "0px");
      if (!open) delete root.dataset.keyboard;
      else if (field) root.dataset.keyboard = field.dataset.typing;
      if (open && field?.dataset.typing === "qty") field.scrollIntoView({ block: "start" });
    };
    view.addEventListener("resize", sync);
    document.addEventListener("focusin", sync);
    return () => {
      view.removeEventListener("resize", sync);
      document.removeEventListener("focusin", sync);
      root.style.removeProperty("--keyboard");
      delete root.dataset.keyboard;
    };
  }, []);
}

// True while a clamped paragraph hides some of its text.
function useCutText() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([entry]) => setCut(entry.target.scrollHeight > entry.target.clientHeight + 2));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return { ref, cut };
}

function keepLineInView() {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.dataset.typing === "qty") field.scrollIntoView({ block: document.documentElement.dataset.keyboard ? "start" : "nearest" });
}

// The bar grows when a reason appears. The page has to know its height (scroll-padding in globals.css),
// and the line being typed in may not end up under it.
function useBarHeight() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bar.current) return;
    const root = document.documentElement;
    const watch = new ResizeObserver(([entry]) => {
      root.style.setProperty("--bar", `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`);
      // Only a line the owner can still see is kept clear of the bar; after scrolling away the page stays where it is.
      const line = document.activeElement?.getBoundingClientRect();
      if (line && line.bottom > 0 && line.top < window.innerHeight) keepLineInView();
    });
    watch.observe(bar.current);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--bar");
    };
  }, []);
  return bar;
}

// Two bars from the same start: what is lost without shopping, and with this nota.
function LostSales({ without, withNota, edited }: { without: number; withNota: number; edited: boolean }) {
  const bar = (label: string, value: number) => (
    <span className="relative mt-1 flex justify-between gap-3 bg-white/70 px-2 py-1">
      <span className="absolute inset-y-0 left-0 bg-nota-bar" style={{ width: `${(value / without) * 100}%` }} aria-hidden />
      <span className="relative">{label}</span> <b className="relative">{rupiah(value)}</b>
    </span>
  );
  return (
    <div className="self-end text-[15px]">
      <p className="leading-snug sm:hidden">
        Penjualan yang hilang minggu ini kira-kira <b className="whitespace-nowrap">{rupiah(without)}</b> jadi <b className="whitespace-nowrap">{rupiah(withNota)}</b>
        {edited ? ", dihitung sebelum nota diubah." : " dengan nota."}
      </p>
      <div className="max-sm:hidden">
      {edited ? "Penjualan yang hilang minggu ini, dihitung sebelum nota diubah" : <>Penjualan yang hilang minggu ini, <span className="whitespace-nowrap">kira-kira</span></>}
      {bar("tidak belanja", without)}
      {bar("dengan nota ini", withNota)}
      </div>
    </div>
  );
}

function Deferred({ id, names, edited }: { id: string; names: string[]; edited: boolean }) {
  const lead = edited ? "Belum kebagian budget di nota semula" : "Belum kebagian budget";
  if (names.length <= 4) return <p id={id} className="px-3 py-3 sm:px-5">{`${lead}: ${names.join(", ")}.`}</p>;
  return (
    <details id={id} className="group px-3 py-1.5 sm:px-5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden">
        <span>
          {lead}: {names.slice(0, 3).join(", ")}
          <span className="group-open:hidden">
            {" "}
            dan <span className="font-semibold text-accent underline underline-offset-4">{names.length - 3} barang lain</span>.
          </span>
          <span className="hidden group-open:inline">, {names.slice(3).join(", ")}.</span>
        </span>
      </summary>
    </details>
  );
}

function DecidedApproval({ card }: { card: ApprovalCard }) {
  const items = card.items ?? [];
  const rejected = card.status === "rejected";
  const failed = card.status === "failed";
  const partial = card.status === "partial";
  return (
    <section className="nota-edge -mx-2 bg-nota sm:mx-0" aria-label="Pesanan yang sudah diputuskan">
      <div className="flex min-h-20 items-center justify-between gap-3 px-3 py-3 sm:px-5">
        <h2 className="font-display text-[min(1.75rem,7.5vw)] leading-tight text-accent-strong">{items.length ? "Nota pesanan" : TOOL_LABEL[card.toolName]}</h2>
        <Stamp text={rejected ? "Ditolak" : failed ? "Gagal kirim" : partial ? "Terkirim sebagian" : card.status === "approved" ? "Disetujui" : "Terkirim"} tone={rejected || failed || partial ? "danger" : "ok"} />
      </div>
      {items.length > 0 && <NotaTable items={items} qty={Object.fromEntries(items.map((i) => [itemKey(i), i.qty]))} />}
      {card.message && <p className="border-t-2 border-accent bg-surface px-4 py-3 whitespace-pre-line sm:px-5">{card.message}</p>}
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
            <Link href={`/asisten?run=${r.id}`} className="flex min-h-12 items-start justify-between gap-3 px-4 py-2.5 hover:bg-sunken">
              <span className="min-w-0">
                <span className="block truncate">{rp(r.goal)}</span>
                <span className="text-[15px] text-ink-muted">{formatWib(r.createdAt)}</span>
              </span>
              <RunStatusBadge status={r.status} failedOrders={r.failedOrders} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

