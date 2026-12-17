# Kulakin

**Agen AI untuk belanja stok (kulakan) toko kelontong, dengan persetujuan pemilik sebelum pesanan dikirim.**

Pemilik toko cukup menulis tujuan seperti *"Siapkan belanja stok minggu ini, budget Rp 1.500.000"*. Agen menyusun rencana, membaca stok, penjualan, dan harga supplier secara otomatis, menghitung pesanan paling optimal terhadap budget, lalu **berhenti dan meminta persetujuan** sebelum mengirim purchase order ke supplier.

> Tech League 2026 — GDGoC IPB · Cabang Software Development · Tema "Agentic Era: Human-AI Collaboration in the Digital Economy"
>
> **Tim Duo Trio** — M. Fikkan El Haq (ketua) & Muhammad Rifat Fawaz · D4 Manajemen Informatika, Universitas Negeri Surabaya
>
> Demo: `https://<isi-url-vercel>` · Video: `<isi-link>`

![Halaman Asisten](docs/screenshots/asisten-approval.png)

---

## Key Features

- **Asisten kulakan (agen AI)** — menerima tujuan tingkat tinggi, memecahnya jadi rencana 3–6 langkah yang tampil sebagai checklist hidup, lalu mengeksekusi langkah satu per satu lewat *function calling*.
- **Tool calling nyata** — query database (stok, penjualan 4–10 minggu, harga 4 supplier), algoritma draft PO deterministik, webhook HTTP bertanda tangan HMAC ke API supplier, dan notifikasi WhatsApp (simulasi).
- **Approval gate (human-in-the-loop)** — aksi yang mengirim pesanan, memakai uang, atau menghubungi pihak luar tidak pernah dijalankan otomatis. Pemilik bisa menyetujui, **mengubah jumlah lalu menyetujui**, atau menolak dengan alasan.
- **Agent Trace** — setiap tool call bisa dibuka: input, output, durasi, kelas risiko, dan keputusan manusia.
- **Aman untuk uang** — harga dan total selalu dihitung ulang dari database (bukan dari LLM), idempotency mencegah PO terkirim dua kali, dan semua keputusan masuk audit log.
- **Dasbor toko** — ringkasan, stok (habis/menipis/aman/berlebih), tren penjualan, perbandingan harga supplier, riwayat aksi.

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
| Hosting | Vercel (app), Neon (database) | — | layanan |

Model default: `gemini-3.5-flash-lite` (bisa diganti lewat `GEMINI_MODEL`). Arsitektur lengkap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Alur agen: [docs/AGENT_FLOW.md](docs/AGENT_FLOW.md).

## System Prerequisites

- Node.js **24** atau lebih baru, npm 11+
- PostgreSQL **15+** (lokal, Docker, atau Neon)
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
| `APP_URL` | Tidak | URL publik aplikasi. Default: origin request |
| `TEST_DATABASE_URL` | Untuk test | Database terpisah khusus test. **Jangan** pakai database demo |

## Getting Started

```bash
git clone https://github.com/FIKANEL/kulakin.git
cd kulakin
npm install
cp .env.example .env.local      # lalu isi nilainya

npm run db:migrate              # buat tabel
npm run db:seed                 # isi data demo sintetis
npm run dev                     # http://localhost:3000
```

Perintah lain:

```bash
npm test             # unit + integration test (butuh TEST_DATABASE_URL)
npm run lint
npm run typecheck
npm run build
```

Deploy ke Vercel + Neon: lihat [docs/DEPLOY.md](docs/DEPLOY.md).

## Usage Example

1. Buka aplikasi, klik **Masuk sebagai akun demo**.
2. Di **Ringkasan**, lihat produk yang stoknya kritis.
3. Buka **Asisten**, tulis: `Siapkan belanja stok minggu ini, budget Rp 1.500.000`.
4. Perhatikan panel **Rencana** terisi, dan **Agent Trace** menampilkan `get_inventory`, `get_sales_summary`, `get_supplier_prices`, `draft_purchase_order`.
5. Muncul **kartu persetujuan** berisi alasan agen, daftar barang per supplier, dan total. Ubah jumlah satu barang kalau mau.
6. Klik **Setujui**. Pesanan dikirim lewat webhook ke mock supplier, pengeluaran tercatat, dan agen menutup dengan ringkasan.
7. Cek **Riwayat Aksi** untuk audit log.

Contoh tujuan lain:
- `Budget saya cuma Rp 400.000, apa yang paling penting dibeli dulu?`
- `Barang apa yang lambat laku dan sebaiknya tidak dibeli dulu?`
- Coba tolak pesanan, atau aktifkan **Simulasikan gangguan webhook** di halaman Supplier untuk melihat penanganan error.

## Demo Credentials

Tidak perlu username atau password. Klik **Masuk sebagai akun demo** di halaman login.

- Akun: Bu Sari (akun demo), `demo@kulakin.app`
- Toko: Toko Kelontong Bu Sari (data sintetis)
- Tombol **Reset data demo** di halaman Ringkasan mengembalikan semua data ke kondisi awal.

## License & Acknowledgments

Dirilis di bawah [MIT License](LICENSE).

- Semua data toko, produk, penjualan, dan supplier adalah **data sintetis**. Tidak ada data pribadi nyata.
- API supplier dan WhatsApp adalah **simulasi** untuk keperluan demo.
- Dibangun dengan Next.js, Drizzle ORM, Zod, Tailwind CSS, Lucide, dan Google Gemini API.
- Pemakaian alat AI selama pengembangan dideklarasikan di [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md).
- Dibuat oleh tim Duo Trio untuk Tech League 2026 yang diselenggarakan oleh GDGoC IPB.
- Panduan memahami kode untuk tim: [docs/BELAJAR_KODE.md](docs/BELAJAR_KODE.md).
