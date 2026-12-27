"use client";
// Shown when a page fails to render. Details stay in the server log.
import { primaryButton } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-24">
      <h1 className="text-2xl font-bold">Halaman gagal dibuka</h1>
      <p className="mt-2 mb-6 text-ink-muted">Ada gangguan di server. Data toko Anda tidak berubah.</p>
      <button onClick={reset} className={primaryButton}>
        Coba lagi
      </button>
    </main>
  );
}
