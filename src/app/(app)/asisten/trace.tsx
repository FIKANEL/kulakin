"use client";
// Agent trace: every model turn, the tools it called with real input and output, and the owner's decisions.
import { useEffect, useRef } from "react";
import { ChevronRight, LoaderCircle } from "lucide-react";
import type { TraceEntry } from "@/lib/agent/state";
import { angka } from "@/lib/format";
import { Badge, Card, type Tone } from "@/components/ui";

export const TOOL_LABEL: Record<string, string> = {
  set_plan: "Menyusun rencana",
  get_inventory: "Membaca stok",
  get_sales_summary: "Membaca penjualan",
  get_supplier_prices: "Membandingkan harga supplier",
  draft_purchase_order: "Menghitung pesanan",
  submit_purchase_order: "Mengirim pesanan ke supplier",
  send_notification: "Mengirim pesan WhatsApp (simulasi)",
};

type ToolEntry = Extract<TraceEntry, { type: "tool" }>;

const STATE: Record<ToolEntry["state"], [Tone, string]> = {
  running: ["neutral", "berjalan"],
  done: ["neutral", ""],
  error: ["danger", "gagal"],
  awaiting_approval: ["warn", "menunggu izin"],
  rejected: ["danger", "ditolak"],
  approved: ["ok", "diizinkan"],
};

export function TracePanel({ trace: all, running }: { trace: TraceEntry[]; running: boolean }) {
  // Ticking the checklist is already visible in the plan itself, so those calls are left out here.
  const trace = all.filter((t) => t.type !== "tool" || t.name !== "update_plan");
  const turns: TraceEntry[] = trace.filter((t) => t.type === "thought");
  const tools = trace.filter((t) => t.type === "tool");
  const seconds = turns.reduce((sum, t) => sum + (t.type === "thought" ? (t.durationMs ?? 0) : 0), 0) / 1000;
  // Follow the newest step while the agent works (the list scrolls on its own on desktop).
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [trace.length]);
  return (
    <Card>
      <div className="border-b border-line px-4 py-3">
        <h2 className="font-bold">Jejak agen</h2>
        <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
          Yang dibaca dan dihitung agen: {tools.length} langkah, {angka(seconds)} detik. Ketuk baris untuk melihat datanya.
        </p>
      </div>
      <ol ref={list} className="lg:max-h-[70vh] lg:overflow-y-auto">
        {trace.map((t) => (
          <Row key={`${t.type}-${t.seq}`} entry={t} turn={turns.indexOf(t) + 1} />
        ))}
        {running && (
          <li className="flex items-center gap-2 px-4 py-3 text-[15px] text-ink-muted">
            <LoaderCircle size={16} className="animate-spin" aria-hidden /> Menunggu jawaban model
          </li>
        )}
      </ol>
    </Card>
  );
}

function Row({ entry, turn }: { entry: TraceEntry; turn: number }) {
  if (entry.type === "goal") return null; // already shown as the page title
  if (entry.type === "thought") {
    return (
      <li className="flex justify-between border-t border-line bg-sunken px-4 py-1 text-sm text-ink-muted tabular-nums first:border-t-0">
        <span>Giliran {turn}{entry.callCount === 0 ? ", menulis laporan" : ""}</span>
        <span>{entry.durationMs ? `${angka(entry.durationMs / 1000)} detik` : ""}</span>
      </li>
    );
  }
  if (entry.type === "decision") {
    const verb = entry.decision === "reject" ? "menolak" : entry.edited ? "mengubah jumlah, lalu menyetujui" : "menyetujui";
    return (
      <li className="border-t border-nota-line bg-nota px-4 py-2.5 text-[15px] font-bold wrap-anywhere">
        Pemilik {verb}
        {entry.note ? <span className="font-normal">: {entry.note}</span> : null}
      </li>
    );
  }
  if (entry.type === "error") return <li className="border-t border-line bg-danger-soft px-4 py-2.5 text-[15px] text-danger">{entry.message}</li>;

  const [tone, label] = STATE[entry.state];
  return (
    <li className="border-t border-line">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-1.5 hover:bg-sunken [&::-webkit-details-marker]:hidden">
          <ChevronRight size={16} className="shrink-0 text-ink-faint group-open:rotate-90" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className={`block text-[15px] ${entry.risk === "META" ? "text-ink-muted" : "font-medium"}`}>{TOOL_LABEL[entry.name] ?? entry.name}</span>
            <code className="block truncate font-mono text-[13px] text-ink-faint">{entry.name}</code>
          </span>
          {label ? <Badge tone={tone}>{label}</Badge> : <span className="shrink-0 text-sm text-ink-faint tabular-nums">{entry.durationMs ?? 0} ms</span>}
        </summary>
        <div className="space-y-2 px-4 pb-3">
          <JsonBlock label="Input" value={entry.args} />
          <JsonBlock label="Output" value={entry.output ?? "Ditahan. Belum dijalankan sampai pemilik memutuskan."} />
        </div>
      </details>
    </li>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <p className="mb-1 text-sm text-ink-muted">{label}</p>
      <pre className="max-h-64 overflow-auto rounded-sm bg-sunken p-2 font-mono text-[13px] leading-snug">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
