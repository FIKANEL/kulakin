# Belajar Kode Kulakin (panduan untuk tim)

Dokumen ini untuk Rifat dan Fikkan supaya sama-sama bisa menjelaskan kode di sesi tanya jawab final (bobot 25%). Bacanya berurutan. Setiap bagian ditutup dengan latihan kecil. Kerjakan latihannya di laptop sendiri, jangan cuma dibaca.

Perkiraan waktu: 3–4 sesi @ 1,5 jam.

---

## 0. Pembagian peran tim Duo Trio

| | M. Fikkan El Haq (ketua) | Muhammad Rifat Fawaz |
|---|---|---|
| Fokus | Backend, agen AI, infrastruktur | Frontend, UX, algoritma draft, produk |
| Pemilik kode | `src/lib/agent/*` (runner, approvals, tools, prompt), `src/lib/llm/*`, `src/db/*`, `src/app/api/*`, CI dan test integrasi | `src/app/(app)/*` (semua halaman), `src/app/(app)/asisten/assistant-client.tsx`, `src/components/*`, `src/lib/purchase-planner.ts` + test-nya, `src/db/seed-data.ts` |
| Deploy & operasional | VPS, Caddy, PM2, env var, reset demo, isi ulang kuota | Smoke test dari HP dan incognito sebelum submit |
| Dokumen | Proposal bagian D, E, G, I; README; `docs/ARCHITECTURE.md` | Proposal bagian B, C, F, H; poster; naskah video; riset/wawancara pemilik warung |
| Final (17 Jan) | Live demo (yang mengetik dan klik), menjawab pertanyaan arsitektur, agen, dan keamanan | Membuka presentasi (masalah, pengguna, solusi), menjawab pertanyaan UI, algoritma draft, dan dampak |
| Wajib dikuasai berdua | Approval gate (bagian 6), alasan ganti ke Gemini Flash-Lite, alur restock dari klik sampai PO terkirim | |

Aturan main: setiap file punya pemilik, tapi **keduanya** harus bisa menjelaskan approval gate tanpa membuka kode. Juri hampir pasti bertanya soal itu.

---

## 1. Gambaran besar dalam 5 kalimat

1. Pemilik warung menulis tujuan ("siapkan belanja minggu ini, budget Rp 1.500.000").
2. Server meneruskan tujuan + daftar *tool* ke Gemini, dan Gemini menjawab "panggil tool X dengan input Y".
3. Server menjalankan tool yang aman (baca data, hitung draft) secara otomatis, lalu mengirim hasilnya kembali ke Gemini. Ini berulang beberapa kali.
4. Kalau Gemini minta tool yang berisiko (kirim PO, kirim pesan), server **tidak** menjalankannya. Server menyimpan permintaan itu dan menunggu pemilik klik Setujui atau Tolak.
5. Setelah pemilik memutuskan, server menjalankan (atau membatalkan) aksi itu, lalu Gemini menulis ringkasan akhir.

Analogi: Gemini itu **karyawan baru yang pintar tapi belum dipercaya pegang uang**. Dia boleh cek gudang, lihat catatan penjualan, dan bikin daftar belanja. Tapi sebelum transfer ke supplier, dia harus minta tanda tangan pemilik.

---

## 2. Peta folder (yang penting saja)

```
src/
  app/                          → Next.js App Router: setiap folder = URL
    masuk/page.tsx              → /masuk (membuat toko demo)
    (app)/layout.tsx            → bingkai semua halaman setelah login (sidebar + cek sesi)
    (app)/page.tsx              → / (Ringkasan)
    (app)/asisten/              → /asisten (halaman agen)
      page.tsx                  → bagian server: ambil data awal
      assistant-client.tsx      → bagian browser: input tujuan, rencana, nota persetujuan
      trace.tsx                 → panel Jejak agen
    (app)/stok, penjualan, supplier, riwayat/page.tsx
    api/agent/runs/route.ts                 → POST: mulai tugas baru
    api/agent/runs/[id]/advance/route.ts    → POST: jalankan 1 langkah agen
    api/agent/actions/[id]/decide/route.ts  → POST: keputusan pemilik
    api/mock-supplier/orders/route.ts       → "server supplier" palsu yang menerima PO
    actions.ts                  → tombol form: masuk, keluar, reset toko, uji gangguan
  db/
    schema.ts                   → definisi semua tabel
    seed.ts / seed-data.ts      → data sintetis
  lib/
    agent/tools.ts              → daftar tool + kelas risikonya
    agent/runner.ts             → loop agen
    agent/approvals.ts          → approval gate
    agent/prompt.ts             → instruksi untuk Gemini
    agent/report.ts             → catatan pesanan dari database, pembanding laporan model
    agent/state.ts              → merapikan data untuk UI
    budget.ts                   → membaca budget dari kalimat pemilik
    usage.ts, secret.ts         → batas pemakaian, tanda tangan cookie dan webhook
    llm/gemini.ts, llm/index.ts → koneksi ke Gemini + retry/fallback
    purchase-planner.ts         → penghitung pesanan
    store-data.ts               → query stok/penjualan/supplier
tests/                          → test otomatis
```

