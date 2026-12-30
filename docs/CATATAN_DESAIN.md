# Catatan desain Kulakin

Satu halaman untuk Rifat, supaya bisa menjelaskan tampilannya tanpa membuka kode.

**Gagasannya dalam satu kalimat:** toko ditunjukkan sebagai rak warung, dan keputusan ditunjukkan sebagai nota kontan.

## Lima keputusan dan alasannya

| Yang terlihat | Alasannya |
|---|---|
| **Rak di Ringkasan.** Satu gambar berarti stok satu hari, tempat kosong berarti hari tanpa stok | Pemilik warung membaca rak setiap hari. "Tinggal 1,1 hari" lebih berguna daripada "sisa 2 pouch" |
| **Nota merah muda**, dengan kolom Banyaknya, Nama barang, Harga, Jumlah | Bentuknya sudah dikenal. Merah muda hanya untuk pesanan yang menunggu atau sudah diputuskan pemilik |
| **Total dan tombol menempel di bawah layar HP** | Nota bisa panjang. Pemilik tidak perlu menggulir sampai habis untuk memutuskan |
| **Jejak agen menulis temuan**, misalnya "7 dari 40 barang habis dalam 3 hari" | Nama tool tidak berarti buat pemilik warung. Juri tetap bisa membuka "Data mentah" |
| **Tujuh kotak di tiap barang.** Hijau stok sekarang, bergaris tambahan dari nota | Akibat mengubah jumlah langsung terlihat. Dibuat bergaris supaya terbaca juga oleh yang buta warna |

## Arti warna

Hijau untuk toko, kuning untuk langkah berikutnya, biru untuk keputusan, merah muda untuk nota, merah untuk yang gagal atau habis.

## Huruf dan gambar

- **Figtree** untuk teks dan angka, karena lebar angkanya sama sehingga harga sejajar. **Sansita** untuk judul, karena mirip tulisan papan toko. Keduanya berlisensi SIL OFL 1.1.
- Gambar barang dibuat sendiri dengan SVG di `src/components/product-art.tsx`, tanpa merek asli. Ikon menu dari Lucide.

## Yang sengaja tidak dilakukan

- Tidak ada animasi yang menunda tombol. Gerak di bawah 0,5 detik dan mati kalau pengguna memilih *reduce motion*.
- Tidak ada ikon kilau "AI". Yang ditunjukkan adalah apa yang dikerjakan agen.

## Batasnya, jawab jujur kalau ditanya

- Rancangan ini dikerjakan dengan Claude, arahnya dipilih dan disetujui tim. Ini tercatat di `docs/AI_USAGE_LOG.md`.
- Belum diuji ke pemilik warung.
- Sudah dicek di Chrome ukuran HP dan laptop. Belum dicek di Safari, Firefox, dan pembaca layar.
- Di HP, halaman masih melebar kalau diperbesar 150% ke atas.
