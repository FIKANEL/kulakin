# Kulakin

**Agen AI untuk belanja stok (kulakan) toko kelontong, dengan persetujuan pemilik sebelum pesanan dikirim.**

Pemilik toko cukup menulis tujuan seperti *"Siapkan belanja stok minggu ini, budget Rp 1.500.000"*. Agen menyusun rencana, membaca stok, penjualan, dan harga supplier secara otomatis, menghitung pesanan yang muat di budget dan memenuhi minimum order supplier, lalu **berhenti dan meminta persetujuan** sebelum mengirim purchase order.

> Tech League 2026, GDGoC IPB, cabang Software Development. Tema "Agentic Era: Human-AI Collaboration in the Digital Economy"
>
> **Tim Duo Trio:** M. Fikkan El Haq (ketua) dan Muhammad Rifat Fawaz, D4 Manajemen Informatika, Universitas Negeri Surabaya
>
> Demo: https://kulakin.my.id · Video: `<isi-link>`

![Halaman Asisten](docs/screenshots/asisten-approval.png)

*Diambil 30 Des 2026 dengan Gemini asli dan data demo.*

---

## Key Features

- **Asisten kulakan.** Agen memecah tujuan menjadi rencana 3–6 langkah yang tercentang sendiri, lalu mengerjakannya lewat *function calling*.
- **Nota yang menunggu persetujuan.** Pesanan tampil sebagai nota (Banyaknya, Nama barang, Harga, Jumlah). Pemilik bisa menyetujui, mengubah jumlah dulu, atau menolak. Tidak ada yang terkirim sebelum itu.
- **Hitungan yang bisa dites.** Algoritma deterministik mencoba semua kombinasi supplier, membuang yang melanggar minimum order, lalu memilih yang paling menekan penjualan hilang minggu ini, dengan lama kirim ikut dihitung. Model bahasa tidak pernah menghitung uang.
- **Pagar di kode, bukan di prompt.** Budget dibaca dari kalimat pemilik, bukan dari model. Laporan akhir selalu didahului hasil pesanan dari database.
- **Jejak agen.** Tiap langkah menulis apa yang ditemukan, misalnya "7 dari 40 barang habis dalam 3 hari". Tautan **Data mentah** membuka nama tool, input, output, dan durasinya. Keputusan pemilik ikut tercatat di Riwayat.
- **Aman dari kirim ganda.** Klaim atomik di database dan *idempotency key* di webhook, juga kalau jawaban supplier hilang di jaringan. Harga selalu dihitung ulang dari database.
- **Toko demo per pengunjung.** Setiap orang yang masuk mendapat toko sendiri, jadi uji coba satu juri tidak mengganggu juri lain.

## Tech Stack

| Komponen | Library | Versi | Lisensi |
|---|---|---|---|
| Framework web | Next.js (App Router) | 16.5.2 | MIT |
| UI | React / React DOM | 19.3.1 | MIT |
| Bahasa | TypeScript | 5.9.3 | Apache-2.0 |
| Styling | Tailwind CSS | 4.3.3 | MIT |
| Ikon | lucide-react | 1.93.0 | ISC |
| LLM SDK | @google/genai (Gemini API) | 3.11.0 | Apache-2.0 |
| ORM | drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | Apache-2.0 / MIT |
| Driver PostgreSQL | postgres (postgres.js) | 4.3.0 | Unlicense |
| Validasi | zod | 4.6.7 | MIT |
| Test | vitest | 5.1.2 | MIT |
| Database | PostgreSQL | 17 | PostgreSQL License |
| Hosting | VPS Ubuntu, Caddy (HTTPS), PM2 | 24.04, 2.6, 7.1 | Apache-2.0 (Caddy), AGPL-3.0 (PM2) |

Model default: `gemini-3.5-flash-lite` (bisa diganti lewat `GEMINI_MODEL`). Arsitektur lengkap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Alur agen: [docs/AGENT_FLOW.md](docs/AGENT_FLOW.md).

## System Prerequisites