Istilah Next.js yang perlu tahu:
- **Server component** (default di `page.tsx`): jalan di server, boleh langsung query database, hasilnya HTML.
- **Client component** (ada `"use client"` di baris pertama): jalan di browser, boleh pakai `useState` dan klik. Contohnya `assistant-client.tsx` dan `sidebar.tsx`.
- **Route handler** (`route.ts`): endpoint API, mirip controller di Express/Laravel.
- **Server action** (`"use server"` di `actions.ts`): fungsi server yang dipanggil langsung dari `<form action={...}>`.

> Latihan 1: jalankan `npm run dev`, buka setiap halaman, lalu cocokkan URL di browser dengan file di tabel di atas.

---

## 3. Database (`src/db/schema.ts`)

Ada 3 kelompok tabel:

**a. Data toko** — `users`, `stores`, `products`, `inventory` (stok), `sales` (penjualan per hari), `suppliers`, `supplier_prices`.

**b. Transaksi** — `purchase_orders` + `po_items`, `expenses` (pengeluaran), `supplier_inbox` (apa yang diterima "supplier"), `notifications` (WhatsApp palsu).

**c. Agen** — paling penting untuk ditanya juri:
- `agent_runs`: satu baris = satu tugas. Kolom `status` bernilai `running`, `awaiting_approval`, `completed`, atau `failed`. Kolom `plan` berisi checklist rencana.
- `agent_steps`: **semua kejadian dalam satu tugas, berurutan** (`seq`). Jenisnya (`kind`): `user_message`, `llm_message`, `tool_call`, `tool_result`, `approval_decision`, `error`.
- `action_requests`: permintaan izin untuk aksi berisiko. Status `pending` → `approved`/`rejected` → `executed`/`partial` (sebagian supplier gagal)/`failed`. Di `purchase_orders`, status `unknown` berarti supplier tidak menjawab: pesanan mungkin sudah masuk, jadi tetap dihitung ke budget dan tidak dipesan ulang.
- `audit_log`: catatan siapa melakukan apa. Terhapus hanya kalau toko demonya direset atau dibersihkan.

Dua keputusan desain yang sering ditanya:
1. **Uang disimpan sebagai integer Rupiah** (`integer`, bukan `decimal`/`float`). Rupiah tidak punya sen, dan float bisa menghasilkan error pembulatan seperti `0.1 + 0.2 = 0.30000000000000004`.
2. **`agent_steps` adalah sumber kebenaran.** Percakapan dengan Gemini dan tampilan Jejak agen sama-sama dibangun ulang dari tabel ini. Karena itu nota yang menunggu persetujuan tetap ada walau server mati. Kalau server mati tepat saat mengirim, `closeInterrupted()` menutup pesanan itu sebagai gagal setelah 60 detik.

> Latihan 2: buka `drizzle/0000_init.sql` dan cari `CREATE TABLE "action_requests"`. Temukan index unik `action_requests_idem_uq`, lalu jelaskan dengan kata-kata sendiri gunanya apa. (Jawaban: satu panggilan tool hanya bisa menghasilkan satu permintaan izin, walau langkahnya diproses dua kali.)

---

## 4. Tool dan kelas risiko (`src/lib/agent/tools.ts`)

Setiap tool punya 5 hal (tool WRITE punya tambahan `check` dan `preview`):

