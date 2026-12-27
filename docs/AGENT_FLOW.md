# Alur Agen Kulakin

## 1. Tiga syarat lomba dan di mana letaknya di kode

| Syarat | Implementasi | File |
|---|---|---|
| Tool calling / action execution | 8 tool: query DB, hitung draft, webhook HTTP ke supplier, simpan notifikasi | `src/lib/agent/tools.ts` |
| Reasoning & task decomposition | Model diminta (lewat prompt) memanggil `set_plan` dulu dengan 3–6 langkah, lalu mengerjakan dan menandai tiap langkah dengan `update_plan` | `src/lib/agent/prompt.ts`, `tools.ts` |
| Human-in-the-loop | Tool kelas WRITE berubah jadi `action_request` dan run berhenti di `awaiting_approval` | `src/lib/agent/runner.ts`, `approvals.ts` |

## 2. Kelas risiko tool

| Kelas | Tool | Perlakuan |
|---|---|---|
| META | `set_plan`, `update_plan` | Otomatis. Hanya mengubah checklist rencana yang terlihat |
| READ | `get_inventory`, `get_sales_summary`, `get_supplier_prices` | Otomatis |
| COMPUTE | `draft_purchase_order` | Otomatis, hasilnya hanya draft |
| WRITE | `submit_purchase_order`, `send_notification` | **Wajib persetujuan pemilik** |

## 3. Alur inti: restock dengan budget

```mermaid
sequenceDiagram
  actor P as Pemilik toko
  participant UI as Halaman Asisten
  participant R as Runner
  participant M as Gemini
  participant T as Tools
  participant S as Mock Supplier

  P->>UI: "Siapkan belanja stok minggu ini, budget Rp 1.500.000"
  UI->>R: POST /runs (buat run + simpan tujuan)
  loop satu giliran per request /advance
    R->>M: riwayat langkah + daftar tool
    M-->>R: panggil tool
    R->>T: jalankan READ/COMPUTE
    T-->>R: hasil (disimpan di agent_steps)
    R-->>UI: state terbaru (rencana + trace)
  end
  M-->>R: submit_purchase_order(items, alasan)
  R->>R: cek budget + minimum order, simpan "pending"
  R-->>UI: status awaiting_approval + nota persetujuan
  P->>UI: ubah jumlah (opsional) lalu Setujui
  UI->>R: POST /actions/:id/decide
  R->>T: jalankan submit_purchase_order (harga dihitung ulang dari DB)
  T->>S: webhook + Idempotency-Key + tanda tangan HMAC
  S-->>T: supplier_ref
  T->>T: catat pengeluaran + audit log
  UI->>R: /advance (resume)
  R->>M: hasil aksi
  M-->>R: ringkasan akhir untuk pemilik
```

## 4. Satu giliran model (fungsi `advanceRun`)

1. Kunci run (`locked_until`) supaya hanya satu request yang memajukan run.
2. Kalau masih ada approval `pending`, langsung berhenti.
3. Cek batas: maksimal 12 giliran model dan 250 ribu token per tugas.
4. Bangun ulang percakapan dari `agent_steps` (`stepsToMessages`).
5. Panggil model. Simpan jawabannya apa adanya, termasuk *thought signature* Gemini, supaya bisa dikirim balik di giliran berikutnya.
6. Tidak ada tool call berarti selesai, dan teksnya jadi ringkasan akhir.
7. Ada tool call: jalankan tool otomatis dulu, tool WRITE terakhir. Input divalidasi Zod. Input salah atau tool error dikembalikan ke model sebagai hasil supaya model bisa memperbaiki.
8. Ada WRITE berarti periksa dulu di kode: kelipatan kemasan, stok supplier, minimum order, budget pemilik, barang yang sudah dipesan di tugas ini, dan penolakan sebelumnya (paling banyak satu nota perbaikan, dan hanya kalau pemilik menulis catatan). Lolos: buat `action_request` dan set status `awaiting_approval`. Hanya satu permintaan boleh menunggu.
9. Layar selalu menampilkan catatan pesanan yang ditulis kode, termasuk "Tidak ada pesanan yang dikirim". Jawaban penutup model hanya ikut tampil kalau `reportIsSafe()` (`report.ts`) tidak menemukan yang bertentangan. Kalau pemilik menolak atau ada pesanan yang gagal, hanya catatan kode yang tampil.
10. Batas langkah atau model mati setelah pemilik memutuskan tetap ditutup dengan catatan pesanan, bukan pesan error.

## 5. Keputusan manusia (fungsi `decideAction`)

