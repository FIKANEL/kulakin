# Bahan submit: proposal, poster, video

Semua isi di sini diambil dari produk yang benar-benar sudah dibangun. Proposal ada di `docs/lomba/`. Poster dan surat ada di folder `SUBMIT_TechLeague2026` milik tim. Bagian bertanda **[ISI]** harus dilengkapi tim.

---

## A. Proposal teknis

Sudah jadi: `docs/lomba/SoftDev_DuoTrio_MFikkanElHaq_Proposal.docx` dan `.pdf` (9 halaman isi, 1 halaman pustaka, 4 halaman lampiran). Yang masih perlu tim:
- **[ISI]** Ganti sampul dengan template resmi kalau panitia menyediakan.
- **[ISI]** Kalau wawancara pemilik warung jadi, tambahkan hasilnya di B.1 sebagai observasi tim, bukan statistik nasional.
- Pastikan program studi Rifat di sampul benar.

---

## B. Poster (1080×1350 px, ≤5 MB)

Konsep mengikuti tampilan aplikasi: rak warung dan nota kontan berisi hasil hitungan agen yang sebenarnya. Huruf Figtree dan Sansita. QR harus diganti ke URL aplikasi setelah deploy.

---

## C. Naskah video demo (2:35, satu take, ≥720p)

Persiapan: reset data demo, pastikan tidak ada supplier yang sedang diuji gangguan, zoom browser 110%, rekam dari URL production.

| Waktu | Layar | Narasi |
|---|---|---|
| 0:00–0:15 | Teks di layar | "Pemilik warung menyusun belanja stok dari ingatan. Akibatnya barang laku kosong dan modal mengendap di barang lambat. Kulakin membantu menyusunnya, dan pemilik tetap memutuskan." |
| 0:15–0:35 | Masuk ke toko demo, lalu Ringkasan | "Saya masuk ke toko demo. Kalau minggu ini tidak kulakan, penjualan yang hilang kira-kira dua koma enam juta. Yang paling cepat habis minyak goreng dan air mineral." |
| 0:35–1:30 | Klik Siapkan belanja stok, Kerjakan. Rencana tercentang, lalu di Jejak agen klik **Data mentah** pada "Membaca stok" dan "Menghitung pesanan" supaya nama tool, input, dan output terlihat | "Saya minta: siapkan belanja minggu ini, budget satu setengah juta. Agen memecahnya jadi rencana, lalu memanggil tool: cek stok, analisis penjualan empat minggu, bandingkan harga empat supplier, lalu menghitung pesanan. Hitungannya algoritma, bukan tebakan model: semua kombinasi supplier dicoba, dan yang di bawah minimum order dibuang. Setiap input dan output terlihat di sini." |
| 1:30–2:05 | Nota: baca alasan (boleh diganti, sudah diuji 28 Des: tolak dengan catatan "minyak goreng cukup 6", lalu setujui nota barunya), ubah **Kopi Sachet Susu jadi 0** sampai peringatan minimum order muncul, kembalikan ke 24, Setujui | "Sebelum uang keluar, agen berhenti dan minta izin. Ini alasannya dan totalnya. Kalau saya kurangi terlalu banyak, nota memberi tahu minimum order supplier belum tercapai. Saya kembalikan, lalu setujui." |
| 2:05–2:25 | Stempel Terkirim, laporan agen, lalu Riwayat | "Pesanan dikirim lewat webhook ke supplier simulasi, pengeluaran tercatat, dan setiap keputusan ada di Riwayat." |
| 2:25–2:35 | Teks penutup | "Kulakin. [URL demo]" |

Cadangan kalau model lambat saat rekam: jeda bicara sebentar. Jangan dipotong, karena video wajib satu take.
