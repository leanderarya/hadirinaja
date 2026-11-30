# Spec UX Rekap: Rincian harian ringkas — basis rilis R6 (`05509b67`)

## Pertanyaan owner

Gue usul tiga perubahan:
1. **Baris dibuat ringkas.** Tinggi satu baris turun dari ±67 px ke ±44 px.
2. **Hari tanpa absen disembunyikan secara default.** Ada sakelar untuk menampilkannya kembali.
3. **Di mobile, rincian dibuka sebagai sheet layar penuh.** Sekarang panelnya terjepit selebar 165 px.

Foto masuk dan keluar dipindah ke dalam baris yang bisa dibuka, bukan selalu tampil di setiap baris. Setuju?

## Temuan terukur

Data: 1 bulan (1–30 Nov), 12 karyawan, rincian QA Employee 01 terbuka. Sumber: `20261130-ops-baseline/report.md`.

| Route / state | Viewport | Heading / body | Dokumen | Main | Rincian harian | Overflow |
|---|---|---|---|---|---|---|
| `/rekap` Bulan ini + rincian | 1440×900 | 24 / 12 | 900 (panel scroll) | 2478 / 2386 | section 2166, list 2015 (30 baris) | Tidak |
| `/rekap` Bulan ini + rincian | 390×844 | 24 / 12 | **2917** | 2853 | section 2199, **lebar 165 px**, list mulai y=882 | Tidak |

**Penyebab panjangnya:**
- `RekapDetail` membuat satu `<li>` untuk setiap tanggal sampai hari ini, termasuk hari kosong (`-detail.tsx:114-129, 182-213`).
- Setiap baris menampilkan dua thumbnail foto dan badge di baris kedua.
- Tidak ada collapse, pagination, maupun virtualisasi.
- Di desktop, panel kanan memanjang mengikuti tabel kiri.
- Di 390 px, panel rincian berada di grid dua kolom yang tidak berubah jadi satu kolom.

## Keputusan umum

**Baris ringkas, satu baris per hari:**
- Isinya: `Sen 2 Nov` · `08.07–16.07` · `8j 00m` · badge status, misalnya `Tanpa foto`, `Terlambat`, atau `Perlu dicek`.
- Tinggi target 44 px.
- Klik baris untuk membuka foto masuk dan keluar beserta lokasinya, sebagai accordion. Hanya satu baris yang terbuka dalam satu waktu.

**Hari tanpa absen:**
- Default disembunyikan.
- Sakelar `Tampilkan hari tanpa absen (n)` di header rincian.
- Hari tanpa absen yang **seharusnya terjadwal** tetap tampil sebagai `Tidak hadir`, karena informasi ini penting.

**Pengelompokan per minggu:**
- Header tipis `Minggu 2–8 Nov · 5 hari · 40j`.
- Header minggu tetap terlihat saat di-scroll di dalam panel (sticky).

**Desktop:**
- Panel rincian `sticky top` dengan `max-height: calc(100dvh - <header>)` dan scroll internal.
- Halaman tidak lagi memanjang mengikuti panel.

**Mobile ≤ 768 px:**
- Klik karyawan membuka **sheet layar penuh** yang berisi ringkasan dan daftar.
- Tombol × dan Back menutup sheet. Tabel karyawan tetap satu kolom lebar penuh.

## Detail

Header rincian tetap: nama, outlet, periode, Hari masuk, Total jam, Rata-rata. Ringkasan dan sakelar tetap terlihat saat daftar di-scroll.

## State

Memuat (skeleton 6 baris); kosong (`Belum ada absen di periode ini`); semua hari tampil atau disembunyikan; baris terbuka dengan foto memuat, foto tidak ada, atau foto kedaluwarsa; gagal memuat foto.

## Mobile

Sheet: header sticky, daftar di-scroll, target sentuh baris ≥ 44 px, tanpa overflow horizontal. Tinggi dokumen `/rekap` saat sheet tertutup tidak lagi memuat rincian.

## Kriteria terima

- 1440×900: tinggi dokumen tidak bertambah karena rincian. Tinggi panel ≤ viewport.
- 390×844: rincian tampil lebar penuh (≥ 358 px), bukan 165 px. Dokumen `/rekap` tanpa rincian ≤ tinggi tabel.
- 30 hari berisi absen tampil dalam ≤ 30 × 44 px ditambah header minggu. Hari kosong tersembunyi secara default.
- Foto tetap bisa diakses dari baris yang dibuka. Keyboard bisa membuka dan menutup baris, dengan `aria-expanded`.
- Suite frontend penuh lulus. Ada tes untuk sakelar hari kosong, accordion, dan sheet mobile.

## Di luar lingkup

Perubahan API rekap, CSV, tabel karyawan kiri, dan filter periode.
