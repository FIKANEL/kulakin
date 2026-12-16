# Deploy ke Vercel + Neon

Langkah yang butuh login akun (Neon, Vercel) harus dilakukan pemilik akun.

## 1. Database Neon
1. Buat project di https://neon.tech, region terdekat (Singapore).
2. Salin **pooled connection string**, contoh `postgres://...-pooler.../neondb?sslmode=require`.
3. Dari laptop, jalankan migrasi dan seed ke Neon **tanpa** menyimpan URL di file:
   ```powershell
   $env:DATABASE_URL="<connection string Neon>"; npx drizzle-kit migrate; npx tsx scripts/seed.ts; Remove-Item Env:DATABASE_URL
   ```

## 2. Vercel
1. https://vercel.com → Add New Project → import `FIKANEL/kulakin`.
2. Environment Variables (Production):
   - `DATABASE_URL` = connection string Neon
   - `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `AUTH_SECRET` = string acak baru (jangan sama dengan lokal)
   - opsional: `GEMINI_FALLBACK_MODEL`, `GEMINI_FALLBACK_API_KEY`
3. Deploy. Buka URL, lalu klik **Masuk sebagai akun demo**.

## 3. Cek sebelum submit (dari browser incognito, seperti juri)
- [ ] Login demo satu klik berhasil
- [ ] Alur restock sampai kartu approval muncul
- [ ] Setujui, lalu PO terkirim dan muncul di Ringkasan + Riwayat
- [ ] Reset data demo berhasil
- [ ] Dibuka dari HP lewat QR poster

## Setelah code freeze (6 Jan 2027) yang BOLEH
- Restart / redeploy commit yang sama (`v1.0-submission`)
- Isi ulang kuota / ganti `GEMINI_API_KEY` di env Vercel
- Reset data demo
