# Deploy ke VPS

Production: **https://kulakin.my.id**. VPS Ubuntu 24.04 (2 vCPU, 2 GB RAM). Satu mesin menjalankan aplikasi dan database.

| Bagian | Letak |
|---|---|
| HTTPS dan domain | Caddy, `/etc/caddy/Caddyfile`. Sertifikat diperpanjang otomatis |
| Aplikasi | PM2 milik user `kulakin`, `127.0.0.1:3000`, kode di `/opt/kulakin/current` |
| Database | PostgreSQL 16, hanya bisa diakses dari dalam server |
| Rahasia | `/etc/kulakin/env`, tidak pernah masuk git |
| Keamanan | Port terbuka hanya SSH, 80, 443. SSH hanya dengan key |

## Server baru

1. Arahkan DNS tipe A (`@` dan `www`) ke IP server.
2. Jalankan `scripts/vps/setup.sh` lalu `scripts/vps/web.sh` sebagai root. Pastikan SSH key sudah terpasang, karena `web.sh` mematikan login pakai password.
3. Tambahkan `GEMINI_API_KEY` ke `/etc/kulakin/env`.

## Memasang versi baru

Dari laptop:

```bash
git archive --format=tar.gz -o kulakin.tgz <commit>
scp kulakin.tgz scripts/vps/deploy.sh root@kulakin.my.id:/tmp/
ssh root@kulakin.my.id "bash /tmp/deploy.sh <commit>"
```

Migrasi database ikut dijalankan. **Jangan** jalankan `npm run db:seed` di production: perintah itu mengosongkan semua tabel. Tombol masuk sudah membuat toko demo untuk setiap pengunjung.

Mengubah isi `/etc/kulakin/env`: sesudahnya jalankan `sudo -iu kulakin pm2 restart kulakin`.

## Kalau bermasalah

- Aplikasi: `sudo -iu kulakin pm2 logs kulakin`
- HTTPS: `journalctl -u caddy -n 50`
- Kembali ke versi lama: arahkan `/opt/kulakin/current` ke folder commit sebelumnya, lalu restart PM2.

## Cek

- [x] Masuk, minta belanja, tolak, nota perbaikan, setujui, pesanan terkirim (30 Des, Gemini asli)
- [x] Header `x-real-ip` diisi Caddy dan tidak bisa dipalsukan pengunjung, jadi batas per jaringan berlaku (30 Des)
- [x] Hidup lagi sendiri sesudah server di-restart (30 Des)
- [ ] Dibuka dari HP asli lewat QR poster
- [ ] Reset data demo di versi online

Kuota gratis Gemini bisa menolak kalau beberapa orang mencoba bersamaan (kode 429, lihat `LLM_EVAL.md`). Sebelum penjurian, aktifkan billing di Google AI Studio, atau isi `GEMINI_FALLBACK_API_KEY` dengan key dari project lain.

## Setelah code freeze (6 Jan 2027) yang BOLEH
- Restart / pasang ulang commit yang sama (`v1.0-submission`)
- Isi ulang kuota / ganti `GEMINI_API_KEY`
- Reset data demo
- Sebelum final 17 Jan: naikkan `DEMO_LOGINS_PER_HOUR` dan `AGENT_RUNS_PER_HOUR` (misalnya 150) di `/etc/kulakin/env`, karena semua orang di Wi-Fi lokasi terlihat sebagai satu alamat. Lalu restart
