import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loginDemo } from "@/app/actions";
import { NotaTable, itemKey, type NotaItem } from "@/components/nota";
import { primaryButton } from "@/components/ui";

const SAMPLE: NotaItem[] = [
  { productId: 1, productName: "Beras Premium 5 kg", unit: "karung", supplierId: 1, supplierName: "Toko Grosir Makmur Jaya", qty: 6, packSize: 1, unitCost: 70650, minOrder: 500000, leadTimeDays: 2 },
  { productId: 2, productName: "Minyak Goreng 2 L", unit: "pouch", supplierId: 1, supplierName: "Toko Grosir Makmur Jaya", qty: 12, packSize: 6, unitCost: 33950, minOrder: 500000, leadTimeDays: 2 },
];

export default async function LoginPage({ searchParams }: PageProps<"/masuk">) {
  const { penuh } = await searchParams;
  if (await getSession()) redirect("/");
  return (
    <main className="mx-auto grid min-h-screen max-w-5xl items-center gap-10 px-5 py-10 md:grid-cols-2 md:gap-16">
      <div>
        <p className="text-5xl font-extrabold text-accent-strong">Kulakin</p>
        <h1 className="mt-4 text-2xl leading-snug font-bold">Tulis budget kulakan minggu ini. Notanya disusunkan, Anda yang memutuskan.</h1>
        <p className="mt-3 text-ink-muted">
          Untuk pemilik toko kelontong yang kulakan tiap minggu dengan uang terbatas. Kulakin membaca catatan stok, penjualan, dan harga supplier, lalu menghitung pesanan yang pas.
        </p>
        {penuh && (
          <p role="alert" className="mt-4 rounded border border-danger bg-danger-soft px-4 py-3 text-[15px]">
            Sudah terlalu banyak toko demo dibuat dari jaringan ini. Coba lagi dalam satu jam.
          </p>
        )}
        <form action={loginDemo} className="mt-6">
          <button className={`${primaryButton} w-full sm:w-auto sm:px-8`}>Masuk ke toko demo</button>
        </form>
        <p className="mt-3 text-sm text-ink-muted">Tanpa daftar. Setiap pengunjung mendapat toko demo sendiri. Semua data di dalamnya buatan (sintetis).</p>
      </div>
      <figure>
        <div className="border border-nota-line border-b-0 bg-nota">
          <p className="px-3 py-3 text-lg font-bold text-accent-strong">Nota pesanan</p>
          <NotaTable items={SAMPLE} qty={Object.fromEntries(SAMPLE.map((i) => [itemKey(i), i.qty]))} />
        </div>
        <figcaption className="mt-2 text-sm text-ink-muted">Contoh nota yang menunggu persetujuan pemilik toko.</figcaption>
      </figure>
    </main>
  );
}
