# Todo lanjutan pasca catatan operasional (dibuat 30 Nov 2026)

Urutan ini disusun supaya rilis produksi tetap kecil dan bisa di-rollback. Setiap butir halaman mengikuti alur yang sama:

**ukur → spec → approval Owner → worker → review koordinator → review Owner di demo → rilis**

## 1. Selesaikan batch operasional → R7 (30 Nov malam – 1 Des pagi)

- [x] Hapus/Arsip karyawan & outlet, "Berlaku mulai" dihapus, Rekap ringkas, pesan gagal absen.
- [x] Bug: hapus/arsip tidak hilang dari daftar; Muat ulang tidak ambil data segar. Sudah diperbaiki 30 Nov.
- [x] Outlet A+B: panel "Belum bisa diarsipkan" + "Pindahkan semua karyawan".
- [x] Bug: tombol arsip macet di "Memeriksa riwayat…"; karyawan dipulihkan tidak bisa kembali ke outlet yang sama.
- [x] Performa Rekap ikut R7 (spec `2026-11-30-performa-rekap.md`): endpoint ±800 → ±100 ms, 4 request berantai → 1.
- [x] Review Owner di demo → commit → PR #9 → merge (`fb09af1e`).
- [x] **R7 produksi (LIVE 30 Nov 22.21 WIB, downtime 2 dtk, migrations 34/0).** Ini migration pertama sejak go-live (`archived_at`), dijalankan sendiri oleh koordinator: backup DB terverifikasi → down → swap → migrate → smoke → up. Dijadwalkan Owner: **30 Nov ±22.20 WIB**, setelah semua karyawan absen keluar.

## 2. Performa load data lanjutan (mulai 1 Des, setelah R7)

Perbaikan utama Rekap sudah masuk R7. Sisa untuk R8: endpoint ≤ 200 ms untuk 50 karyawan, perkiraan sekarang ±300 ms. Juga audit halaman lain.

**Baseline awal** (demo lokal, dev server, tenant QA 12: 12 karyawan · 360 sesi):

| Halaman / endpoint | Waktu |
|---|---|
| `/rekap` sampai data tampil | **±3,9 dtk** |
| `/hari-ini` | ±0,55 dtk |
| `/karyawan` | ±0,66 dtk |
| `GET /management/reports/attendance` (40 KB) | ±800 ms |
| `GET /management/reports/dashboard` | ±790 ms |
| `GET /management/reports/filters` | 16 ms |

Dua endpoint laporan menghabiskan ±800 ms masing-masing untuk data sekecil ini. Dugaan awal, **belum diverifikasi**:
- query per karyawan/per hari (N+1);
- perhitungan berulang di PHP;
- urutan request berantai di frontend.

**Langkah:**
- [ ] Worker ukur (Low):
  - profil query untuk kedua endpoint (jumlah query, waktu per query, EXPLAIN);
  - waterfall request di frontend Rekap;
  - pengukuran di build produksi lokal, bukan dev server;
  - perkiraan skala produksi: hitung baris nyata secara read-only.
- [ ] Spec `2026-12-01-ux-performa-rekap.md`:
  - target, misalnya Rekap ≤ 1 dtk sampai data tampil dan endpoint ≤ 200 ms untuk 1 bulan · 50 karyawan;
  - perbaikan query/indeks;
  - request paralel atau digabung;
  - cache SWR + skeleton yang tidak berkedip.
- [ ] Setelah Rekap: audit cepat Hari ini, Perlu ditindak, Karyawan, Outlet, dan Lainnya dengan metode ukur yang sama. Perbaikan hanya untuk halaman yang melewati target.
- [ ] Rilis R8. Bila hanya indeks, migration tetap ikut prosedur backup.

## 3. Halaman Jadwal backoffice (konsep mulai 2 Des, implementasi setelah approval)

Kondisi sekarang:
- Backoffice belum punya menu **Jadwal**. Yang ada baru prototipe DEV `dev-backoffice-jadwal` dan halaman lama `-scheduling-page.tsx` (138 KB) / `-weekly-planner.tsx`.
- Karyawan sudah punya `/scheduling` untuk melihat jadwalnya sendiri.
- Endpoint backend scheduling sudah lengkap: planner mingguan draft/validate/publish/copy, shift, weekly rules, exceptions, kalender, libur.

**Kenapa mulai 2 Des:**
- R7 harus stabil dulu.
- Fitur arsip memengaruhi jadwal: jadwal masa depan karyawan/outlet terarsip dihapus, dan pemilih jadwal menyembunyikan yang terarsip.
- Perbaikan performa load data Rekap sebaiknya sudah jadi pola yang bisa dipakai ulang oleh Jadwal, yang datanya lebih berat.

**Langkah:**
- [ ] **2 Des — Baseline (worker Low):**
  - inventaris prototipe DEV vs halaman lama vs endpoint;
  - ukur font/tinggi halaman di 1440×900 dan 390×844;
  - screenshot;
  - daftar fitur yang benar-benar dipakai Owner/Supervisor.
- [ ] **2–3 Des — Spec `ux-jadwal`** dengan pertanyaan owner berikut:
  - Siapa pengguna utama: Owner atau Supervisor per outlet?
  - Pola kerja: shift tetap mingguan atau berubah tiap minggu?
  - Perlu publish/draft, atau langsung berlaku?
  - Bagaimana dengan libur dan tukar shift?
- [ ] **Approval Owner → implementasi per slice:**
  1. tampilan minggu per outlet, read-only;
  2. buat/edit shift;
  3. salin minggu + publish;
  4. pengecualian/libur;
  5. mobile.

  Satu slice per worker, dengan review di demo setiap slice.
- [ ] **Rilis R9.** Menu Jadwal baru muncul di navigasi setelah slice 1–3 lolos.

## Catatan lain

- [x] Hash `_shell.html`: hanya stempel waktu build; folder kandidat R6 di-build ulang setelah manifest. Jangan build ulang kandidat setelah manifest.
- [ ] Cleanup server dengan OK Owner: `app.pre-golive-20261121`, `app.pre-r6-20261130` (setelah R7 stabil), dan stage lama.