- Node.js **24** atau lebih baru, npm 11+
- PostgreSQL **15+** (lokal atau Docker)
- API key Google Gemini ([Google AI Studio](https://aistudio.google.com/apikey))
- Git

## Environment Variables

Salin `.env.example` menjadi `.env.local`, lalu isi.

| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | Ya | Connection string PostgreSQL |
| `GEMINI_API_KEY` | Ya | API key Gemini |
| `GEMINI_MODEL` | Tidak | Default `gemini-3.5-flash-lite` |
| `GEMINI_THINKING_LEVEL` | Tidak | `LOW` (default), `MINIMAL`, `MEDIUM`, `HIGH`, atau `NONE` |
| `GEMINI_FALLBACK_MODEL` | Tidak | Default `gemini-3.1-flash-lite`. Dipakai kalau model utama gagal dua kali (misalnya kuota habis) |
| `GEMINI_FALLBACK_API_KEY` | Tidak | Key terpisah untuk model cadangan |
| `AUTH_SECRET` | Ya | String acak ≥16 karakter, untuk menandatangani cookie sesi dan webhook |
| `AGENT_MAX_STEPS` | Tidak | Batas giliran model per tugas, default 12 |
| `DEMO_LOGINS_PER_HOUR` | Tidak | Batas masuk per jam per alamat jaringan, default 20 |
| `AGENT_RUNS_PER_HOUR` | Tidak | Batas tugas agen per jam per alamat jaringan, default 30 |
| `AGENT_RUNS_PER_HOUR_TOTAL` | Tidak | Batas tugas agen per jam untuk semua pengunjung, default 200 |
| `APP_URL` | Tidak | URL publik aplikasi. Default: origin request |
| `TEST_DATABASE_URL` | Untuk test | Database terpisah khusus test. **Jangan** pakai database demo |

## Getting Started

```bash
git clone https://github.com/FIKANEL/kulakin.git
cd kulakin
npm install
cp .env.example .env.local      # lalu isi nilainya

npm run db:migrate              # buat tabel
npm run dev                     # http://localhost:3000
```

`npm run db:seed` tidak diperlukan: tombol masuk membuat toko demo sendiri. Perintah itu **mengosongkan seluruh database** dan hanya untuk pengembangan.

Perintah lain:

```bash
npm test             # unit + integration test (butuh TEST_DATABASE_URL)
npm run lint
npm run typecheck
npm run build
```

Cara deploy ke VPS: lihat [docs/DEPLOY.md](docs/DEPLOY.md).

## Usage Example

1. Buka aplikasi, klik **Masuk ke toko demo**.
2. **Ringkasan** menunjukkan perkiraan penjualan yang hilang kalau minggu ini tidak kulakan. Klik **Siapkan belanja stok**.
3. Tujuan sudah terisi: `Siapkan belanja stok minggu ini, budget Rp 1.500.000.` Klik **Kerjakan**.
4. Rencana tercentang satu per satu, dan **Jejak agen** menulis apa yang ditemukan di tiap langkah. Klik **Data mentah** untuk melihat tool yang dipanggil beserta input dan output-nya.
5. Muncul **nota pesanan**. Coba ubah **Kopi Sachet Susu jadi 0**: pesanan ke Distributor Minuman Segar jatuh di bawah minimum order, jadi tombol setuju terkunci dan alasannya tertulis. Kembalikan ke 24 untuk melanjutkan.
6. Klik **Setujui dan kirim**. Nota distempel "Terkirim" dan agen menulis laporan.
7. Buka **Riwayat** untuk melihat catatan kejadian.

Tujuan lain yang layak dicoba:
- `Uang saya cuma Rp 1.000.000. Rokok jangan dibeli dulu.`
- `Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?`
- Tolak pesanannya, atau klik **Uji gangguan** di halaman Supplier sebelum menyetujui.

## Demo Credentials

Tidak perlu username atau password. Tombol **Masuk ke toko demo** membuat satu toko baru (Toko Kelontong Bu Sari, data sintetis) khusus untuk sesi Anda. Sesi berlaku 14 hari. Toko yang lebih tua dari 21 hari dibersihkan otomatis. Batasnya 20 toko baru per jam dari satu jaringan. **Reset data demo** di Ringkasan hanya mengembalikan toko Anda sendiri.

## License & Acknowledgments

Dirilis di bawah [MIT License](LICENSE).

- Semua data toko, produk, penjualan, dan supplier adalah **data sintetis**. Tidak ada data pribadi nyata.
- Belum ada layar untuk memasukkan stok dan penjualan: data toko berasal dari `src/db/seed.ts`.
- API supplier dan WhatsApp adalah **simulasi** untuk keperluan demo.
- Dibangun dengan Next.js, Drizzle ORM, Zod, Tailwind CSS, Lucide, dan Google Gemini API. Huruf Figtree dan Sansita (SIL Open Font License 1.1) lewat Google Fonts. Gambar barang dibuat sendiri dengan kode, tanpa merek asli.
- Sebagian besar kode, pengujian, dokumentasi, dan rancangan visual ditulis dengan Claude (Anthropic) berdasarkan arahan dan keputusan tim. Rinciannya di [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md).
- Dibuat oleh tim Duo Trio untuk Tech League 2026 yang diselenggarakan oleh GDGoC IPB.
- Panduan memahami kode untuk tim: [docs/BELAJAR_KODE.md](docs/BELAJAR_KODE.md).