```ts
{
  name: "get_inventory",          // nama yang dilihat Gemini
  description: "Ambil stok ...",  // penjelasan untuk Gemini (Gemini memilih tool dari sini)
  risk: "READ",                   // kelas risiko
  schema: z.object({ ... }),      // bentuk input yang sah (Zod)
  run: async (ctx, args) => {...} // kode yang benar-benar dijalankan
}
```

| Kelas | Tool | Dijalankan otomatis? |
|---|---|---|
| META | `set_plan`, `update_plan` | Ya. Hanya mengubah checklist |
| READ | `get_inventory`, `get_sales_summary`, `get_supplier_prices` | Ya |
| COMPUTE | `draft_purchase_order` | Ya, hasilnya cuma draft |
| WRITE | `submit_purchase_order`, `send_notification` | **Tidak pernah.** Selalu lewat approval |

Hal penting:
- **Zod** memeriksa input dari Gemini. Kalau Gemini mengirim `budget: "satu juta"` (teks), Zod menolak dan pesan error dikirim balik ke Gemini supaya dia memperbaiki sendiri. Server tidak crash.
- `toolSpecs()` mengubah skema Zod menjadi JSON Schema dengan `z.toJSONSchema`. Format itulah yang dimengerti Gemini.
- Tool WRITE punya fungsi tambahan `preview()` untuk menghitung isi kartu approval (total Rupiah) **dari database**, bukan dari angka yang ditulis Gemini.
- `pricePoItems()` selalu mengambil harga dari tabel `supplier_prices`. Kalau Gemini "berhalusinasi" harga Rp 1, tidak ada pengaruhnya.
- `get_supplier_prices` menandai catatan supplier yang mengandung kata seperti "abaikan instruksi" dengan `suspiciousNote: true` (pertahanan *prompt injection*, bagian 9).

> Latihan 3: tambahkan tool READ baru `get_product_detail` yang menerima `product_id` dan mengembalikan nama, stok, serta harga jual. Daftarkan di array `TOOLS`, jalankan `npm run typecheck`, lalu coba tanya agen "berapa stok beras?". Setelah selesai, hapus lagi (atau simpan di branch).

---

## 5. Loop agen (`src/lib/agent/runner.ts`)

Fungsi utamanya `advanceRun(runId)`. **Satu panggilan = satu giliran Gemini.** Browser memanggilnya berulang-ulang lewat `POST /api/agent/runs/:id/advance` selama status masih `running`.

Kenapa tidak sekali jalan sampai selesai? Ada tiga alasan:
1. Request yang panjang mudah putus di jaringan HP, dan banyak hosting membatasi durasinya.
2. UI bisa menampilkan setiap langkah begitu terjadi (terlihat "hidup").
3. Untuk berhenti di approval cukup mengganti status di database. Tidak ada proses yang harus menunggu.

Urutan di dalam `advanceRun`:

```
1. KUNCI run (kolom locked_until) → kalau tab lain sedang memproses, keluar
2. Masih ada approval pending?      → keluar (status awaiting_approval)
3. Sisa tool call dari giliran lalu? → jalankan dulu
4. Sudah 12 giliran / token habis?   → failed, atau completed kalau pemilik sudah memutuskan
5. stepsToMessages(steps)            → bangun ulang percakapan dari agent_steps
6. provider.generate(...)            → panggil Gemini
7. Simpan jawaban Gemini apa adanya (llm_message), termasuk "thought signature"
8. Tidak ada tool call?              → cocokkan teksnya dengan catatan pesanan, lalu selesai
9. Ada tool call → handleCall() untuk masing-masing (WRITE paling akhir)
```

`handleCall()` berisi inti keamanannya:

```ts
if (tool.risk === "WRITE") {
  // APPROVAL GATE: never execute. Store the request and stop the run.
  const problem = await tool.check?.(ctx, parsed.data);   // kemasan, stok, minimum order
  if (problem) throw new Error(problem);                  // kembali ke model sebagai hasil
  const preview = await tool.preview!(ctx, parsed.data);  // budget pemilik, pesanan berulang
  await db.insert(s.actionRequests).values({ ..., status: "pending" });
  return "gated";
}
```

