"use client";
// Navigation: vertical sidebar on desktop, horizontal scrollable bar on phones.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, History, House, NotebookPen, Package, Truck, type LucideIcon } from "lucide-react";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Ringkasan", icon: House },
  { href: "/asisten", label: "Asisten", icon: NotebookPen },
  { href: "/stok", label: "Stok", icon: Package },
  { href: "/penjualan", label: "Penjualan", icon: ChartColumn },
  { href: "/supplier", label: "Supplier", icon: Truck },
  { href: "/riwayat", label: "Riwayat", icon: History },
];

export function Sidebar({ storeName, userName, logout }: { storeName: string; userName: string; logout: () => Promise<void> }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const bar = useRef<HTMLElement>(null);

  // On phones the bar is wider than the screen: keep the current page's tab in view.
  useEffect(() => {
    bar.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col bg-accent-strong text-white md:flex">
        <div className="px-5 pt-5 pb-4">
          <p className="text-2xl font-extrabold">Kulakin</p>
          <p className="truncate text-sm text-white/80">{storeName}</p>
        </div>
        <nav className="flex flex-1 flex-col px-2" aria-label="Menu utama">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded px-3 -outline-offset-4 ${isActive(href) ? "bg-white font-bold text-accent-strong" : "text-white hover:bg-white/10 focus-visible:outline-white"}`}
            >
              <Icon size={18} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center justify-between px-5 py-4 text-sm">
          <span className="truncate text-white/80">{userName}, akun demo</span>
          <form action={logout}>
            <button className="font-medium underline underline-offset-2 hover:no-underline rounded-sm focus-visible:outline-white">Keluar</button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-20 bg-accent-strong text-white md:hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-2.5 pb-1">
          <p className="text-lg font-extrabold">Kulakin</p>
          <p className="min-w-0 flex-1 truncate text-right text-sm text-white/80">{storeName}</p>
          <form action={logout}>
            <button className="-my-2 min-h-10 text-sm font-medium underline underline-offset-2 focus-visible:outline-white">Keluar</button>
          </form>
        </div>
        <nav ref={bar} className="no-scrollbar flex gap-1 overflow-x-auto px-2 pb-2" aria-label="Menu utama">
          {NAV.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex min-h-10 shrink-0 items-center rounded px-3 text-[15px] -outline-offset-4 ${isActive(href) ? "bg-white font-bold text-accent-strong" : "text-white focus-visible:outline-white"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
