# Progress

## 2026-12-17 — Tahap 0 s.d. 4 (sebagian besar)
**Selesai**
- Tahap 0: keputusan dikunci (Kulakin, Vercel, Gemini), repo publik, CI.
- Tahap 1: skema DB (16 tabel) + migrasi, seed sintetis deterministik (40 produk, 4 supplier, 10 minggu penjualan), login demo satu klik, halaman Ringkasan/Stok/Penjualan/Supplier/Riwayat.
- Tahap 2: tool registry (8 tool, 4 kelas risiko), runner per langkah yang bisa di-resume, approval gate (setujui / ubah / tolak) dengan klaim atomik, mock supplier webhook (HMAC + idempotency), UI Asisten (rencana, Agent Trace, kartu approval).
- Tahap 3: 15 test otomatis lulus (skenario 1–9 + double-click + webhook + batas langkah), CI menjalankan test integrasi dengan Postgres. Uji manual dengan Gemini sungguhan: `docs/LLM_EVAL.md`.
- Tahap 4: README 9 bagian, ARCHITECTURE, AGENT_FLOW, RESEARCH (sumber data), SUBMISSION_KIT (proposal/poster/video), DEPLOY, screenshot di `docs/screenshots/`.

**Kendala**
- Gemini Flash 25–75 dtk per giliran di free tier, jadi diganti ke Flash-Lite (2–3 dtk).
- Guidebook PDF belum dilampirkan.
- Belum deploy production (butuh login Neon + Vercel oleh pemilik akun).

**Berikutnya**
- [Owner] Buat Neon + import repo ke Vercel (`docs/DEPLOY.md`), lalu smoke test dari incognito dan HP.
- [Owner] Rotasi API key Gemini (key sempat ditempel di chat).
- [Tim] Nama tim + partner, isi bagian [ISI] di `docs/SUBMISSION_KIT.md`, daftar sebelum 4 Jan.
- [Tim] Latihan menjelaskan kode inti, desain poster, rekam video satu take.
- Tag `v1.0-submission` sebelum 6 Jan.
