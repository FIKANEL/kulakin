# SCOPE — Kulakin

> Tech League 2026 (GDGoC IPB) · Software Development · Tema: "Agentic Era: Human-AI Collaboration in the Digital Economy"

## Satu target pelanggan utama
Pemilik toko kelontong skala mikro yang belanja stok (kulakan) mingguan ke grosir/supplier,
mencatat stok & keuangan secara manual, dan sering kehabisan barang laku atau kelebihan stok barang lambat.

## Masalah
Keputusan restock diambil dari ingatan, bukan data. Waktu habis untuk cek stok, membandingkan harga supplier,
dan menyusun pesanan. Akibatnya penjualan hilang (stok kosong) dan modal mengendap di barang lambat.
Data pendukung: lihat `docs/RESEARCH.md` (diisi di Tahap 4, tidak boleh mengarang angka).

## Fitur (in scope)
1. **Asisten Kulakan (agen inti)** — terima tujuan tingkat tinggi ("siapkan belanja minggu ini, budget Rp 1.500.000"),
   susun rencana, jalankan tool baca otomatis, hasilkan draft Purchase Order optimal terhadap budget.
2. **Approval gate** — aksi tulis/eksternal/uang (kirim PO, catat pengeluaran) wajib disetujui manusia:
   setujui / ubah jumlah lalu setujui / tolak + alasan.
3. **Agent Trace & Riwayat Aksi** — rencana, tiap tool call (input, output, durasi), dan keputusan manusia terlihat dan tersimpan di audit log.
4. **Data toko** — halaman Ringkasan, Stok, Penjualan, Supplier (data sintetis).
5. **Reset data demo** — kembalikan ke kondisi seed (untuk juri & maintenance pasca-freeze).

## Alur inti (harus sempurna untuk demo)
1. User memberi tujuan restock + budget.
2. Agen menampilkan rencana (checklist hidup).
3. Agen menjalankan tool READ: `get_inventory`, `get_sales_summary`, `get_supplier_prices`.
4. Agen menjalankan tool COMPUTE: `draft_purchase_order` (prioritas barang cepat laku & hampir habis).
5. Agen meminta `submit_purchase_order` → **ditahan** sebagai `action_request` berstatus `pending`; run berhenti di `awaiting_approval`.
6. User menyetujui (boleh edit jumlah) → run dilanjutkan → PO dikirim ke mock supplier (webhook) → pengeluaran tercatat.
7. Semua jejak tampil di Agent Trace dan tersimpan di `audit_log`.

## Keputusan teknis (terkunci 17 Des 2026)
| Keputusan | Pilihan |
|---|---|
| Nama produk | Kulakin (bukan "WarungPintar" — sudah dipakai startup lain) |
| Framework | Next.js 16 (App Router) + TypeScript |
| LLM | Google Gemini via `@google/genai`, dibungkus di `src/lib/llm/` |
| DB | PostgreSQL (Neon) + Drizzle ORM |
| Deploy | Vercel |
| Eksekusi agen | Per langkah, state di DB, bisa di-resume (aman dari batas durasi function & dipakai juga untuk approval gate) |
| Kuota LLM | Dev pakai free tier; billing diaktifkan sebelum final + fallback provider via env var |

## Out of scope
- Kirim WhatsApp sungguhan (notifikasi = mock webhook, log di UI).
- Integrasi supplier/grosir nyata (pakai mock supplier API internal).
- Pembayaran nyata, multi-toko, multi-user selain akun demo.
- Fitur "turunkan harga" & "rekap untung kirim ke WA" hanya dikerjakan kalau alur inti sudah stabil (stretch goal).
- Aplikasi mobile native.
