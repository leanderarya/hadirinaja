# Perawatan kode slice 1: hapus CSS mati

Tanggal: 2026-12-23 · Status: Approved Owner 23 Des 2026

Bagian dari program perawatan kode bertahap (keputusan Owner 23 Des 2026):
slice 1 CSS mati → slice 2 pecah `_employee.attendance.tsx` → ikon & file besar lain menyusul.
Tiap slice punya spec dan Approve sendiri.

## 1. Pertanyaan Owner

Tidak ada. Perubahan ini tidak mengubah tampilan maupun perilaku: targetnya tampilan identik.

## 2. Temuan baseline (main `e3ea3d4b`)

- Build produksi: `styles-*.css` **286.674 B** (43.569 B gzip). Satu file global, render-blocking di semua
  route, termasuk halaman karyawan di HP.
- `src/styles.css` 3.768 baris / 87.679 B. Ada 290 nama class kustom di dalamnya.
- Cek pemakaian per nama class (boundary-aware, di `src/` selain `styles.css`): **251 tidak dipakai**
  (142 `owner-*`, 60 `employee-*`, 19 `workspace-*`, 6 `policy-*`, 6 `is-*`, dll). Tidak ditemukan
  pola nama class dinamis (`owner-${…}`, `"owner-" + …`).
- Analisis postcss: **540 dari 636 aturan** hanya menarget class mati ≈ **57,6 KB** (66% CSS kustom).
  Nama class milik library yang dibuat saat runtime dikecualikan: `swal2-*` (dipakai `src/lib/notifications.ts`)
  dan `leaflet-*`.
- Hipotesis `[BELUM PASTI]`: Tailwind v4 mendeteksi sumber otomatis dari semua file yang dilacak git, termasuk
  `docs/` (55 file) dan `backend/` (286 file). Teks di file-file itu bisa ikut menghasilkan utility yang tidak dipakai app.
- UI baseline (screenshot 1440×900 & 390×844) belum diambil: jadi langkah pertama slice ini (lihat §4).

## 3. Keputusan umum & arsitektur

- Hanya `src/styles.css` yang diubah. Tidak ada perubahan komponen, token, atau `@theme`.
- Hapus aturan yang **semua** selector-nya menarget class mati. Kalau satu aturan punya beberapa selector
  dan sebagian masih hidup, buang selector yang mati saja dan pertahankan sisanya.
- Blok `@keyframes` yang tidak lagi direferensikan setelah penghapusan ikut dihapus. Komentar section yang jadi
  kosong juga dihapus.
- Pembatasan sumber Tailwind (`@import "tailwindcss" source("../src")` atau `@source not`) **hanya dilakukan kalau**
  build eksperimen membuktikan CSS menyusut dan diff visual tetap nol. Kalau tidak terbukti, tidak dilakukan
  dan hasilnya dicatat.

## 4. Detail implementasi

Worktree baru `chore/css-dead-rules`. File spec ini ikut di-commit di branch itu.

1. **Prepare:** ambil screenshot baseline sebelum ada perubahan, di 1440×900 dan 390×844, untuk route:
   karyawan `/attendance`, `/scheduling`, `/requests`, `/profile`; backoffice `/hari-ini`, `/jadwal`,
   `/karyawan`, `/outlet`, `/perlu-ditindak`, `/rekap`, `/lainnya`; publik `/login`, `/kiosk`.
   Termasuk state terbuka yang menyentuh class rawan: drawer/sidebar mobile, dialog, sheet detail Hari ini, toast,
   dan konfirmasi sweetalert. Disimpan ke `hadirinaja-evidence/20261223-css-mati/before/`.
   **Runtime QA (keputusan Owner 23 Des, opsi B): tanpa DB.** Build produksi disajikan oleh harness Node lokal
   (127.0.0.1 saja) yang menjawab `/api/*` dan `/sanctum/*` dari fixture JSON statis dengan bentuk sesuai tipe
   adapter frontend. Tidak ada backend, MySQL, atau runtime lain yang dinyalakan. Jam browser dibekukan dan
   animasi dimatikan supaya screenshot deterministik. Harness dan fixture disimpan di
   `hadirinaja-evidence/20261223-css-mati/harness/`, tidak di-commit. Build yang sama dipakai untuk before dan after,
   kecuali `styles-*.css`.
2. **Execute:** jalankan analisis postcss (script di scratchpad, tidak di-commit) untuk mendaftar aturan mati,
   lalu hapus pakai Edit per blok. Ulangi analisis sampai `deadRules = 0`.
3. **Eksperimen Tailwind source** (opsional, sesuai §3).
4. **Verify:** screenshot after di route dan state yang sama → bandingkan per piksel dengan before.

## 5. State, validasi & edge cases

- Class yang ditambahkan library saat runtime (sweetalert2, leaflet, sonner `[data-sonner-toast]`, vaul, base-ui
  `data-*`) tidak boleh dihapus. Selector berbasis atribut tidak disentuh.
- Class yang cuma dipakai di demo UI kit tetap dihitung hidup.
- Selector varian `nexus:` / `:root[data-theme="nexus"]` diperlakukan sama: mati kalau class-nya mati.
- State hover/focus/active/disabled di tombol utama diperiksa di screenshot atau computed style.

## 6. Mobile (390×844)

Shell karyawan (`employee-shell`, `employee-navigation*`, `employee-topbar*`) masih hidup dan wajib identik:
dock navigasi bawah, safe-area, dan tinggi tap target tidak berubah. `scrollWidth ≤ clientWidth` di semua route.

## 7. Kriteria terima

- Analisis postcss: `deadRules = 0` (di luar pengecualian library).
- `styles-*.css` build turun **≥ 50 KB raw** dari 286.674 B. Gzip dicatat sebelum/sesudah.
- Diff visual **0 piksel berbeda** di semua route × viewport × state di §4. Kalau ada yang beda karena hal
  non-deterministik (jam, data live), perbedaannya dijelaskan per kasus.
- `document.documentElement.scrollHeight` per route sama dengan baseline. Tidak ada horizontal overflow.
- Gate: `bun run typecheck`, `bun run check` (biome), `bun run build` lulus. Vitest dijalankan hanya untuk test
  yang menyebut nama class yang dihapus (diharapkan tidak ada).

## 8. Di luar lingkup

- Menyatukan library ikon, memecah file besar, dan porting patch pilot (slice berikutnya).
- Merapikan atau mengganti nama class yang masih hidup, mengubah token desain, atau memindah CSS ke komponen.
- Deploy ke staging/produksi: butuh otorisasi terpisah.
