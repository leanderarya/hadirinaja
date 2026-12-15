# Absen saat sinyal lokasi lemah

Status: Approved by Owner 2026-12-15 (chat). Slice 1 of 3 (order 1 → 3 → 2).

## 1. Pertanyaan owner

Sudah diputuskan:

- Sinyal lemah tapi jarak masuk akal → absen **sah + diberi tanda** (bukan pending, bukan ditolak).
- Default batas akurasi terpisah dari radius: **50 m**.

## 2. Temuan baseline

- `backend/app/Services/AttendanceService.php:965` — `if ($accuracy > $radius) → verdict low_accuracy` (rejected). Akurasi dan radius memakai satu angka; radius kecil (min 10 m, `SchedulingDefaults::MIN_GEOFENCE_METERS`) membuat akurasi indoor 30–50 m selalu ditolak.
- Kasus lapangan (Karangawen, 4 Des): jarak 28 m, akurasi ±39 m → ditolak "Sinyal lemah". Radius outlet [BELUM PASTI].
- `AttendanceService.php:1060` mengirim `max_accuracy_meters = radius_meters` ke client.
- `src/lib/geolocation.ts` — `currentPosition()` satu kali `getCurrentPosition` (timeout 10 s), tanpa sampling.
- `src/routes/_employee.attendance.tsx` — kamera dibuka hanya setelah lokasi lolos ("Kamera dibuka setelah lokasi lolos pemeriksaan").
- Indikator review (`review_indicators`) sudah dikenal; `location_low_accuracy` sudah ada sebagai indikator.

## 3. Keputusan umum & arsitektur

Verdict lokasi baru (server authoritative, client hanya menampilkan):

Dievaluasi berurutan (r = radius, a = akurasi, d = jarak, A = max_accuracy, default 50):

| # | Kondisi | Verdict | Hasil |
|---|---|---|---|
| 1 | a > 150 | `low_accuracy` | ditolak |
| 2 | a ≤ A dan d ≤ r | `verified` | sah |
| 3 | d ≤ r + min(a, A) | `verified_low_accuracy` | **sah**, indikator `location_low_accuracy`, foto wajib |
| 4 | lainnya | `outside_range` (bila a ≤ A) / `low_accuracy` (bila a > A) | ditolak |

Arti baris 3: lingkaran akurasi masih bersinggungan dengan radius outlet, dengan toleransi paling jauh A (50 m) di luar radius. Mencakup kasus a > A (sinyal lemah) maupun d sedikit di luar r (posisi tidak pasti).
Akurasi tidak lagi dibandingkan dengan radius.

- `max_accuracy_meters`: setting baru di `personal_location_validation` (tenant policy + outlet override), integer 10–150, default 50 bila tidak diisi. Tidak perlu migrasi schema bila setting tersimpan di JSON policy; jika validasi controller (`SchedulingController.php:289/331`) perlu, tambahkan rule `sometimes|integer|min:10|max:150`.
- Hard cap 150 m: di atas itu bukti lokasi terlalu lemah.

## 4. Detail implementasi

Backend:
- `AttendanceService` verdict block (±line 940–990): terapkan tabel di atas; `verified_low_accuracy` diperlakukan lolos oleh check-in dan check-out (personal). Kiosk tidak berubah.
- Jika verdict `verified_low_accuracy` dan evidence foto tidak ada → tolak 422 "Foto wajib saat sinyal lokasi lemah." (foto memang sudah wajib di alur personal—pastikan tetap terjaga).
- `review_indicators` berisi `location_low_accuracy` untuk sesi itu; tampil di presenter/board yang sudah membaca indikator.
- Payload current: `max_accuracy_meters` = setting baru (bukan radius).
- Pesan (Bahasa Indonesia, ikuti `docs/ux-writing-standard.md`): `low_accuracy` → "Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi."

Frontend:
- `src/lib/geolocation.ts`: tambah `sampledPosition({ durationMs: 15000, targetAccuracy })` memakai `watchPosition`, berhenti lebih awal bila akurasi ≤ target, kembalikan sampel terbaik (akurasi terkecil); selalu `clearWatch`.
- `_employee.attendance.tsx`: pakai sampling; tampilkan progres ("Mencari lokasi terbaik… ±39 m"). Bila hasil sampel `verified_low_accuracy` → kamera tetap dibuka, badge "Sinyal lemah — akan ditinjau", tombol aktif.
- Board Hari Ini / detail sheet: chip "Akurasi rendah" bila indikator ada (cek apakah sudah tampil; tambahkan bila belum).
- Pengaturan geofence outlet/policy editor: field "Batas akurasi (m)" default 50 — hanya jika editor sudah punya pola field serupa; bila menambah lebih dari 1 komponen, catat sebagai follow-up.

## 5. State, validasi & edge cases

- Izin lokasi ditolak / unavailable: tidak berubah.
- Sampling timeout tanpa satu pun fix → `unavailable`.
- Client mengirim akurasi palsu kecil: tidak bisa dicegah sepenuhnya; tetap sama dengan perilaku sekarang (bukti = foto + koordinat).
- Idempotensi & concurrency check-in tidak berubah.
- Policy lama tanpa `max_accuracy_meters` → default 50.

## 6. Mobile / Client adaptation

390×844: badge dan teks progres tidak overflow; tombol utama tetap ≥44 px; `clearWatch` saat unmount/route change.

## 7. Kriteria terima

- Feature test (`backend/tests/Feature/S4/GeofenceEnforcementTest.php`) mencakup 4 baris tabel + batas (a = A, d = r + min(a, A), a = 150, a = 151) + default 50 tanpa setting + check-out personal.
- Kasus lapangan r = 25, d = 28, a = 39 → `verified_low_accuracy` (sah + tanda). r = 25, d = 80, a = 39 → `outside_range`.
- Vitest untuk `sampledPosition` (fake geolocation): berhenti di target, pilih sampel terbaik, clearWatch dipanggil.
- `bun run typecheck`/lint repo + phpunit terfokus hijau.

## 8. Di luar lingkup

- Absen di outlet lain (spec 2026-12-15-absen-beda-outlet).
- Hitungan jam kerja (spec 2026-12-15-jam-kerja-sesuai-jadwal).
- Kiosk mode, anti-spoofing GPS.
