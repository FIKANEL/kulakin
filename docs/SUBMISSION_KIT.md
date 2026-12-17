# Bahan submit: proposal, poster, video

Semua isi di sini diambil dari produk yang benar-benar sudah dibangun. File jadi ada di `docs/lomba/`. Bagian bertanda **[ISI]** harus dilengkapi tim.

---

## A. Proposal teknis (kerangka A–I, maks 10 halaman isi)

Format: TNR 12 (judul 14), spasi 1,5, *justified*, margin kiri 4 cm dan lainnya 3 cm, A4. Istilah asing *dimiringkan*. Nama file: `SoftDev_DuoTrio_MFikkanElHaq_Proposal.pdf`.

**A. Sampul** — template resmi. Judul: *Kulakin: Agen AI Kolaboratif untuk Pengadaan Stok Toko Kelontong dengan Persetujuan Pemilik*.

**B. Latar belakang**
- Satu target pelanggan utama: pemilik toko kelontong skala mikro yang belanja stok mingguan ke grosir/supplier dan mencatat stok secara manual.
- Data (lihat `docs/RESEARCH.md`): 30,2 juta UMKM non-pertanian dengan 99,70% mikro [1]; ±3,9 juta warung kelontong dan jumlahnya menyusut [3]; 80% pelaku usaha mencatat keuangan dan stok secara manual [4]; kanal tradisional ±76% transaksi kebutuhan sehari-hari [5].
- Masalah: keputusan belanja stok diambil dari ingatan. Akibatnya barang laku kosong (penjualan hilang) dan barang lambat menumpuk (modal mengendap). Waktu habis untuk cek stok dan membandingkan harga.
- Batasan: data sintetis, supplier dan WhatsApp disimulasikan, satu toko demo.

**C. Solusi**
- Bentuk: aplikasi web responsif.
- Fitur: (1) Asisten kulakan, (2) Approval gate dengan edit jumlah, (3) Agent Trace + audit log, (4) Dasbor stok/penjualan/supplier, (5) Reset data demo.
- Keunggulan dibanding:
  | Solusi | Kekurangan | Kulakin |
  |---|---|---|
  | Catatan manual | Tidak ada analisa, lambat | Analisa otomatis dari data penjualan |
  | Aplikasi kasir/POS biasa | Mencatat, tetapi tidak menyusun pesanan | Menyusun pesanan optimal terhadap budget |
  | *Chatbot* biasa | Hanya menjawab, tidak bertindak, rawan salah angka | Memanggil *tool* nyata, angka dari algoritma deterministik, aksi lewat persetujuan |
- Pembagian peran: agen mengerjakan pekerjaan rutin (mengumpulkan data, menghitung, menyusun draft). Manusia memegang keputusan yang berisiko (uang keluar, menghubungi supplier).

**D. Rancangan teknis**
- Diagram arsitektur dan ERD: `docs/ARCHITECTURE.md` (export Mermaid ke PNG).
- Alur pengguna dan agen: diagram *sequence* di `docs/AGENT_FLOW.md`.
- Spesifikasi AI: Google Gemini (`gemini-3.5-flash-lite`) dengan *function calling* native. 8 *tool* dalam 4 kelas risiko (META/READ/COMPUTE/WRITE). Batas 12 langkah dan 250 ribu token per tugas. *Timeout* 45 detik dengan *retry* dan *fallback*.
- *Tech stack* + versi + lisensi: tabel di README.

**E. Rencana pengerjaan**
| Anggota | Peran |
|---|---|
| M. Fikkan El Haq (ketua) | Backend & AI Engineer: arsitektur, database, loop agen, approval gate, integrasi Gemini, deploy |
| Muhammad Rifat Fawaz | Frontend & Product: UI/UX, algoritma draft PO, data sintetis, riset pengguna, poster, video |

Jadwal: Tahap 0–5 (16 Des 2026 – 5 Jan 2027), lihat `docs/PROGRESS.md`.

**F. Dampak & keberlanjutan**
Metrik yang bisa diukur (tulis sebagai target, bukan hasil):
- Waktu menyusun PO mingguan: dari [ISI hasil observasi] menit menjadi < 5 menit.
- Kejadian stok kosong barang laku per bulan.
- Nilai stok barang lambat (modal mengendap). Sudah dihitung otomatis di dasbor.

