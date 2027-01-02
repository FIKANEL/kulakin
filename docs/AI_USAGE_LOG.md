# AI Usage Log

Deklarasi pemakaian AI selama pengembangan (untuk Surat Orisinalitas & pitch deck).

| Tanggal | Alat | Dipakai untuk |
|---|---|---|
| 2026-12-17 | Claude (Anthropic) | Review rencana lomba, keputusan Tahap 0, scaffold repo, penulisan SCOPE.md, CI, struktur docs |
| 2026-12-17 | Claude (Anthropic) | Menulis kode Tahap 1–3 (skema DB, seed, halaman, loop agen, approval gate, mock supplier, UI Asisten), test otomatis, dokumentasi (README, ARCHITECTURE, AGENT_FLOW, LLM_EVAL, SUBMISSION_KIT), riset sumber data latar belakang, benchmark model Gemini |
| 2026-12-17 | Claude (Anthropic) | Pembagian peran, panduan belajar kode (BELAJAR_KODE.md), laporan pengerjaan, draf proposal (.docx/.pdf), poster, draf deklarasi orisinalitas |
| 2026-12-22 s.d. 23 | Claude (Anthropic) | Audit dan perbaikan bug, penulisan ulang penghitung pesanan, toko per pengunjung, desain ulang antarmuka, test tambahan, poster, revisi proposal dan surat, pengecekan ulang sumber berita |
| 2026-12-27 | Claude (Anthropic) | Pemeriksaan oleh beberapa agen Claude terpisah (fungsi, agen, keamanan, juri, dokumen), perbaikan temuannya, test tambahan, revisi proposal, poster, dan surat, bahan latihan tanya jawab |
| 2026-12-28 | Claude (Anthropic) | Uji dengan Gemini asli lewat browser, perbaikan tiga bug yang ditemukan, tangkapan layar, pembaruan proposal dan poster |
| 2026-12-30 | Claude (Anthropic) | Rancangan visual baru untuk semua layar (rak warung, nota, gambar barang), poster baru, uji ulang dengan Gemini asli, perbaikan label dan tulisan di nota, tangkapan layar, pembaruan proposal dan dokumen. Arah desain dipilih dan disetujui M. Fikkan El Haq |
| 2027-01-01 s.d. 02 | Claude (Anthropic) | Deploy ke VPS, review pull request #1 dari Muhammad Rifat Fawaz, perbaikan pembacaan angka berakhiran ",00" dan batas waktu koneksi, uji ulang |
| 2026-12-17 | Google Gemini (dalam produk) | Model yang menjalankan agen Kulakin (bagian dari produk, bukan alat pengembangan) |

Catatan untuk tim: sebelum final, pastikan setiap anggota bisa menjelaskan `src/lib/agent/runner.ts`, `approvals.ts`, `tools.ts`, dan `purchase-planner.ts` (penguasaan teknis dinilai 25%).
