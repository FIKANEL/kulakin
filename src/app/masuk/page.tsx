import { redirect } from "next/navigation";
import { ClipboardList, ShieldCheck, Route } from "lucide-react";
import { getSession } from "@/lib/auth";
import { loginDemo } from "@/app/actions";

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <p className="text-2xl font-semibold tracking-tight text-ink">Kulakin</p>
        <p className="mt-1 text-sm text-ink-muted">Asisten kulakan untuk toko kelontong.</p>

        <div className="mt-6 rounded-lg border border-line bg-surface p-6">
          <h1 className="text-base font-semibold text-ink">Masuk ke toko demo</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Toko, produk, penjualan, dan supplier di dalamnya adalah data sintetis untuk keperluan demo.
          </p>
          <form action={loginDemo} className="mt-5">
            <button className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-strong">
              Masuk sebagai akun demo
            </button>
          </form>
          <ul className="mt-6 space-y-3 text-sm text-ink-muted">
            <li className="flex gap-2.5">
              <ClipboardList size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              Beri tujuan, misalnya &quot;siapkan belanja minggu ini, budget Rp 1.500.000&quot;.
            </li>
            <li className="flex gap-2.5">
              <Route size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              Agen menyusun rencana, membaca stok, penjualan, dan harga supplier, lalu membuat draft pesanan.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              Pesanan baru dikirim ke supplier setelah Anda setujui.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
