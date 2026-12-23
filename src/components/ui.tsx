// Small shared UI pieces. Kept in one file on purpose: few enough to read in one sitting.
import type { ReactNode } from "react";
import type { StockStatus } from "@/lib/store-data";

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[15px] text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded border border-line bg-surface ${className}`}>{children}</section>;
}

export function CardHeader({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
      <div>
        <h2 className="font-bold text-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-ink-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

const toneClass = {
  neutral: "bg-sunken text-ink-muted",
  accent: "bg-accent-soft text-accent-strong",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
} as const;
export type Tone = keyof typeof toneClass;

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-sm px-1.5 py-0.5 text-[13px] font-medium whitespace-nowrap ${toneClass[tone]}`}>{children}</span>;
}

const STOCK: Record<StockStatus, [Tone, string]> = {
  habis: ["danger", "Habis"],
  kritis: ["danger", "Kritis"],
  menipis: ["warn", "Menipis"],
  aman: ["ok", "Aman"],
  berlebih: ["neutral", "Berlebih"],
};

export function StockBadge({ status }: { status: StockStatus }) {
  return <Badge tone={STOCK[status][0]}>{STOCK[status][1]}</Badge>;
}

export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead className="border-b border-line text-left text-sm text-ink-muted">{head}</thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const th = "px-3 py-2 font-medium whitespace-nowrap sm:px-4";
export const td = "px-3 py-2.5 sm:px-4";
export const tdNum = "px-3 py-2.5 text-right tabular-nums whitespace-nowrap sm:px-4";

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-[15px] text-ink-muted">{children}</p>;
}

export const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded bg-accent px-4 py-2 font-bold text-white hover:bg-accent-strong disabled:bg-line-strong";
export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded border border-line-strong bg-surface px-4 py-2 font-medium text-ink hover:bg-sunken disabled:text-ink-faint";
