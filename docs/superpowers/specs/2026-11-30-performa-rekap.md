# Spec Performa Rekap (ikut R7)

**Target:**
- Rekap ≤ 1 detik sampai data tampil.
- Endpoint laporan ≤ 200 ms untuk 1 bulan dengan 50 karyawan.

**Tidak ada perubahan tampilan atau isi data.**

## Hasil ukur (30 Nov, demo, tenant QA: 12 karyawan · 348 karyawan-hari)

| | Sebelum | Sesudah perbaikan backend |
|---|---|---|
| `reports/dashboard` (sebulan) | ±800 ms · 346 query | **±110 ms · 60 query** |
| `reports/attendance` (sebulan) | ±800 ms · 345 query | **±100 ms · 59 query** |
| `projectPairs` (inti perhitungan) | 596 ms | **71 ms** |

Penyebab:
1. **Jadwal dihitung per tanggal.** `resolveWeek` dipanggil sekali per hari dengan rentang 1 hari, masing-masing ±12 query. Total 29 kali sebulan.
2. **Loop O(n²) di PHP.** Untuk setiap karyawan-hari, semua sesi karyawan itu sebulan diproses ulang lewat `adapt()`. Hasilnya ±10.000 kali, padahal hanya sesi di tanggal itu yang terpakai.
3. **Frontend menarik laporan per 100 baris secara berurutan.** Setiap halaman menghitung ulang laporan penuh di server.
   - 12 karyawan: 4 request berantai, ±700 ms setelah perbaikan 1–2.
   - 50 karyawan sebulan: ±15 request berantai.

## Sudah dikerjakan (belum di-commit)

- **Perbaikan 1.** Jadwal diselesaikan per blok 14 hari (batas resolver): 3 panggilan per bulan, bukan 29.
- **Perbaikan 2.** Sesi diindeks sekali per tanggal asli dan tanggal hasil koreksi.
- **Bukti hasil tidak berubah:** respons lama dan baru dibandingkan pada 4 skenario: dashboard sebulan, attendance halaman 1 dan 2, dan dashboard 1 hari. Hasilnya **identik byte per byte** (189 KB). Backend 397/397 lulus.

## Usulan sisa (butuh approval)

- **3a. Backend:** batas `per_page` endpoint attendance dinaikkan dari 100 ke 500. Batas laporan tetap 5.000 karyawan-hari.
- **3b. Frontend (`loadAllRows`):**
  - pakai `per_page=500`;
  - setelah halaman 1, sisa halaman diambil **paralel** (maksimal 3 sekaligus), lalu digabung sesuai urutan.
  - Perkiraan:
    - 12 karyawan: 1 request (±150 ms);
    - 50 karyawan sebulan: 3 request, ±1 putaran.

**Perkiraan skala 50 karyawan:** biaya perhitungan sekarang ±0,2 ms per karyawan-hari, jadi 1.500 karyawan-hari ≈ 300–350 ms per request di mesin lokal.
- Target 1 detik sampai data tampil tercapai.
- Target endpoint 200 ms belum tercapai untuk 50 karyawan. Optimasi lanjutan (cache hasil per hari yang sudah final) dijadwalkan di R8, sesudah ada data nyata produksi.

## Audit halaman lain

Dari baseline: Hari ini ±0,55 dtk dan Karyawan ±0,66 dtk, keduanya di bawah target 1 dtk. Tidak ada perbaikan di R7. Audit endpoint lengkap tetap di R8.

## Kriteria terima

- Output laporan identik dengan versi lama, plus tes yang ada lulus.
- Rekap 1 bulan di demo menembak ≤ 1 putaran request paralel.
- Suite penuh backend dan frontend lulus.