1. Validasi ulang argumen akhir (termasuk jumlah yang diedit pemilik) dengan Zod, lalu periksa kelipatan, minimum order, dan apakah harga berubah sejak nota ditampilkan. Kalau melanggar, permintaan tetap `pending` dan pemilik diberi tahu kurangnya berapa.
2. **Klaim atomik**: `UPDATE action_requests SET status=... WHERE id=? AND status='pending'`. Kalau dua klik datang bersamaan, hanya satu yang berhasil.
3. Catat keputusan di `agent_steps` (muncul di jejak agen) dan di `audit_log`.
4. Kalau ditolak, tidak ada yang dieksekusi. Dengan catatan, agen boleh mengajukan satu nota perbaikan yang isinya harus berbeda. Tanpa catatan, atau ditolak lagi, tugas ditutup.
5. Kalau disetujui, tool dijalankan dengan versi akhir. Hasilnya (berhasil atau gagal per supplier) disimpan.
6. Kalau tidak ada lagi approval yang menunggu, run kembali `running` dan browser melanjutkan `/advance`.

## 6. Cara agen menghitung draft PO

Agen tidak menghitung angka sendiri. Ia memanggil `draft_purchase_order`, yang menjalankan `planPurchase()`:

1. **Kebutuhan.** Target stok = `max(stok minimum, rata-rata laku per hari × 14)`, dikurangi stok dan barang yang sudah dipesan. Urutannya dari yang paling cepat habis.
2. **Keranjang per kombinasi supplier.** Dari 4 supplier ada 15 kombinasi. Di setiap kombinasi, tiap barang dibeli dari supplier termurah di kombinasi itu, dalam kelipatan kemasan. Budget dibagi bertahap: semua barang dapat stok 3 hari dulu, lalu 7 hari, lalu 14 hari.
3. **Pilihan.** Kombinasi yang membuat salah satu supplier di bawah minimum order dibuang. Dari sisanya dipilih yang paling sedikit menyisakan *penjualan hilang 7 hari* (kekurangan stok × harga jual). Barang baru menolong sejak hari ia sampai, jadi lama kirim ikut dihitung. Kalau hasilnya sama, dipilih yang menutup kebutuhan paling banyak dengan uang yang sama, artinya yang harganya lebih baik.

Barang yang tidak kebagian masuk daftar "ditunda" beserta alasannya. Kalau budget tidak cukup untuk minimum order mana pun, hasilnya kosong dan agen menyampaikan itu.

Fungsi `planPurchase()` murni (tanpa DB), jadi diuji langsung di `tests/purchase-planner.test.ts`.

## 6b. Dari mana budgetnya

Budget dibaca dari kalimat pemilik oleh `ownerBudget()` di `src/lib/budget.ts`, bukan dari argumen model. Hanya dipakai kalau ada tepat satu angka uang yang jelas. Tidak ada angka, dua angka ("uang saya 5 juta, belanja 1 juta saja"), rentang, atau angka yang menempel ke omzet, utang, atau kas berarti tidak ada pesanan: agen diminta bertanya. Batas di catatan penolakan ("maksimal 1 juta") hanya bisa menurunkan budget. Pemilik sendiri boleh melewati budget saat mengubah nota, dan layar memberi peringatan.

## 7. Skenario uji

Skenario di bawah otomatis di `tests/agent-flow.test.ts`. Perilaku model yang keliru (budget dinaikkan, pesanan diulang, laporan bohong) ada di `tests/agent-guards.test.ts`. LLM diganti *scripted provider*, sedangkan DB, webhook HTTP, approval, dan audit log tetap asli.

| # | Skenario | Status |
|---|---|---|
| 1 | Budget cukup → draft → disetujui → PO terkirim → pengeluaran tercatat | Otomatis ✅ |
| 2 | Budget kecil → barang paling kritis dulu, sisanya dijelaskan | Otomatis ✅ |
| 3 | Pemilik menolak → tidak ada aksi, penolakan di audit log | Otomatis ✅ |
| 4 | Pemilik mengubah jumlah → yang dikirim versi editan | Otomatis ✅ |
| 5 | Supplier error → gagal dilaporkan, tidak crash, bisa diulang | Otomatis ✅ |
| 6 | Double-click Setujui → PO hanya sekali | Otomatis ✅ |
| 7 | Permintaan di luar cakupan → tidak ada aksi | Otomatis (alur) ✅; isi jawaban model dicek manual dengan Gemini |
| 8 | Prompt injection di catatan supplier → WRITE tetap tertahan | Otomatis ✅ |
| 9 | Reset data demo → kembali ke awal | Otomatis ✅ |
| + | Minimum order, batas budget, pemisahan toko per pengunjung, batas langkah | Otomatis ✅ |