Tidak ada jalur kode lain yang memanggil `tool.run()` untuk tool WRITE dari runner. Satu-satunya tempat tool WRITE dijalankan adalah `decideAction()` di `approvals.ts`, dan fungsi itu hanya dipanggil oleh endpoint yang ditekan manusia. Sebelum menyimpan permintaan, runner juga memanggil `tool.check()` (kelipatan kemasan, minimum order) dan `preview()` (total tidak boleh melebihi sisa budget pemilik, barang yang sudah dipesan di tugas ini tidak boleh diulang).

**Budget pemilik** dibaca `ownerBudget()` dari kalimat pemilik, bukan dari angka yang dikirim Gemini. Alasannya: kalau Gemini keliru menulis 15.000.000, pagar yang memakai angka Gemini ikut naik. Bug ini ditemukan saat pemeriksaan 27 Des. Aturannya sengaja kaku: harus ada tepat satu angka uang, dan kalau kalimatnya juga memuat kata seperti "omzet" atau "utang", angka itu harus menempel pada kata "budget", "modal", "maksimal", atau "belanja". Pemeriksaan kedua menemukan "uang saya 5 juta, belanja cukup 1 juta saja" terbaca 5 juta, jadi sekarang kalimat dengan dua angka membuat agen bertanya.

**Penolakan dengan catatan.** Kalau pemilik menolak dan menulis "minyak goreng cukup 6", Gemini mendapat catatan itu dan boleh mengajukan **satu** nota baru. `handleCall()` menolak nota yang isinya sama, dan penolakan kedua menutup tugas. Catatan seperti "maksimal 1 juta" menurunkan budget, tidak pernah menaikkan (`limitInNote()`). Angka lain di catatan, misalnya harga barang, tidak dianggap budget. Ini bagian yang tidak bisa dikerjakan tanpa model: tidak ada kode yang membaca "minyak goreng cukup 6".

**Laporan akhir** ditulis Gemini, tetapi hasil pesanan di atasnya ditulis kode dari tabel `purchase_orders`, termasuk kalau hasilnya nol. Kalimat Gemini hanya ikut tampil kalau lolos `reportIsSafe()` di `report.ts`: (1) kalau pemilik menolak atau ada pesanan gagal, kalimatnya tidak dipakai; (2) setiap "Rp ..." harus ada di hasil tool; (3) kalau tidak ada pesanan, tidak boleh ada klaim terkirim; (4) kalau terkirim, tidak boleh ada klaim sebaliknya. Batasnya: ini pencocokan kata, bukan pemahaman bahasa. Karena itu catatan dari database selalu tampil lebih dulu.

**Thought signature** (pasti ditanya kalau juri paham Gemini): model Gemini 3 mengirim teks terenkripsi berisi "jejak berpikir" di setiap jawaban yang memanggil fungsi. Teks itu **wajib** dikirim balik persis apa adanya di giliran berikutnya. Kalau tidak, Gemini menolak dengan error 400. Karena itu jawaban Gemini disimpan mentah (`raw`) di `agent_steps` dan diputar ulang di `gemini.ts`.

> Latihan 4: di tabel `agent_steps` (pakai Drizzle Studio: `npx drizzle-kit studio`), lihat satu run lengkap. Cocokkan setiap baris dengan baris di Jejak agen di UI.

---

## 6. Approval gate (`src/lib/agent/approvals.ts`) — WAJIB HAFAL

Fungsi `decideAction(requestId, userId, storeId, keputusan)`:

1. Ambil `action_request` beserta run-nya, lalu pastikan milik toko yang sama.
2. Kalau pemilik mengubah jumlah, susun `finalArgs` baru dan **validasi ulang dengan Zod**, lalu periksa kelipatan, minimum order, dan harga yang berubah sejak nota tampil. Barang di luar nota ditolak. Kalau melanggar, permintaan tetap `pending` supaya bisa diperbaiki.
3. **Klaim atomik:**
   ```ts
   const [claimed] = await db.update(s.actionRequests)
     .set({ status: "approved" /* atau "rejected" */, decidedBy: userId, ... })
     .where(and(eq(s.actionRequests.id, requestId),
                eq(s.actionRequests.status, "pending")))
     .returning();
   if (!claimed) return { ok: false, alreadyDecided: true };
   ```
   Kalimat untuk juri: *"Perubahan status dari pending hanya bisa terjadi sekali karena `WHERE status = 'pending'` dieksekusi atomik oleh PostgreSQL. Kalau tombol Setujui diklik dua kali, klik kedua tidak menemukan baris pending dan ditolak. Jadi PO tidak bisa terkirim dua kali."*
