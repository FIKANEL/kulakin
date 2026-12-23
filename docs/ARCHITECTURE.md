# Arsitektur Kulakin

Dokumen ini ditulis supaya tim bisa menjelaskan sistem saat tanya jawab final. Baca dari atas ke bawah.

## 1. Gambaran besar

Satu repo, satu aplikasi Next.js, satu database. Frontend dan backend ada di aplikasi yang sama supaya bagian yang bisa rusak saat live demo sesedikit mungkin.

```mermaid
flowchart LR
  U[Pemilik toko<br/>browser / HP] -->|HTTPS| N[Next.js App<br/>halaman + API route]
  N -->|SQL| DB[(PostgreSQL<br/>Neon / homelab)]
  N -->|function calling| G[Google Gemini API]
  N -->|webhook HTTP + HMAC| MS[Mock Supplier API<br/>/api/mock-supplier]
  MS --> DB
```

| Lapisan | Teknologi | Kenapa |
|---|---|---|
| UI | Next.js App Router, React, Tailwind CSS, Lucide | Satu framework untuk UI + API, mudah deploy ke Vercel |
| API | Route handler Next.js (`src/app/api/**`) | Tidak perlu server terpisah |
| Agen | Loop buatan sendiri (`src/lib/agent/`) | Bisa dijelaskan baris per baris, approval gate dikontrol penuh di DB |
| LLM | Gemini via `@google/genai` (`src/lib/llm/`) | Function calling native; dibungkus agar provider bisa diganti |
| Database | PostgreSQL + Drizzle ORM + postgres.js | Skema bertipe, migrasi tercatat di `drizzle/` |
| Validasi | Zod | Semua input tool dan API dicek sebelum dipakai |
| Test | Vitest | Unit test planner + integration test alur agen di DB nyata |

## 2. Struktur folder

```
src/
  app/
    (app)/            halaman setelah login: Ringkasan, Asisten, Stok, Penjualan, Supplier, Riwayat
    masuk/            halaman login demo satu klik
    api/agent/        API agen: buat run, advance, keputusan approval
    api/mock-supplier/  mock API supplier (katalog + terima PO lewat webhook)
    actions.ts        server action: masuk (membuat toko demo), keluar, reset, uji gangguan
  db/
    schema.ts         semua tabel
    seed.ts           toko demo sintetis: dibuat saat masuk, dipulihkan saat Reset
  lib/
    agent/
      tools.ts        registry tool + kelas risiko
      runner.ts       loop agen (satu giliran model per panggilan)
      approvals.ts    keputusan manusia + idempotency
      prompt.ts       system prompt
      state.ts        bentuk data untuk UI (rencana, trace, kartu approval)
    llm/              adapter Gemini + retry/fallback
    purchase-planner.ts  penghitung pesanan (deterministik)
    store-data.ts     query stok/penjualan/supplier (dipakai UI dan tool agen)
tests/                unit + integration test
drizzle/              file migrasi SQL
```

## 3. Data (ERD ringkas)

```mermaid
erDiagram
  users ||--|| stores : memiliki
  stores ||--o{ products : menjual
  products ||--|| inventory : stok
  products ||--o{ sales : terjual
  stores ||--o{ suppliers : langganan
  suppliers ||--o{ supplier_prices : menawarkan
  products ||--o{ supplier_prices : ditawarkan
  stores ||--o{ purchase_orders : membuat
  purchase_orders ||--o{ po_items : berisi
  purchase_orders ||--o| expenses : dicatat
  agent_runs ||--o{ agent_steps : jejak
  agent_runs ||--o{ action_requests : meminta_izin
  action_requests ||--o{ purchase_orders : menghasilkan
  stores ||--o{ audit_log : tercatat
```

Catatan desain:
- **Uang disimpan sebagai integer Rupiah**, tidak ada desimal, supaya tidak ada error pembulatan.
- **`agent_steps` adalah sumber kebenaran** untuk satu run. Riwayat percakapan ke LLM dan tampilan Jejak agen sama-sama dibangun ulang dari tabel ini. Akibatnya run bisa berhenti di approval dan dilanjutkan kapan saja, bahkan di server lain.
- **Satu pengunjung, satu toko.** Tombol masuk membuat baris `stores` baru beserta produk, supplier, dan penjualannya. Semua query disaring dengan `store_id`, jadi pengunjung tidak bisa melihat, menyetujui, atau mereset toko orang lain.
- **`action_requests.idempotency_key` unik**, dan `supplier_inbox.idempotency_key` juga unik. Dua lapis pengaman supaya satu PO tidak terkirim dua kali.

## 4. Kenapa agen dijalankan per langkah

Vercel membatasi durasi satu request. Satu tugas agen bisa memanggil model 5–8 kali. Jadi browser memanggil `POST /api/agent/runs/:id/advance` berulang kali, dan setiap panggilan hanya menjalankan **satu giliran model** beserta tool-nya. Keuntungannya:
1. Tidak ada request yang panjang.
2. UI bisa menampilkan setiap langkah begitu terjadi.
3. Berhenti di approval gate cukup dengan status `awaiting_approval`, tanpa proses yang menunggu di memori.

Satu run hanya boleh dimajukan oleh satu request pada satu waktu (kolom `locked_until`), jadi buka dua tab tidak membuat agen jalan dobel.

## 5. Keamanan dan ketahanan

| Risiko | Penanganan |
|---|---|
| Agen menjalankan aksi berisiko tanpa izin | Tool kelas WRITE tidak pernah dieksekusi oleh runner. Runner hanya membuat `action_request` |
| Prompt injection di data (nama produk, catatan supplier) | Selain diberi tahu di prompt, jaminannya struktural: aksi WRITE tetap butuh klik manusia. Diuji di test skenario 8 |
| Angka uang dari LLM salah | Harga dan total dihitung ulang dari DB saat preview dan saat eksekusi. LLM tidak pernah menentukan harga |
| Agen mengajukan pesanan di atas budget atau di bawah minimum order | Ditolak di kode sebelum sampai ke pemilik. Jumlah yang diubah pemilik diperiksa dengan aturan minimum order dan kelipatan yang sama, dan mock supplier juga menolaknya (422) |
| Double-click "Setujui" | `UPDATE ... WHERE status = 'pending'` atomik, plus idempotency key di webhook supplier |
| Model lambat / error / kuota habis | Timeout 17 dtk, retry 1x, lalu model cadangan. Tiga percobaan muat dalam batas 60 dtk Vercel |
| Agen berputar terus | Batas 12 langkah dan batas token per tugas |
| Tool error | Error dikembalikan ke model sebagai hasil, bukan crash |
| Kuota LLM habis karena pengunjung publik | Maksimal 30 tugas per jam per pengunjung dan 200 per jam untuk semua |
| Webhook palsu ke mock supplier | Tanda tangan HMAC-SHA256 |

## 6. Lingkungan

| Lingkungan | DB | App |
|---|---|---|
| Development | Postgres 17 di homelab (Docker, hanya LAN) | `npm run dev` |
| Test (lokal & CI) | database `kulakin_test` terpisah / service Postgres di GitHub Actions | `npm test` |
| Production | Neon (PostgreSQL serverless) | Vercel |
