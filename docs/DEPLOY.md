# Deploy ke Vercel + Neon

Langkah yang butuh login akun (Neon, Vercel) harus dilakukan pemilik akun.

## 1. Database Neon
1. Buat project di https://neon.tech, region terdekat (Singapore).
2. Salin **pooled connection string**, contoh `postgres://...-pooler.../neondb?sslmode=require`.
3. Dari laptop, jalankan migrasi ke Neon **tanpa** menyimpan URL di file:
   ```powershell
   $env:DATABASE_URL="<connection string Neon>"; npx drizzle-kit migrate; Remove-Item Env:DATABASE_URL
   ```

   Seed tidak perlu. Tombol masuk membuat toko demo untuk setiap pengunjung. **Jangan** jalankan `npm run db:seed` ke production: perintah itu mengosongkan semua tabel dulu.

## 2. Vercel
1. https://vercel.com → Add New Project → import `FIKANEL/kulakin`.
2. Environment Variables (Production):
   - `DATABASE_URL` = connection string Neon
   - `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `AUTH_SECRET` = string acak baru minimal 16 karakter (jangan sama dengan lokal)
   - opsional: `DEMO_LOGINS_PER_HOUR`, `AGENT_RUNS_PER_HOUR`, `AGENT_RUNS_PER_HOUR_TOTAL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_FALLBACK_API_KEY`
3. Deploy. Buka URL, lalu klik **Masuk ke toko demo**.
4. **Settings → Functions → Function Regions: pilih Singapore (`sin1`)**, simpan, lalu Redeploy. Bawaannya Washington, jauh dari database, sehingga setiap halaman lambat.
5. Kuota gratis Gemini bisa menolak kalau beberapa orang mencoba bersamaan (kode 429, tercatat di `LLM_EVAL.md`). Sebelum penjurian, aktifkan billing di Google AI Studio, atau isi `GEMINI_FALLBACK_API_KEY` dengan key dari project lain.

## 3. Cek sebelum submit (dari browser incognito, seperti juri)
- [ ] Masuk ke toko demo berhasil, juga dari dua perangkat sekaligus
- [ ] Alur restock sampai nota menunggu persetujuan muncul
- [ ] Setujui, lalu PO terkirim dan muncul di Ringkasan + Riwayat
- [ ] Reset data demo berhasil
- [ ] Header `x-real-ip` diisi Vercel, jadi batas per jaringan berlaku. Uji **dari jaringan lain, misalnya data seluler**: masuk lebih dari 20 kali dalam sejam harus ditolak. Jangan dari jaringan yang dipakai demo, karena jaringan itu ikut terkunci satu jam
- [ ] Dibuka dari HP lewat QR poster

## Setelah code freeze (6 Jan 2027) yang BOLEH
- Restart / redeploy commit yang sama (`v1.0-submission`)
- Isi ulang kuota / ganti `GEMINI_API_KEY` di env Vercel
- Reset data demo
- Sebelum final 17 Jan: naikkan `DEMO_LOGINS_PER_HOUR` dan `AGENT_RUNS_PER_HOUR` (misalnya 150), karena semua orang di Wi-Fi lokasi terlihat sebagai satu alamat. Lalu redeploy commit yang sama