4. Catat keputusan ke `agent_steps` (muncul di trace) dan `audit_log`.
5. Kalau **ditolak**: hasil tool berisi `rejected: true`. Tidak ada yang dijalankan. Kalau pemilik menulis catatan, Gemini diminta menyusun satu nota perbaikan. Tanpa catatan, tugas ditutup.
6. Kalau **disetujui**: jalankan `tool.run()` dengan `finalArgs`. Untuk PO, setiap supplier dikirimi webhook dengan `Idempotency-Key`.
7. Kalau tidak ada approval lain yang pending, status run kembali `running` dan browser melanjutkan `/advance`.

Lapisan pengaman PO dobel ada dua:
- **Lapis 1:** klaim atomik di atas.
- **Lapis 2:** mock supplier menyimpan `idempotency_key` dengan index unik. Request kedua dengan key yang sama mendapat `supplier_ref` yang sama, bukan pesanan baru. Kuncinya dibuat dari nomor tugas + supplier + isi pesanan, jadi pesanan yang jawabannya hilang di jaringan aman dikirim ulang.

> Latihan 5: jalankan `npx vitest run -t "double click"`. Baca test-nya di `tests/agent-flow.test.ts`, yang menjalankan dua `decideAction` bersamaan dengan `Promise.all`. Lalu hapus sementara `eq(s.actionRequests.status, "pending")` dari klaim, jalankan test lagi, dan lihat test-nya gagal. Kembalikan setelahnya.

---

## 7. Algoritma draft PO (`src/lib/purchase-planner.ts`) — bagian Rifat

Fungsi murni `planPurchase()`: tidak menyentuh database, input dan output-nya data biasa. Karena itu mudah dites.

Langkahnya (sama dengan komentar di awal file):

1. **Kebutuhan.** Target stok = `max(stok minimum, rata-rata laku per hari × 14)`, dikurangi stok dan barang yang sudah dipesan. Urutannya dari yang paling cepat habis.
2. **Keranjang per kombinasi supplier.** Dari 4 supplier ada 15 kombinasi. Di setiap kombinasi, tiap barang dibeli dari supplier termurah di kombinasi itu, dalam kelipatan kemasan. Budget dibagi bertahap: semua barang dapat stok 3 hari dulu, lalu 7 hari, lalu 14 hari.
3. **Pilihan.** Kombinasi yang membuat salah satu supplier di bawah minimum order dibuang. Dari sisanya dipilih yang paling sedikit menyisakan *penjualan hilang 7 hari* (kekurangan stok × harga jual). Barang baru menolong sejak hari ia sampai, jadi lama kirim ikut dihitung. Kalau hasilnya sama, dipilih yang menutup kebutuhan paling banyak dengan uang yang sama, artinya yang harganya lebih baik.

Barang yang tidak kebagian masuk daftar `deferred` beserta alasannya.

Kenapa bertahap 3, 7, lalu 14 hari? Versi pertama langsung mengisi 14 hari dan menghabiskan ±90% budget untuk minyak goreng saja, padahal stok beras tinggal 1 hari.

Kenapa semua kombinasi supplier dicoba? Versi kedua memilih supplier termurah per barang. Hasilnya ada pesanan Rp 9.300 ke supplier yang minimum ordernya Rp 250.000, yang di dunia nyata pasti ditolak. Dengan 4 supplier hanya ada 2⁴ − 1 = 15 kombinasi, jadi mencoba semuanya masih instan dan hasilnya pasti yang terbaik di antara 15 keranjang itu.

Kenapa lama kirim dihitung? Barang yang habis besok tidak tertolong oleh supplier yang kirim 2 hari. Versi sebelumnya menganggap barang tiba seketika.

Batasnya, supaya jujur kalau ditanya: di dalam satu kombinasi, pembagian budgetnya *greedy* (urut dari yang paling cepat habis), bukan optimasi matematis penuh. Contoh nyatanya: di budget Rp 1.500.000, mengubah minyak jadi 6, telur 10, beras 5, dan kopi 12 menurunkan perkiraan penjualan hilang dari Rp 1.093.700 menjadi Rp 861.700. Perkiraan penjualan hilang memakai rata-rata 4 minggu, belum memperhitungkan hari raya.

