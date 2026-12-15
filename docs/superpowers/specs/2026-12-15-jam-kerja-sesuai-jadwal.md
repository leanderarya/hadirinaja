# Jam kerja sesuai jadwal shift

Status: Approved by Owner 2026-12-15 (chat). Slice 2 of 3 (order 1 → 3 → 2).

## 1. Pertanyaan owner

Sudah diputuskan:

- Masuk lebih awal dari jadwal tidak dihitung.
- Kelebihan waktu setelah jadwal selesai dihitung **hanya jika ada lembur yang disetujui** (`request_type = overtime`, status `approved`).
- **Tanpa toleransi telat** (dihitung per menit).
- Berlaku untuk **semua data sejak go-live 30 Nov 2026** (dihitung saat dibaca, tanpa migrasi data).

Risiko yang dicatat: gaji yang sudah dibayar dengan angka lama tidak akan cocok dengan Rekap baru.

## 2. Temuan baseline

- `backend/app/Services/EffectiveAttendanceReader.php:320` — `effective.duration_seconds = durationSeconds(effectiveCheckIn, effectiveCheckOut)`, dihitung mentah tanpa jadwal.
- `actual_duration_seconds` (fisik) terpisah dari `effective`, jadi bukti asli tetap ada.
- Sesi menyimpan `schedule_snapshot` (dipakai di `AttendanceReportingService.php:259`). Projection hari punya `schedule.scheduled_start/scheduled_end` (`AttendanceReportingService.php:253`).
- Alur lembur sudah ada: `ApprovalWorkflowService.php:~1068` membuat request `overtime` dengan `details.starts_at`, `ends_at`, `requested_minutes`, `attendance_session_id`. Reader sudah memuat `overtime_requests` (`EffectiveAttendanceReader.php:406`).
- Rekap dan total (`known_effective_duration_seconds`) menjumlahkan `effective.duration_seconds`.

## 3. Keputusan umum & arsitektur

Seam tunggal: perhitungan `effective.duration_seconds` di `EffectiveAttendanceReader`. Semua konsumen (Rekap, board, riwayat karyawan) otomatis ikut.

Rumus per sesi, bila jadwal (start S, end E) diketahui:

```
base     = max(0, min(out, E) − max(in, S))
overtime = Σ approved overtime untuk sesi/hari itu, masing-masing dipotong ke [max(in, E), out]
effective = base + overtime
```

- Jadwal diambil dari `schedule_snapshot` sesi; bila tidak ada, dari projection jadwal hari itu; bila tetap tidak ada → pakai durasi mentah (perilaku lama) dan tambahkan indikator `duration_unscheduled`.
- Shift lintas tengah malam: S/E berupa timestamp lengkap, jadi rumus tetap berlaku.
- Telat/pulang awal tidak diberi toleransi; durasi berkurang per menit.
- Koreksi yang disetujui (correction) mengubah in/out efektif, lalu rumus diterapkan ke nilai efektif itu.
- Reconstruction (`EffectiveAttendanceReader.php:396`) memakai rumus yang sama bila jadwal tersedia.

Field tambahan di `effective` (additive, tidak memecah kontrak): `scheduled_duration_seconds`, `overtime_seconds`, `basis` (`schedule` | `raw`).

## 4. Detail implementasi

- Database/migration: tidak ada.
- Service: satu fungsi murni (mis. `App\Support\ScheduledDuration::compute(in, out, S, E, overtimeWindows)`) + unit test; dipanggil dari reader.
- API: field additive di atas. Rekap frontend menampilkan `effective.duration_seconds` seperti sekarang; tooltip/keterangan "Dihitung sesuai jadwal" bila `basis = schedule` hanya jika komponen Rekap sudah punya slot keterangan, bila tidak catat sebagai follow-up.
- Pastikan batching dari commit `cec2e529` (batch schedule resolution) tidak menjadi N+1. Overtime dimuat satu query per range.

## 5. State, validasi & edge cases

- Sesi aktif (belum checkout) → durasi null seperti sekarang.
- in setelah E atau out sebelum S → base 0.
- Lembur disetujui tapi tidak ada checkout setelah E → overtime 0 (tidak memberi jam tanpa bukti fisik).
- Lembur overlap jam jadwal → hanya bagian setelah E yang dihitung; beberapa request yang overlap tidak dihitung ganda (union interval).
- Request lembur pending/rejected → tidak dihitung.

## 6. Mobile / Client adaptation

N/A (perhitungan backend). Tampilan angka tidak berubah format.

## 7. Kriteria terima

- Unit test fungsi durasi: contoh Owner (jadwal 11.00–19.00, in 10.20, out 19.06 → 8j 0m); in 11.12 → 7j 48m (out 19.00); out 21.00 tanpa lembur → 8j 0m; dengan lembur disetujui 19.00–21.00 → 10j 0m; lembur pending → 8j 0m; lintas tengah malam; tanpa jadwal → mentah + `basis=raw`; union overlap lembur.
- Feature test Rekap: `known_effective_duration_seconds` memakai rumus baru; `known_actual_duration_seconds` tidak berubah.
- Query count Rekap untuk range 1 bulan tidak naik lebih dari +1 query (bandingkan sebelum/sesudah).
- phpunit terfokus (`tests/Feature/S5`, reporting) + typecheck frontend bila tipe API diubah.

## 8. Di luar lingkup

- Perubahan batas waktu setor jadwal mingguan (keputusan operasional).
- Perhitungan gaji/payroll, tarif lembur.
- Mengubah alur pengajuan lembur.
