"use client";
// Navigation: vertical sidebar on desktop, horizontal scrollable bar on phones.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, ChartColumn, Truck, Bot, History, type LucideIcon } from "lucide-react";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/asisten", label: "Asisten", icon: Bot },
  { href: "/stok", label: "Stok", icon: Package },
  { href: "/penjualan", label: "Penjualan", icon: ChartColumn },
  { href: "/supplier", label: "Supplier", icon: Truck },
  { href: "/riwayat", label: "Riwayat Aksi", icon: History },
];

export function Sidebar({ storeName, userName, logout }: { storeName: string; userName: string; logout: () => Promise<void> }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <>
      {/* Desktop */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="border-b border-line px-5 py-4">
          <p className="text-lg font-semibold tracking-tight text-ink">Kulakin</p>
          <p className="truncate text-xs text-ink-muted">{storeName}</p>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 p-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm ${
                isActive(href) ? "bg-accent-soft font-medium text-accent-strong" : "text-ink-muted hover:bg-sunken hover:text-ink"
              }`}
            >
              <Icon size={16} strokeWidth={2} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-3">
          <p className="truncate text-xs text-ink-muted">{userName}</p>
          <form action={logout}>
            <button className="mt-1 text-xs font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline">Keluar</button>
          </form>
        </div>
      </aside>

      {/* Mobile */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface md:hidden">
        <div className="flex items-center justify-between px-4 py-2.5">
          <p className="font-semibold text-ink">Kulakin</p>
          <p className="truncate pl-3 text-xs text-ink-muted">{storeName}</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${
                isActive(href) ? "bg-accent-soft font-medium text-accent-strong" : "text-ink-muted"
              }`}
            >
              <Icon size={14} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