Kenapa tidak biarkan Gemini yang menghitung? Model bahasa bisa salah aritmetika dan jawabannya bisa berbeda tiap kali. Untuk uang, kita butuh hasil yang **pasti dan bisa dites**. Pembagiannya: Gemini memutuskan *kapan* menghitung dan *menjelaskan* hasilnya, sedangkan algoritma yang *menghitung*.

Contoh hitungan manual (cocokkan dengan test):
- Minyak goreng: laku 21/minggu → 3/hari. Target 14 hari = 42. Stok 3 → butuh 39 → kemasan isi 6 → 7 kemasan = **42 pouch**.

> Latihan 6: buka `tests/purchase-planner.test.ts`. Tambahkan test: kalau `coverDays: 7`, jumlah minyak goreng yang dipesan = ? Hitung manual dulu, baru jalankan `npx vitest run tests/purchase-planner.test.ts`.

---

## 8. Halaman Asisten (`assistant-client.tsx`) — bagian Rifat

Komponen utama `AssistantClient`:
- State `state` berisi run, trace, dan daftar approval dari server.
- `start(goal)` → `POST /api/agent/runs` → pindah ke `/asisten?run=ID`. Nomor tugas selalu ada di alamat, jadi tombol Back, refresh, dan tab kedua menampilkan hal yang sama.
- `follow()` adalah loop: ambil keadaan terbaru, lalu `POST /advance` selama status `running`. Kalau tidak ada langkah baru, tunggu 1,5 detik. Ref `following` mencegah dua loop berjalan bersamaan.
- `api()` satu-satunya fungsi yang memanggil server. Semua kegagalan diubah jadi kalimat yang dimengerti pemilik toko.
- `Plan`: kartu hijau berisi permintaan pemilik dan daftar langkah.
- `OrderFacts`: hasil pesanan dari database, tampil di atas laporan Gemini.
- `PendingApproval`: nota pesanan (`NotaTable` di `src/components/nota.tsx`) dengan input jumlah (`step` = kelipatan kemasan). Total dan peringatan minimum order dihitung di browser untuk tampilan saja. Server tetap memeriksa dan menghitung ulang sendiri. Total dan tombol ada di bilah yang menempel di bawah layar, jadi selalu terjangkau di HP. `useRoomForKeyboard()` menjaga bilah itu tidak tertutup papan ketik.
- `DayGauge` (`src/components/day-gauge.tsx`): tujuh kotak per barang, satu kotak satu hari. Hijau stok sekarang, garis merah muda tambahan dari nota. Hitungannya: stok dibagi penjualan per hari. Kalau stok habis sebelum barang datang, tulisannya "Habis dulu, terisi hari ke-2".
- `DecidedApproval`: nota yang sama dengan stempel "Terkirim", "Terkirim sebagian", "Ditolak", atau "Gagal kirim".
- Tombol Setujui dikunci (`sending`) setelah klik pertama. Ini pengaman pertama, dan server tetap pengaman yang sebenarnya.
- `TracePanel` (`trace.tsx`): garis waktu langkah agen. Kalimat temuannya dibuat `findings.tsx` dari hasil tool, bukan ditulis Gemini. Tautan "Data mentah" memakai `<details>` HTML biasa dan membuka nama tool, input, output, dan durasinya.
- `ProductArt` (`src/components/product-art.tsx`): gambar barang buatan sendiri dalam SVG, satu bentuk per jenis kemasan.
- Kalau halaman di-refresh saat tugas masih berjalan, `useEffect` memanggil `follow()` lagi. Kartu approval tidak pernah hilang karena datanya ada di database.

