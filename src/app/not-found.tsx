import Link from "next/link";
import { primaryButton } from "@/components/ui";

export const metadata = { title: "Halaman tidak ditemukan" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-5 py-24">
      <h1 className="text-2xl font-bold">Halaman tidak ditemukan</h1>
      <p className="mt-2 mb-6 text-ink-muted">Alamatnya mungkin salah ketik atau sudah tidak dipakai.</p>
      <Link href="/" className={primaryButton}>
        Kembali ke Ringkasan
      </Link>
    </main>
  );
}
