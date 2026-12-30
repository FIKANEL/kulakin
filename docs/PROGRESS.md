# Progress

## 2026-12-27: pemeriksaan oleh pemeriksa terpisah
Tiga ronde pemeriksaan oleh agen Claude terpisah yang tidak ikut menulis kode dan bertugas mencari alasan menolak karya ini. Perbaikan utama: budget dibaca dari kalimat pemilik, laporan didahului catatan pesanan, lama kirim dihitung, batas pemakaian per jaringan, pemulihan kalau server mati, dan ukuran toko demo disesuaikan dengan warung kecil. Ronde 2 menambah: kalimat budget yang tidak jelas membuat agen bertanya, laporan model hanya tampil kalau cocok dengan catatan, dan penolakan bercatatan menghasilkan satu nota perbaikan.

## 2026-12-23: audit dan poles menyeluruh
**Diperbaiki**
- "Omzet 7 hari" memakai minggu terlama, dan grafik Penjualan terbalik.
- Agen mengajukan pesanan di bawah minimum order supplier. Penghitung ditulis ulang, dan aturannya kini diperiksa di kode.
- Semua pengunjung memakai satu toko. Sekarang satu toko per pengunjung (migrasi `0002`).
- Audit log selalu mencatat "mengubah lalu menyetujui" walau tidak ada yang diubah.
- Jumlah produk per supplier selalu 1, barang lambat selalu terjual 0, desimal memakai titik.
- Tiga percobaan LLM bisa melewati batas 60 detik Vercel (timeout 45 → 17 detik).
- Laporan akhir bisa menulis "menunggu persetujuan" setelah pesanan terkirim, dan langkah rencana bisa tertinggal belum tercentang.
- 30 Des: online di https://kulakin.my.id (VPS, bukan Vercel + Neon seperti rencana awal). Alur tolak, revisi, setujui diuji di versi online dengan Gemini asli.
- 30 Des: UI didesain ulang lagi dengan konsep rak warung, dan alur penuh diuji lagi dengan Gemini asli.
- UI didesain ulang dengan konsep nota kontan. Ikon dan gambar bawaan template Next.js dihapus.
- Poster, proposal, dan surat orisinalitas dibuat ulang. Tanggal mulai dikoreksi ke 17 Des, dan angka tanpa sumber dihapus.

**Terverifikasi:** typecheck, lint, 24 test, production build, alur penuh di browser dengan Gemini (desktop dan 390 px).

**Masih menunggu pemilik:** daftar sebelum 4 Jan, wawancara pemilik warung, video.

## 2026-12-17: Tahap 0 s.d. 4 (sebagian besar)
**Selesai**
- Tahap 0: keputusan dikunci (Kulakin, Vercel, Gemini), repo publik, CI.
- Tahap 1: skema DB (16 tabel) + migrasi, seed sintetis deterministik (40 produk, 4 supplier, 10 minggu penjualan), login demo satu klik, halaman Ringkasan/Stok/Penjualan/Supplier/Riwayat.
- Tahap 2: tool registry (8 tool, 4 kelas risiko), runner per langkah yang bisa di-resume, approval gate (setujui / ubah / tolak) dengan klaim atomik, mock supplier webhook (HMAC + idempotency), UI Asisten (rencana, Agent Trace, kartu approval).
- Tahap 3: 15 test otomatis lulus (skenario 1–9 + double-click + webhook + batas langkah), CI menjalankan test integrasi dengan Postgres. Uji manual dengan Gemini sungguhan: `docs/LLM_EVAL.md`.
- Tahap 4: README 9 bagian, ARCHITECTURE, AGENT_FLOW, RESEARCH (sumber data), SUBMISSION_KIT (proposal/poster/video), DEPLOY, screenshot di `docs/screenshots/`.

**Kendala**
- Gemini Flash 26–53 dtk per giliran di free tier, jadi diganti ke Flash-Lite (2–3 dtk).
- Guidebook PDF belum dilampirkan.
- Belum deploy production (butuh login Neon + Vercel oleh pemilik akun).

**Berikutnya**
- [Owner] Buat Neon + import repo ke Vercel (`docs/DEPLOY.md`), lalu smoke test dari incognito dan HP.
- [Tim] Nama tim + partner, isi bagian [ISI] di `docs/SUBMISSION_KIT.md`, daftar sebelum 4 Jan.
- [Tim] Latihan menjelaskan kode inti, desain poster, rekam video satu take.
- Tag `v1.0-submission` sebelum 6 Jan.
