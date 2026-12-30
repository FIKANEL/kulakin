// Small shared UI pieces. Kept in one file on purpose: few enough to read in one sitting.
import type { ReactNode } from "react";
import type { StockStatus } from "@/lib/store-data";

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-5">
      <h1 className="font-display text-[min(2rem,9vw)] leading-tight text-ink">{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-ink-muted">{description}</p>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-line bg-surface ${className}`}>{children}</section>;
}

export function CardHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="border-b border-line px-4 py-3">
      <h2 className="font-display text-xl leading-tight text-ink">{title}</h2>
      {hint && <p className="mt-0.5 text-[15px] text-ink-muted">{hint}</p>}
    </div>
  );
}

// No pink here: pink is only for the nota and the owner's decisions.
const toneClass = {
  neutral: "bg-sunken text-ink-muted",
  accent: "bg-accent-soft text-accent-strong",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger text-white",
} as const;
export type Tone = keyof typeof toneClass;

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${toneClass[tone]}`}>{children}</span>;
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
      <table className="w-full">
        <thead className="border-b border-line text-left text-[15px] text-ink-muted">{head}</thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const th = "px-3 py-2 font-medium whitespace-nowrap sm:px-4";
export const td = "px-3 py-2.5 sm:px-4";
export const tdNum = "px-3 py-2.5 text-right whitespace-nowrap sm:px-4";

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-ink-muted">{children}</p>;
}

const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 py-2 text-center text-[17px] leading-tight ";
export const primaryButton = button + "bg-accent font-bold text-white hover:bg-accent-strong disabled:bg-line disabled:text-ink-muted";
export const secondaryButton = button + "border-2 border-line-strong bg-surface font-semibold text-ink hover:bg-sunken disabled:text-ink-faint";
// The next step on the green wall: yellow like a shelf label.
export const wallButton = button + "min-h-14 bg-tag px-7 text-lg font-bold text-[#1d1a08] hover:bg-[#ffdf7a]";

// Width and margins of an ordinary page
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-7xl px-4 py-5 md:px-8 md:py-7 ${className}`}>{children}</div>;
}
