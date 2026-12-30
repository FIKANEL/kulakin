"use client";
// Agent trace: what the agent did and found, step by step, and the owner's decisions. The real input and output of every
// tool call stay one tap away under "Data mentah".
import type { ReactNode } from "react";
import { Check, LoaderCircle, Minus, Pause, PenLine, X } from "lucide-react";
import type { TraceEntry } from "@/lib/agent/state";
import { angka } from "@/lib/format";
import { finding, partlySent, type ToolEntry } from "./findings";

export const TOOL_LABEL: Record<string, string> = {
  set_plan: "Menyusun rencana",
  get_inventory: "Membaca stok",
  get_sales_summary: "Membaca penjualan",
  get_supplier_prices: "Membandingkan harga supplier",
  draft_purchase_order: "Menghitung pesanan",
  submit_purchase_order: "Mengirim pesanan ke supplier",
  send_notification: "Mengirim pesan WhatsApp (simulasi)",
};

const STATE: Record<ToolEntry["state"], string> = {
  running: "berjalan",
  done: "",
  error: "gagal",
  awaiting_approval: "menunggu izin",
  rejected: "ditolak",
  approved: "diizinkan",
};

export function TracePanel({ trace: all, running }: { trace: TraceEntry[]; running: boolean }) {
  // Ticking the checklist is already visible in the plan itself, so those calls are left out here.
  const trace = all.filter((t) => t.type !== "goal" && (t.type !== "tool" || t.name !== "update_plan"));
  // The log keeps the result with the request, so "sent" would stand above the approval that allowed it. Show the yes first.
  for (let i = 1; i < trace.length; i++) {
    const [asked, yes] = [trace[i - 1], trace[i]];
    if (yes.type === "decision" && yes.decision === "approve" && asked.type === "tool") trace.splice(i - 1, 2, yes, asked);
  }
  const turns: TraceEntry[] = trace.filter((t) => t.type === "thought");
  const tools = trace.filter((t) => t.type === "tool");
  const seconds = turns.reduce((sum, t) => sum + (t.type === "thought" ? (t.durationMs ?? 0) : 0), 0) / 1000;
  // Each model turn is mentioned at the steps it asked for, not as a row of its own.
  const turnOf = (seq: number) => turns.filter((t) => t.seq < seq).length;
  return (
    <section id="jejak">
      <h2 className="font-display text-2xl leading-tight">Jejak agen</h2>
      <p className="mt-0.5 mb-4 text-[15px] text-ink-muted">
        {tools.length} langkah, model berpikir {angka(seconds)} detik.
      </p>
      <ol className="relative">
        {trace.map((t) => (
          <Row key={`${t.type}-${t.seq}`} entry={t} turn={turnOf(t.seq)} />
        ))}
        {running && (
          <Node icon={<LoaderCircle size={18} className="animate-spin" aria-hidden />} tone="now" title="Menunggu jawaban model" />
        )}
      </ol>
    </section>
  );
}

const nodeTone = {
  done: "bg-wall text-white",
  now: "border-2 border-wall bg-surface text-wall",
  owner: "border-2 border-accent bg-nota text-accent",
  bad: "bg-danger text-white",
} as const;

// One step on the line. The line itself is the left border between two nodes.
function Node({ icon, tone, title, children }: { icon: ReactNode; tone: keyof typeof nodeTone; title: ReactNode; children?: ReactNode }) {
  return (
    <li className="appear group/node relative pb-4 pl-11 last:pb-0">
      <span className="absolute top-8 bottom-0 left-[14px] w-0.5 bg-line group-last/node:hidden" aria-hidden />
      <span className={`absolute top-0 left-0 flex size-[30px] items-center justify-center rounded-full ${nodeTone[tone]}`} aria-hidden>
        {icon}
      </span>
      <div className="min-h-[30px] pt-0.5">
        <p className="text-[17px] leading-snug font-bold">{title}</p>
        {children}
      </div>
    </li>
  );
}

function Row({ entry, turn }: { entry: TraceEntry; turn: number }) {
  if (entry.type === "goal") return null; // already shown as the page title
  if (entry.type === "thought") return entry.callCount === 0 ? <Node icon={<PenLine size={16} aria-hidden />} tone="done" title="Menulis laporan" /> : null;
  if (entry.type === "decision") {
    const verb = entry.decision === "reject" ? "menolak" : entry.edited ? "mengubah jumlah, lalu menyetujui" : "menyetujui";
    return (
      <Node icon={entry.decision === "reject" ? <X size={18} strokeWidth={3} aria-hidden /> : <PenLine size={16} aria-hidden />} tone="owner" title={<span className="text-accent-strong">Pemilik {verb}</span>}>
        {entry.note && <p className="mt-1 w-fit rounded bg-nota px-2 py-0.5 wrap-anywhere">{entry.note.replace(/(Rp\.?) (?=\d)/g, "$1\u00a0")}</p>}
      </Node>
    );
  }
  if (entry.type === "error") {
    return (
      <Node icon={<X size={18} strokeWidth={3} aria-hidden />} tone="bad" title="Agen berhenti">
        <p className="text-danger">{entry.message}</p>
      </Node>
    );
  }

  const waiting = entry.state === "awaiting_approval";
  const partly = partlySent(entry);
  const bad = (entry.state === "error" && !partly) || entry.state === "rejected";
  const found = finding(entry);
  return (
    <Node
      icon={waiting ? <Pause size={16} fill="currentColor" aria-hidden /> : entry.state === "running" ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : partly ? <Minus size={18} strokeWidth={3} aria-hidden /> : bad ? <X size={18} strokeWidth={3} aria-hidden /> : <Check size={18} strokeWidth={3} aria-hidden />}
      tone={waiting ? "owner" : bad ? "bad" : entry.state === "running" ? "now" : "done"}
      title={
        <>
          {TOOL_LABEL[entry.name] ?? entry.name}
          {(partly || STATE[entry.state]) && <span className={`font-medium ${bad || partly ? "text-danger" : waiting ? "text-accent-strong" : "text-ink-muted"}`}>, {partly ? "sebagian gagal" : STATE[entry.state]}</span>}
        </>
      }
    >
      {found && <div className="text-ink-muted [&_b]:font-semibold [&_b]:text-ink">{found}</div>}
      <details className="group">
        <summary className="-ml-1 flex min-h-11 w-fit cursor-pointer list-none items-center rounded px-1 text-[15px] text-accent underline decoration-line-strong underline-offset-4 hover:decoration-accent md:min-h-8 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Data mentah</span>
          <span className="hidden group-open:inline">Tutup data mentah</span>
        </summary>
        <div className="space-y-2 pb-1">
          <p className="text-[15px] text-ink-muted">
            <code className="font-mono text-sm break-all">{entry.name}</code>, giliran {turn}
            {entry.durationMs !== null && `, ${entry.durationMs} ms`}
          </p>
          <JsonBlock label="Input" value={entry.args} />
          <JsonBlock label="Output" value={entry.output ?? "Ditahan. Belum dijalankan sampai pemilik memutuskan."} />
        </div>
      </details>
    </Node>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <p className="mb-1 text-[15px] text-ink-muted">{label}</p>
      <pre tabIndex={0} aria-label={label} className="max-h-64 overflow-auto rounded bg-sunken p-2 font-mono text-[13px] leading-snug">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
