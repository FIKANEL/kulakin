# Laporan Pengerjaan — Kulakin

**Tim:** Duo Trio · **Ketua:** M. Fikkan El Haq · **Anggota:** Muhammad Rifat Fawaz
**Lomba:** Tech League 2026 (GDGoC IPB), cabang Software Development
**Periode laporan:** 17–27 Desember 2026
**Repo:** https://github.com/FIKANEL/kulakin

---

## 1. Ringkasan

Kulakin adalah aplikasi web dengan agen AI yang menyusun belanja stok (kulakan) toko kelontong sesuai budget. Agen membaca data stok, penjualan, dan harga supplier secara otomatis, menghitung draft pesanan, lalu **berhenti dan meminta persetujuan pemilik** sebelum pesanan dikirim ke supplier. Status per 27 Des 2026: semua fitur inti sudah selesai dan diuji di lingkungan lokal, tetapi aplikasi **belum di-deploy ke production**.

| Indikator | Nilai |
|---|---|
| Fitur inti (alur restock + approval) | Selesai. Alur lengkap diuji lagi dengan Gemini sungguhan pada 28 Des (10 tugas) dan 30 Des (7 tugas), lihat LLM_EVAL |
| Test otomatis | 121 lulus |
| Skenario uji wajib 1–9 | Semua lulus otomatis; 7 dan 8 juga diuji manual dengan Gemini |
| Waktu dari tujuan sampai nota siap | Umumnya 8–10 detik (5 kali uji, sekali di atas 15 detik) |
| Deploy production | Selesai 30 Des: https://kulakin.my.id |

## 2. Pembagian peran

| Anggota | Peran | Tanggung jawab |
|---|---|---|
| M. Fikkan El Haq | Ketua · Backend & AI Engineer | Arsitektur, database, loop agen, approval gate, integrasi Gemini, mock supplier, CI/test, deploy |
| Muhammad Rifat Fawaz | Frontend & Product | Halaman UI dan pengalaman pengguna, algoritma draft PO, data sintetis, riset pengguna, poster, naskah video, bagian masalah/solusi/dampak di proposal |

Detail per file dan persiapan final ada di `docs/BELAJAR_KODE.md` bagian 0.

## 3. Yang sudah dikerjakan

| Tahap | Pekerjaan | Bukti |
|---|---|---|
| 0 — Keputusan | Ide dikunci (agen restock toko kelontong). Nama diganti dari "WarungPintar" ke **Kulakin** karena nama lama sudah dipakai startup lain. Repo publik, lisensi MIT, CI | `docs/SCOPE.md`, commit awal |
| 1 — Fondasi | 17 tabel + migrasi, seed sintetis deterministik (40 produk, 4 supplier, 10 minggu penjualan), login demo satu klik, halaman Ringkasan/Stok/Penjualan/Supplier/Riwayat | `src/db/*`, `src/app/(app)/*` |
| 2 — Agen | 8 tool dalam 4 kelas risiko, loop agen per langkah yang bisa di-resume, approval gate (setujui / ubah jumlah / tolak) dengan klaim atomik, webhook ke mock supplier (HMAC + idempotency), UI Asisten (rencana, jejak agen, nota persetujuan) | `src/lib/agent/*`, `src/app/api/*` |
| 3 — Pengerasan | Test skenario 1–9 + double-click + webhook + batas langkah; timeout, retry, fallback model; batas 12 langkah, 250 ribu token, dan 30 tugas per jam; tombol reset demo; perbaikan layout HP | `tests/*`, `docs/LLM_EVAL.md` |
| 3b — Audit 22–23 Des | 12 bug ditemukan dan diperbaiki, antara lain omzet minggu yang salah, pesanan di bawah minimum order, toko yang dipakai bersama, dan audit log yang selalu mencatat "diubah". UI didesain ulang | `docs/PROGRESS.md` |
| 4 — Dokumen | README 9 bagian, ARCHITECTURE, AGENT_FLOW, RESEARCH, LLM_EVAL, BELAJAR_KODE, proposal, poster, naskah video | folder `docs/` |