Roadmap pasca lomba: input penjualan dari foto nota (OCR), integrasi WhatsApp Business resmi, katalog grosir nyata, mode banyak toko, saran harga jual.

**G. Kesimpulan & saran** — batasan jujur: supplier dan WhatsApp masih simulasi, data sintetis, belum diuji ke pemilik warung sungguhan, kualitas penalaran bergantung pada model LLM (dimitigasi karena angka dihitung algoritma).

**H. Daftar pustaka** — `docs/RESEARCH.md`, maksimal 1 halaman.

**I. Lampiran** (maks 5 halaman) — 3–6 *screenshot* dari `docs/screenshots/`, ERD, potongan kode ≤10 baris (Courier New 10 pt). Kandidat potongan kode yang paling menjelaskan approval gate:

```ts
// Atomic claim: only one click can move it out of "pending"
const [claimed] = await db.update(s.actionRequests)
  .set({ status: d.decision === "approve" ? "approved" : "rejected",
         decidedBy: userId, decidedAt: new Date(), finalArgs })
  .where(and(eq(s.actionRequests.id, requestId),
             eq(s.actionRequests.status, "pending")))
  .returning();
if (!claimed) return { ok: false, alreadyDecided: true };
```

Deklarasi: seluruh kode dibuat selama periode lomba (repo dimulai 17 Des 2026, terlihat di riwayat commit).

---

## B. Poster (1080×1350 px, JPG/PNG ≤5 MB)

- **Judul:** Kulakin
- **Tagline:** Belanja stok warung disusun AI, diputuskan pemilik.
- **Identitas:** Tim Duo Trio · M. Fikkan El Haq & Muhammad Rifat Fawaz · D4 Manajemen Informatika UNESA
- **3 fitur:**
  1. Beri tujuan dan budget, agen menyusun rencana dan menghitung pesanan dari data stok, penjualan, dan harga supplier.
  2. Tidak ada uang keluar tanpa izin. Setujui, ubah jumlah, atau tolak.
  3. Setiap langkah agen terlihat di Agent Trace dan tercatat di audit log.
- **Diagram ringkas:** Pemilik → Agen (Rencana → Baca data → Hitung draft) → **Persetujuan** → Kirim PO ke supplier → Catat pengeluaran.
- **Visual UI:** `docs/screenshots/asisten-approval.png` (kartu approval + trace).
- **QR:** ke URL demo. Login satu klik, jadi bisa dibuka tanpa akun.
- Gaya: warna flat sesuai aplikasi (krem `#f6f4ef`, hijau `#2d6a4f`), tanpa gradient, tanpa emoji.

---

## C. Naskah video demo (target 2:30, satu take, ≥720p)

Persiapan: reset data demo, matikan simulasi gangguan, zoom browser 110%, rekam dari URL production.

| Waktu | Layar | Narasi |
|---|---|---|
| 0:00–0:15 | Teks di layar | "Pemilik warung menyusun belanja stok dari ingatan. Akibatnya barang laku kosong dan modal mengendap di barang lambat. Kulakin membantu menyusunnya, dan pemilik tetap memutuskan." |
| 0:15–0:35 | Login demo, lalu Ringkasan | "Masuk dengan akun demo. Ada beberapa produk yang stoknya kritis, misalnya beras dan minyak goreng." |
| 0:35–1:30 | Asisten: ketik tujuan, rencana muncul, buka 2–3 baris trace | "Saya minta: siapkan belanja minggu ini, budget satu setengah juta. Agen memecahnya jadi rencana, lalu memanggil tool: cek stok, analisa penjualan empat minggu, bandingkan harga empat supplier, dan menghitung draft pesanan. Setiap input dan output terlihat di sini." |
| 1:30–2:05 | Kartu approval: baca alasan, ubah satu jumlah, Setujui | "Sebelum uang keluar, agen berhenti dan minta izin. Ini alasannya dan totalnya. Saya kurangi satu barang, totalnya ikut berubah, lalu setujui." |
| 2:05–2:25 | Trace: keputusan + submit, hasil akhir, lalu Riwayat Aksi | "Pesanan dikirim lewat webhook ke supplier, pengeluaran tercatat, dan semuanya masuk audit log." |
| 2:25–2:35 | Teks penutup | "Kulakin. [URL demo]" |

Cadangan kalau model lambat saat rekam: jeda bicara sebentar. Jangan dipotong, karena video wajib satu take.