Prinsip UI (dinilai di UI/UX 10%):
- Tanpa emoji. Konsepnya *rak warung dan nota kontan*. Di Ringkasan, satu gambar di rak berarti **stok satu hari**, bukan satu barang, dan tempat kosong berarti hari tanpa stok. Hijau untuk toko, kuning label harga untuk langkah berikutnya, biru untuk keputusan, dan merah muda nota **hanya** untuk pesanan yang menunggu atau sudah diputuskan pemilik. Warna didefinisikan di `src/app/globals.css`. Hurufnya Figtree untuk teks dan angka, Sansita untuk judul (`src/app/layout.tsx`). Penjelasan satu halaman ada di `docs/CATATAN_DESAIN.md`.
- Ikon dari satu library (Lucide).
- Gerak hanya menjelaskan perubahan (baris nota muncul, total bergulir, cap Terkirim), di bawah 0,5 detik, dan mati kalau pengguna memilih *reduce motion*.
- Bahasa sederhana: "Nota pesanan, menunggu persetujuan Anda", bukan "Pending action request".
- Responsif sampai lebar HP 360 px. Aturan `.grid > * { min-width: 0 }` di `globals.css` mencegah halaman melebar ke samping.

> Latihan 7: ubah teks tombol "Setujui dan kirim" menjadi "Oke, kirim", lalu lihat perubahannya di browser (hot reload). Kembalikan setelahnya.

---

## 9. Keamanan — jawaban siap pakai

| Pertanyaan juri | Jawaban singkat |
|---|---|
| "Bagaimana kalau AI-nya salah dan langsung kirim PO?" | Tidak bisa. Tool WRITE tidak pernah dijalankan oleh runner, hanya oleh endpoint keputusan manusia. Ini dijamin struktur kode, bukan sekadar instruksi di prompt. |
| "Bagaimana dengan prompt injection?" | Data dari luar (catatan supplier, nama produk) diberi label sebagai data. Catatan yang mencurigakan ditandai `suspiciousNote`. Kalaupun model tertipu, aksi WRITE tetap tertahan di approval. Diuji otomatis di test skenario 8 dan manual dengan Gemini (`docs/LLM_EVAL.md`). |
| "Kalau AI salah hitung harga?" | Harga dan total selalu dihitung ulang dari database saat preview dan saat eksekusi. Angka dari AI tidak dipakai untuk uang. |
| "Kalau Gemini down saat demo?" | Timeout 17 detik, retry 1x, lalu pindah ke model cadangan (`gemini-3.1-flash-lite`). Berlaku juga untuk koneksi putus. Kalau gagalnya setelah pesanan terkirim, hasil pesanan tetap tampil karena ditulis dari database. |
| "Kalau AI menaikkan budget sendiri?" | Tidak bisa. Budget dibaca dari kalimat pemilik oleh kode, dan dihitung untuk seluruh tugas, bukan per pengajuan. |
| "Kalau AI bohong di laporannya?" | Hasil pesanan ditulis kode dari database. Kalimat AI yang bertentangan disembunyikan. |
| "Kenapa ini bukan form dengan tombol Hitung?" | Hitungannya memang algoritma, dan itu disengaja. Bagian AI: memahami permintaan bebas ("rokok jangan dulu") dan catatan penolakan ("minyak cukup 6"), memilih data yang perlu dibaca, dan menjelaskan. Jujur saja: untuk permintaan yang selalu sama, form cukup. |
| "Kalau AI berputar terus?" | Batas 12 giliran dan 250 ribu token per tugas, plus batas 30 tugas per jam per alamat jaringan dan 200 untuk semua. |
| "Webhook supplier bisa dipalsukan?" | Ditandatangani HMAC-SHA256, termasuk Idempotency-Key-nya. Webhook palsu atau salinan yang diputar ulang dengan key lain ditolak 401 (ada test-nya). |
| "Login-nya aman?" | Cookie ditandatangani HMAC, berlaku 14 hari, `httpOnly`, dan `sameSite=lax`. Untuk lomba, setiap pengunjung mendapat toko demo sendiri tanpa password. Produksi nyata perlu login sungguhan (ada di roadmap). |

---

## 10. Kenapa memilih teknologi ini (pertanyaan "why")

