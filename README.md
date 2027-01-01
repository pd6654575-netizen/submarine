# Submarine — Perang Kapal Selam 10×10 (Non-NPC)

Game strategi menyembunyikan kapal selam di papan **10×10** (`A1–J10`) yang dimainkan oleh **2 pemain asli (non-NPC)** secara online maupun lokal, dilengkapi mode **Vs Bot** dan **Latihan Interaktif**. Dibangun dengan **Next.js 16 (App Router)**, **React 19**, **TypeScript**, dan **Tailwind CSS v4**.

## Mode Permainan

1. **Classic Online (2 Pemain Non-NPC)**
   - **Server-authoritative** dengan sinkronisasi real-time **SSE** (`/api/rooms/[code]/stream`) + fallback polling.
   - **Lobi Room Terbuka** (`GET /api/rooms`) untuk melihat & gabung room publik.
   - Buat **Room Publik / Privat** dengan **Kode Room 5 karakter** & **Link Undangan** (`/?room=ABCDE`).
   - **Anti-cheat (Fog of War)**: posisi kapal selam lawan yang belum tenggelam tidak pernah dikirim ke klien.
   - **Komunikasi Radio** (chat & pesan cepat real-time) dan **Reconnect otomatis** (`sessionStorage`).
2. **Vs Bot (Solo vs AI)**
   - **Mudah (Kadet)**: tembakan acak.
   - **Sedang (Kapten)**: *Hunt & Target* dengan pencarian garis lurus setelah `HIT`.
   - **Sulit (Laksamana)**: *Probability Density Map* yang menghitung peluang posisi seluruh kapal yang tersisa.
3. **Lokal (2 Pemain Pass & Play — 1 Layar)**
   - Bermain bergantian di 1 perangkat dengan **Tirai Privasi Layar** di antara penempatan & pergantian giliran agar posisi armada tetap rahasia.
4. **Latihan (Panduan Interaktif 5 Langkah)**
   - Panduan langsung menyusun armada, menembak sasaran yang disorot, mengirim **UAV Recon 3×3 (3× pakai)**, melacak kapal hingga tenggelam, dan opsi *Lihat Jawaban*.

## Susunan Armada (5 Kapal Selam • 17 Sel)

| Kapal Selam | Kode | Panjang |
| --- | --- | --- |
| **Leviathan** | `SSBN-5` | 5 sel |
| **Nautilus** | `SSN-4` | 4 sel |
| **Kraken** | `SSG-3` | 3 sel |
| **Barracuda** | `SSK-3` | 3 sel |
| **Viper** | `SSP-2` | 2 sel |

## Opsi Aturan & Fitur Tambahan

- **Hit = Tembak Lagi** (bonus giliran saat mengenai sasaran) atau giliran bergantian.
- **3× UAV Recon 3×3** per pemain untuk mendeteksi kapal selam di jangkauan area 3×3.
- **Kapal Tanpa Bersentuhan** (opsional aturan jarak 1 sel termasuk diagonal).
- **Timer Giliran** (Bebas / 30 detik / 60 detik) untuk mode Classic Online.
- **Siluet SVG Kapal Selam Top-Down**, animasi riak air, ledakan hit/tenggelam, & micro-shake layar.
- **Efek Suara Web Audio Synthesizer** (UAV sweep, torpedo hit/miss, alarm tenggelam, kemenangan) tanpa file audio eksternal.
- **Responsif Desktop & Mobile** dengan tab switcher `Radar Lawan` / `Armada Kamu`.

## Pintasan Keyboard

- `R` — Putar kapal (`Mendatar` / `Tegak`) saat menyusun armada
- `A` — Acak formasi armada saat menyusun armada
- `S` — Aktifkan / nonaktifkan mode bidik **UAV Recon 3×3** (saat giliran aktif & masih punya sisa)
- `Esc` — Batalkan mode bidik UAV
- `M` — Mute / Unmute efek suara

## Backend Penyimpanan Room Online

- Secara default berjalan langsung dengan **in-memory store** sehingga tidak memerlukan setup database saat development lokal.
- Untuk deployment serverless multi-instance (misal Vercel), cukup isi environment variable `DATABASE_URL` (PostgreSQL / Neon) — skema SQL tersedia di [`sql/001_submarine_rooms.sql`](sql/001_submarine_rooms.sql) dan otomatis diinisialisasi saat runtime.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

## Verifikasi Build

```bash
npm run typecheck
npm run build
```
