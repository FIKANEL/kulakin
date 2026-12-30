import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loginDemo } from "@/app/actions";
import { NotaTable, itemKey, type NotaItem } from "@/components/nota";
import { ProductArt } from "@/components/product-art";
import { wallButton } from "@/components/ui";

const SAMPLE: NotaItem[] = [
  { productId: 1, productName: "Beras Premium 5 kg", unit: "karung", supplierId: 1, supplierName: "Toko Grosir Makmur Jaya", qty: 6, packSize: 1, unitCost: 70650, minOrder: 500000, leadTimeDays: 2 },
  { productId: 2, productName: "Minyak Goreng 2 L", unit: "pouch", supplierId: 1, supplierName: "Toko Grosir Makmur Jaya", qty: 12, packSize: 6, unitCost: 33950, minOrder: 500000, leadTimeDays: 2 },
];

// The shelves behind the nota: [name, unit, on the shelf]. Decoration only, so no cigarettes here.
const SHELVES: [string, string, 0 | 1][][] = [
  [["Minyak Goreng", "pouch", 1], ["Air Mineral", "botol", 1], ["Kopi", "renteng", 0], ["Galon", "galon", 1], ["Mi Instan Goreng", "bungkus", 1], ["Penyedap", "renteng", 1], ["Beras", "karung", 0], ["Roti", "bungkus", 1], ["Teh", "kotak", 1]],
  [["Telur", "kg", 1], ["Susu Kental", "renteng", 1], ["Deterjen", "bungkus", 1], ["Gula", "bungkus", 0], ["Kecap", "botol", 1], ["Sampo", "renteng", 1], ["Sarden", "kaleng", 1], ["Air Mineral", "botol", 0], ["Minyak Goreng", "pouch", 1]],
  [["Beras", "karung", 1], ["Air Mineral", "botol", 0], ["Mi Instan Kuah", "bungkus", 1], ["Minyak Goreng", "pouch", 1], ["Kopi", "renteng", 1], ["Telur", "kg", 0], ["Gula", "bungkus", 1], ["Galon", "galon", 1], ["Sabun", "pcs", 1]],
  [["Kecap", "botol", 1], ["Biskuit", "kaleng", 1], ["Roti", "bungkus", 0], ["Sampo", "renteng", 1], ["Beras", "karung", 1], ["Deterjen", "bungkus", 1], ["Kopi", "renteng", 1], ["Mi Instan Goreng", "bungkus", 1], ["Telur", "kg", 1]],
];

export default async function LoginPage({ searchParams }: PageProps<"/masuk">) {
  const { penuh } = await searchParams;
  if (await getSession()) redirect("/");
  return (
    <main className="on-wall flex min-h-screen flex-col overflow-hidden bg-wall text-white">
      <div className="awning shrink-0" aria-hidden />
      <div className="mx-auto grid w-full max-w-7xl flex-1 lg:grid-cols-[minmax(0,33rem)_minmax(0,1fr)] lg:gap-14 lg:px-8">
        <div className="self-center px-4 pt-6 pb-8 md:px-8 lg:px-0 lg:py-10">
          <p className="font-display text-[2.1rem] leading-none text-tag">Kulakin</p>
          <h1 className="mt-4 font-display text-[min(2.15rem,9.2vw)] leading-[1.1] sm:text-5xl lg:text-[3.2rem]">Tulis budget kulakan minggu ini. Notanya disusunkan, Anda yang memutuskan.</h1>
          <p className="mt-4 text-lg leading-normal text-wall-text">
            Untuk pemilik toko kelontong yang kulakan tiap minggu dengan uang terbatas. Kulakin membaca catatan stok, penjualan, dan harga supplier, lalu menghitung pesanan yang pas.
          </p>
          {penuh && (
            <p role="alert" className="mt-5 rounded-lg border-4 border-danger bg-surface px-4 py-3 font-semibold text-ink">
              Sudah terlalu banyak toko demo dibuat dari jaringan ini. Coba lagi dalam satu jam.
            </p>
          )}
          <form action={loginDemo} className="mt-6">
            <button className={`${wallButton} w-full text-xl sm:w-auto sm:px-10`}>Masuk ke toko demo</button>
          </form>
          <p className="mt-3 text-[15px] text-wall-text">Tanpa daftar. Setiap pengunjung mendapat toko demo sendiri. Semua data di dalamnya buatan (sintetis).</p>
        </div>

        <div className="relative pb-10 lg:-mr-[50vw] lg:pt-2">
          <div aria-hidden>
            {SHELVES.map((row, i) => (
              <div key={i} className={i > 1 ? "hidden lg:block" : ""}>
                <div className="grid grid-cols-9 gap-2 px-3 pt-5 text-[#86bfb0] lg:w-[72rem] lg:gap-5 lg:px-6 lg:pt-8">
                  {row.map(([name, unit, here], j) => (
                    <ProductArt key={j} name={name} unit={unit} fill={here} className="mx-auto w-full max-w-[6.5rem]" />
                  ))}
                </div>
                <div className="h-4 border-b-[5px] border-shelf-edge bg-shelf lg:h-6 lg:border-b-8" />
              </div>
            ))}
          </div>
          <figure className="relative mx-4 -mt-6 max-w-[30rem] -rotate-1 sm:mx-auto lg:absolute lg:bottom-10 lg:left-2 lg:mx-0 lg:mt-0 lg:w-[24rem] xl:left-24 xl:w-[31rem] lg:-rotate-2">
            <div className="nota-edge bg-nota text-ink shadow-[0_18px_40px_-14px_rgb(4_40_33/0.75)]">
              <p className="px-3 pt-4 pb-2.5 font-display text-[1.75rem] leading-tight text-accent-strong">Nota pesanan</p>
              <NotaTable items={SAMPLE} qty={Object.fromEntries(SAMPLE.map((i) => [itemKey(i), i.qty]))} />
              <figcaption className="px-3 py-2.5 text-[15px]">Contoh nota yang menunggu persetujuan pemilik toko.</figcaption>
            </div>
          </figure>
        </div>
      </div>
    </main>
  );
}