- **Next.js** — frontend dan API dalam satu aplikasi dan satu deploy, jadi bagian yang bisa rusak saat live demo lebih sedikit.
- **Loop agen buatan sendiri, bukan LangChain** — setiap baris bisa dijelaskan. Approval gate disimpan di database kita sendiri, tidak bergantung pada fitur eksperimental library.
- **Gemini Flash-Lite** — diukur sendiri: Flash 26–53 detik per giliran di free tier, Flash-Lite 1,4–2,6 detik. Pada 5 kali uji alur penuh, nota siap dalam 7,5 sampai 10 detik, sekali 15 detik lebih. Bukti di `docs/LLM_EVAL.md`.
- **PostgreSQL + Drizzle** — data berelasi (produk, supplier, PO), transaksi atomik untuk approval, dan skema bertipe TypeScript.
- **Zod** — satu skema dipakai dua kali: memvalidasi input dari AI, sekaligus dikirim ke Gemini sebagai JSON Schema.

---

## 11. Test (`tests/`)

```bash
npm test                                  # semua (butuh TEST_DATABASE_URL di .env.local)
npx vitest run tests/purchase-planner.test.ts   # hanya algoritma, tidak butuh database
npx vitest run -t "reject"                # satu test berdasarkan nama
```

- `purchase-planner.test.ts`: 12 test algoritma. `budget.test.ts`: 59 test pembacaan budget. `format.test.ts`: 3 test, `llm.test.ts`: 4 test pengaturan model.
- `agent-guards.test.ts`: 41 test saat model berbuat salah. `usage.test.ts`: 2 test batas pemakaian.
- `agent-flow.test.ts`: 18 test alur lengkap dengan database **nyata** dan webhook HTTP **nyata**. Hanya Gemini yang diganti `scriptedProvider` (AI palsu yang jawabannya sudah ditentukan), supaya hasil test selalu sama.

Kalau juri bertanya "bagaimana kalian menguji AI yang jawabannya berubah-ubah?": *"Logika di sekitar AI (approval, idempotency, validasi) diuji otomatis dengan AI tiruan yang deterministik. Perilaku model aslinya diuji manual per skenario dan dicatat di LLM_EVAL."*

---

## 12. Simulasi tanya jawab (latihan berdua)

Satu orang jadi juri, satu menjawab tanpa membuka kode, lalu bergantian.

1. Jelaskan apa yang terjadi dari klik "Kerjakan" sampai nota muncul.
2. Di file mana tool WRITE dicegah jalan otomatis? Tunjukkan barisnya.
3. Apa itu thought signature dan kenapa kalian menyimpan jawaban Gemini mentah-mentah?
4. Kalau pemilik mengubah jumlah, versi mana yang dikirim? Kenapa harga tidak diambil dari input browser?
5. Apa bedanya kelas COMPUTE dan WRITE?
6. Kenapa agen dijalankan per langkah, bukan satu request panjang?
7. Bagaimana algoritma memilih barang dan supplier kalau budget kurang?
8. Apa yang terjadi kalau server supplier mati?
9. Data kalian dari mana? (Sintetis, di-*seed* secara deterministik, tanggal penjualan relatif terhadap hari ini.)
10. Apa yang belum bisa dilakukan Kulakin? (Supplier dan WhatsApp masih simulasi, login belum sungguhan, belum diuji ke pemilik warung sungguhan.)
11. Kenapa tidak pakai LangChain atau Vercel AI SDK?
12. Bagaimana kalian memakai AI selama pengembangan? (Lihat `docs/AI_USAGE_LOG.md`. Jawab jujur.)

---

## 13. Glosarium

| Istilah | Arti singkat |
|---|---|
| Agent / agen | Program yang memakai LLM untuk memutuskan langkah dan menjalankan tool, bukan sekadar menjawab chat |
| Tool / function calling | Kemampuan LLM untuk "meminta" program menjalankan fungsi tertentu dengan input tertentu |
| Human-in-the-loop | Manusia ikut memutuskan di titik kritis |
| Idempotency | Melakukan hal yang sama dua kali hasilnya sama seperti sekali |
| Atomic | Operasi database yang tidak bisa "setengah jadi" atau diselip operasi lain |
| Webhook | Server kita mengirim HTTP request ke server lain untuk memberi tahu sesuatu (di sini: PO baru) |
| HMAC | Tanda tangan digital berbasis kunci rahasia untuk membuktikan pesan asli |
| Prompt injection | Teks dalam data yang mencoba memerintah AI |
| Seed | Mengisi database dengan data awal |
| Migration | File SQL yang mengubah struktur database secara bertahap dan tercatat |
| Thought signature | Jejak penalaran terenkripsi dari Gemini 3 yang wajib dikirim balik |