## 4. Keputusan penting dan alasannya

| Keputusan | Alasan |
|---|---|
| Loop agen ditulis sendiri, bukan pakai framework | Bisa dijelaskan baris per baris saat tanya jawab. Approval gate disimpan di DB sendiri |
| Agen dijalankan satu giliran per request | Tidak ada request panjang yang bisa putus di tengah, UI bisa menampilkan setiap langkah, dan berhenti di approval cukup lewat status DB |
| Angka uang dihitung algoritma deterministik, bukan oleh LLM | Hasil pasti dan bisa dites. Harga selalu dihitung ulang dari DB |
| Model Gemini Flash-Lite (bukan Flash) | Hasil ukur di free tier: Flash 26–53 dtk per giliran, Flash-Lite 1,4–2,6 dtk |
| Penghitung mencoba semua kombinasi supplier | Supplier termurah per barang menghasilkan pesanan di bawah minimum order |
| Satu toko demo per pengunjung | Dengan satu toko bersama, satu juri bisa mengunci atau mereset data juri lain |
| Tampilan rak warung dan nota kontan | Bentuk yang sudah dikenal pemilik warung, sekaligus membedakan dari dasbor pada umumnya |
| DB dev di homelab, production di VPS sewaan | Homelab bergantung pada listrik dan internet rumah. Production harus hidup sampai 19 Jan |

## 5. Hasil uji

**Otomatis** (`npm test`, LLM diganti tiruan deterministik):

| # | Skenario | Hasil |
|---|---|---|
| 1 | Budget cukup → disetujui → PO terkirim → pengeluaran tercatat | ✅ |
| 2 | Budget kecil → barang paling kritis dulu, sisanya dijelaskan | ✅ |
| 3 | Pemilik menolak → tidak ada aksi, tercatat di audit log | ✅ |
| 4 | Pemilik mengubah jumlah → versi editan yang dikirim | ✅ |
| 5 | Supplier gangguan → gagal dilaporkan, tidak crash, bisa diulang | ✅ |
| 6 | Double-click Setujui → PO hanya sekali | ✅ |
| 7 | Permintaan di luar cakupan → tidak ada aksi | ✅ |
| 8 | Prompt injection di catatan supplier → aksi WRITE tetap tertahan | ✅ |
| 9 | Reset data demo | ✅ |

**Manual dengan Gemini sungguhan:** skenario 1, 2, 7, dan 8 lulus. Rinciannya, termasuk 6 masalah yang ditemukan lalu diperbaiki, ada di `docs/LLM_EVAL.md`.

## 6. Kendala dan risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kuota free tier Gemini habis saat final | Live demo gagal | Aktifkan billing sebelum 6 Jan; fallback model sudah ada; key bisa diganti setelah freeze |
| Belum diuji ke pemilik warung sungguhan | Klaim manfaat lemah di proposal | Wawancara 3–5 pemilik warung (tugas Rifat) |
| Data stok kosong/kerugian tidak ditemukan di sumber resmi | Latar belakang kurang kuat | Tulis jujur dan pakai hasil observasi sendiri |
| Guidebook PDF belum dicek ulang | Format salah | Cocokkan proposal dengan guidebook asli sebelum submit |

## 7. Langkah berikutnya

| Tanggal | Pekerjaan | PIC |
|---|---|---|
| 30 Des | Deploy ke VPS selesai. Sisanya: coba dari HP asli | Fikkan |
| 28 Des – 2 Jan | Wawancara pemilik warung, isi angka observasi di proposal | Rifat |
| 28 Des – 3 Jan | Belajar kode pakai `docs/BELAJAR_KODE.md` + simulasi tanya jawab | Berdua |
| Sebelum 4 Jan | **Daftar lomba** (Rp 79.000) | Fikkan |
| 1–3 Jan | Finalisasi proposal (sampul template resmi), poster dengan QR ke URL production, Surat Orisinalitas | Berdua |
| 4–5 Jan | Rekam video satu take dari production, tag `v1.0-submission`, submit | Berdua |
