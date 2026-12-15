# Absen masuk di outlet lain (bantu outlet)

Status: Approved by Owner 2026-12-15 (chat). Slice 3 of 3 (order 1 → 3 → 2). Starts after slice 1 (`absen-sinyal-lemah`) is merged or its branch is the base, because both edit `AttendanceService.php` and `_employee.attendance.tsx`.

## 1. Pertanyaan owner

Sudah diputuskan: **bebas + alasan**. Karyawan memilih outlet tujuan dan alasan. Absen langsung sah dengan tanda "beda outlet" untuk ditinjau manajer. Tidak perlu dijadwalkan dulu oleh manajer.

## 2. Temuan baseline

- Absen keluar di outlet lain sudah ada: `checkout_outlet_id`, `checkout_context`, `checkout_destination` (`AttendanceController.php:58,122`, `AttendanceEvent`, `PhysicalAttendanceSourceAdapter.php:30`).
- Absen masuk personal dibatasi `activeAssignment()` (`AttendanceService.php:867`): karyawan harus punya tepat satu assignment aktif dan outlet itu harus sama dengan outlet absen. Dipakai di line 466/495/596.
- Jadwal check-in di-resolve per outlet (`resolveForCheckIn`).
- Policy geofence per outlet di-resolve oleh `AttendanceGeofenceResolver`.

## 3. Keputusan umum & arsitektur

- Alur personal check-in mendapat mode `cross_outlet`: client mengirim `outlet_id` tujuan + `cross_outlet_reason` (`bantu_outlet` | `dipindah_sementara` | `lainnya`) + `cross_outlet_note` (wajib bila `lainnya`, maks 200 karakter).
- Syarat bukti (lebih ketat dari absen biasa):
  - Lokasi harus `verified` terhadap geofence **outlet tujuan**. Jalur `verified_low_accuracy` dari slice 1 **tidak berlaku**.
  - Foto wajib.
  - Outlet tujuan harus satu tenant, aktif (tidak diarsip), dan mode personal diizinkan oleh policy-nya.
  - Karyawan tetap harus punya assignment aktif (di outlet asal); assignment tidak diubah.
- Sesi dicatat dengan `outlet_id` = outlet tujuan. Simpan `home_outlet_id` (outlet assignment) dan alasan. Indikator review `cross_outlet_checkin`.
- Jadwal sesi: jadwal karyawan hari itu (dari outlet asal) tetap dipakai sebagai `schedule_snapshot` sehingga slice "jam kerja sesuai jadwal" tetap berlaku. Bila tidak ada jadwal → `basis=raw`.
- Absen keluar: memakai alur checkout tujuan yang sudah ada. Default outlet tujuan checkout = outlet sesi.

## 4. Detail implementasi

- Migration (additive, nullable): `attendance_sessions.home_outlet_id` (FK outlets, nullable), `attendance_sessions.cross_outlet_reason` (string nullable), `cross_outlet_note` (string 200 nullable). Atau simpan di kolom JSON yang sudah ada bila pola repo begitu. Pilih satu dan jelaskan di laporan.
- `AttendanceService`: cabang check-in personal yang menerima outlet ≠ outlet assignment hanya bila reason ada; validasi semua syarat di atas di dalam transaksi + lock yang sama dengan check-in biasa (idempotensi/concurrency tidak berubah).
- Controller: rule validasi `cross_outlet_reason` `sometimes|in:...`, `cross_outlet_note` `required_if:cross_outlet_reason,lainnya|max:200`.
- `current` endpoint: daftar outlet yang boleh dipilih untuk cross-outlet (aktif, satu tenant, geofence terkonfigurasi), tanpa data sensitif.
- Presenter/board Hari Ini & detail sheet: chip "Beda outlet · dari Outlet X" + alasan. Rekap: sesi tetap milik karyawan, outlet = outlet tujuan.
- Frontend `_employee.attendance.tsx`: link sekunder "Masuk di outlet lain" → pilih outlet (pola select sama dengan "Outlet tujuan checkout") → chip alasan → catatan bila Lainnya → alur lokasi + foto biasa. Copy Bahasa Indonesia sesuai `docs/ux-writing-standard.md`.
- Pesan error: "Lokasi Anda belum berada di radius Outlet tujuan." / "Outlet ini tidak menerima absen pribadi."

## 5. State, validasi & edge cases

- Sudah punya sesi aktif → tidak bisa check-in lagi (tetap seperti sekarang).
- Pilih outlet asal lewat mode cross → perlakukan sebagai absen biasa (tanpa tanda).
- Outlet tujuan diarsip/tidak punya geofence → ditolak dengan pesan jelas.
- Sinyal lemah di outlet tujuan → ditolak (tidak ada jalur tanda) dengan saran pindah dekat pintu/jendela.
- Permission: hanya peran Employee untuk dirinya sendiri; kiosk tidak berubah.
- Retry dengan idempotency key sama → hasil sama.

## 6. Mobile / Client adaptation

390×844: pemilih outlet dan chip alasan muat tanpa horizontal overflow, target sentuh ≥44 px, tombol utama tetap sticky di bawah.

## 7. Kriteria terima

- Feature tests: cross-outlet sukses (verified + foto + reason) → sesi di outlet tujuan dengan `home_outlet_id` dan indikator; ditolak bila low-accuracy flagged, outside range, tanpa reason, `lainnya` tanpa note, outlet tenant lain, outlet diarsip; checkout setelahnya berfungsi; idempotensi.
- Vitest untuk alur UI pemilihan outlet + alasan.
- Board/Hari Ini menampilkan chip; screenshot 1440 dan 390 ke `hadirinaja-evidence/20261215-absen-beda-outlet/`.
- phpunit terfokus + typecheck + lint hijau.

## 8. Di luar lingkup

- Penjadwalan shift di outlet lain lewat planner.
- Perubahan assignment permanen / mutasi karyawan.
- Kiosk cross-outlet.
