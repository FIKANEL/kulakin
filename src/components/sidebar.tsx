"use client";
// Navigation: one bar at the top on wide screens, one row of icons under the thumb on phones. All six pages are always visible.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, History, House, ReceiptText, Truck, type LucideIcon } from "lucide-react";
import type { SVGProps } from "react";

// Two shelves with goods; the icon set has no shelf.
function Shelf(props: SVGProps<SVGSVGElement> & { size?: number }) {
  const { size = 24, ...rest } = props;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M3 11h18M3 21h18M6 11V5h4v6M14 11V7h4v4M7 21v-5h4v5M15 21v-6h3v6" />
    </svg>
  );
}

const NAV: { href: string; label: string; icon: LucideIcon | typeof Shelf }[] = [
  { href: "/", label: "Ringkasan", icon: House },
  { href: "/asisten", label: "Asisten", icon: ReceiptText },
  { href: "/stok", label: "Stok", icon: Shelf },
  { href: "/penjualan", label: "Penjualan", icon: ChartColumn },
  { href: "/supplier", label: "Supplier", icon: Truck },
  { href: "/riwayat", label: "Riwayat", icon: History },
];

export function Sidebar({ storeName, userName, logout }: { storeName: string; userName: string; logout: () => Promise<void> }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <>
      <header className="topbar on-wall top-0 z-20 bg-wall-deep text-white md:sticky">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 md:h-16 md:gap-5 md:px-8">
          <p className="font-display text-[1.7rem]">Kulakin</p>
          <nav className="hidden flex-1 gap-0.5 md:flex" aria-label="Menu utama">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 rounded-lg px-2.5 lg:px-3.5 ${isActive(href) ? "bg-white font-bold text-wall-deep" : "font-medium text-white hover:bg-white/10"}`}
              >
                <Icon size={20} className="hidden lg:block" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <p className="min-w-0 flex-1 truncate text-right text-[15px] text-wall-text md:hidden xl:block xl:flex-none" title={`${userName}, akun demo`}>
            {storeName}
            <span className="hidden xl:inline">, akun demo</span>
          </p>
          <form action={logout}>
            <button className="-mr-2 min-h-11 rounded px-2 text-[15px] font-medium underline underline-offset-4 hover:no-underline">Keluar</button>
          </form>
        </div>
      </header>

      <nav className="tabbar on-wall fixed inset-x-0 bottom-0 z-30 grid h-(--tabbar) grid-cols-6 bg-wall-deep pb-[env(safe-area-inset-bottom)] text-white md:hidden" aria-label="Menu utama">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-1 text-[12.5px] leading-none tracking-tight -outline-offset-4 ${isActive(href) ? "bg-white font-bold text-wall-deep" : "font-medium"}`}
          >
            <Icon size={22} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
