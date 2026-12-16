# Pengaturan Outlet: satu halaman, tanpa "Kebijakan"

Tanggal: 2026-12-16 · Status: menunggu Approve Owner

## 1. Keputusan Owner (sudah dijawab, 16 Des 2026)

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Struktur | Gabung ke halaman **Outlet**. Detail outlet jadi satu-satunya tempat pengaturan. Halaman Kebijakan dihapus; link lama diarahkan ke Outlet. |
| 2 | Aturan organisasi | Tetap ada, tampil sebagai entri **"Semua outlet"** di atas daftar outlet, dengan halaman pengaturan yang sama. Outlet ikut nilai umum kecuali yang diubah khusus. |
| 3 | Istilah | **"Aturan absen"** menggantikan "kebijakan" di seluruh UI. |
| 4 | Fitur lanjut | **Simpan = berlaku hari ini.** Tidak ada pilih tanggal. Riwayat ringkas tetap ada. "Rincian nilai & sumber" dihapus (diganti badge). |
| 5 | Cara ubah | **Ubah per bagian**: ringkasan + tombol "Ubah"; bagian itu berubah jadi form dengan Simpan/Batal sendiri. |
| 6 | Nilai khusus | **Ubah langsung**: field menunjukkan "Ikut semua outlet"; begitu diubah dan disimpan jadi "Khusus outlet ini" + tautan "Kembalikan ke semua outlet". |
| 7 | Field jarang | Dilipat di **"Pengaturan lanjutan"**. |
| 8 | Kerja lama | Commit bagian logika saja (Batas akurasi + label "Tanpa jadwal"); rombakan UI Kebijakan dibuang. |
| 9 | Absen vs presensi | **"Absen" di semua tempat** (karyawan dan backoffice): "Absen masuk", "Riwayat absen", "Aturan absen", "Koreksi absen". `docs/ux-writing-standard.md` diperbarui di slice 2. Kata "kehadiran" boleh tetap untuk hasil/rekap. |

## 2. Temuan baseline

**Dua tempat mengatur hal yang sama** (sumber kebingungan):

- `src/routes/-attendance-policy.tsx` (± 1.700 baris): tab `#kebijakan` di `/scheduling`, juga `settings_.attendance-policy.tsx`. Field dari `src/lib/policy-editor.ts`: masuk sebelum mulai, batas masuk setelah mulai, toleransi terlambat, radius, batas akurasi GPS, latitude/longitude, mode presensi, batas pengajuan retrospektif, pemberitahuan perubahan jadwal. Punya tingkat organisasi/outlet, tanggal berlaku, rincian sumber, riwayat.
- `src/routes/outlet/-detail.tsx` + `-workspace.tsx`: detail outlet dengan bagian **Lokasi** (peta, titik) dan **Aturan presensi** (radius, cara absen, toleransi, foto wajib, absen keluar otomatis), entri "Aturan organisasi" (`isOrg`), Riwayat dan perubahan terjadwal. Menyimpan lewat endpoint yang sama: `POST /management/scheduling/policies/tenant` dan `POST /management/scheduling/outlets/{id}/policy` (`src/routes/outlet/-api.ts:165-185`).
- `src/lib/legacy-redirects.ts:29` sudah mengarahkan `/settings/attendance-policy` → `/outlet`. Arah penyatuan ini sudah dimulai, belum selesai.

**Kata "kebijakan" di UI**: 92 kemunculan di 13 file frontend (`policy-editor.ts`, `personal-eligibility.ts`, `activity-labels.ts`, `scheduling-toolbar.tsx`, `-scheduling-page.tsx`, `-settings-page.tsx`, `-reports-index-page.tsx`, `-reports-audit-page.tsx`, `document-title.ts`, `management-navigation.ts`, dll.) dan pesan backend yang tampil ke user: `AttendanceService.php:598,758` ("…tidak diizinkan oleh kebijakan outlet") dan pesan validasi `AttendancePolicyService.php`.

**Backend**: tidak perlu skema atau endpoint baru. "Berlaku hari ini" = `effective_from = hari ini (Asia/Jakarta)`. Jika versi untuk hari ini sudah ada, pakai jalur revisi yang sudah ada (bukan create). Halaman Outlet sudah menangani ini.

Baseline UI (screenshot 1440/390 halaman Outlet "Semua outlet" + satu outlet, overflow, typography) diambil worker sebagai langkah pertama slice 1 ke `hadirinaja-evidence/20261216-pengaturan-outlet/before/`.

## 3. Keputusan umum & arsitektur

- **Satu sumber UI**: `src/routes/outlet/*` menjadi pemilik semua pengaturan outlet. `-attendance-policy.tsx` dihapus beserta tab, tombol toolbar, kartu di Pengaturan, dan link di Rekap.
- **Field definition tetap di `src/lib/policy-editor.ts`** (range, default, label). Halaman Outlet memakainya; tidak ada duplikasi angka min/max.
- **Model nilai**: `nilai efektif = override outlet ?? nilai Semua outlet`. Badge "Khusus outlet ini" jika ada override. "Kembalikan ke semua outlet" = simpan dengan field itu dihapus dari override.
- **Simpan per bagian**: satu bagian = satu request ke endpoint policy dengan konfigurasi lengkap yang sudah ada + perubahan bagian itu (endpoint menyimpan versi utuh). Tidak ada draf lintas bagian.
- **Istilah**: "Aturan absen" (judul bagian, aktivitas, notifikasi). "Presensi" boleh tetap di tempat lain yang bukan nama fitur ini.

## 4. Detail implementasi

### Slice 0: commit logika lama (kecil)
- Commit dari worktree `fix/akurasi-dan-label-jadwal`: `src/lib/policy-editor.ts` (+test), `src/lib/policy-presentation.ts` (+test), `src/lib/attendance-presentation.ts` (+test), `src/lib/backoffice/hari-ini.ts` (+test), `src/routes/_employee.requests.tsx`, `src/components/outlet-geofence-map.tsx` (teks peta 1 kalimat), dan spec ini.
- Kembalikan `src/routes/-attendance-policy.tsx` ke main dan buang `src/routes/-attendance-policy.test.tsx` (halaman akan dihapus di slice 2). Field "Batas akurasi" tetap muncul di editor lama karena field-nya dirender dari `policy-editor.ts`.

### Slice 1: halaman Outlet baru (frontend)
Detail outlet (dan "Semua outlet") = satu halaman scroll:

1. **Header**: nama outlet + status. "Semua outlet": judul "Semua outlet", satu baris keterangan "Berlaku untuk outlet yang tidak punya aturan khusus."
2. **Info outlet**: nama, alamat/area (yang sudah ada). Tidak tampil untuk Semua outlet.
3. **Lokasi**: peta + titik, radius. Ringkasan: "Radius 100 m · Titik sudah diatur".
4. **Jam absen**: toleransi terlambat. Ringkasan: "Toleransi 5 menit".
5. **Cara absen**: cara absen, foto wajib, absen keluar otomatis.
6. **Pengaturan lanjutan** (terlipat, satu baris ringkasan jumlah nilai khusus): masuk sebelum jadwal, batas masuk setelah jadwal, batas akurasi GPS, batas pengajuan mundur, pemberitahuan perubahan jadwal.
7. **Riwayat** (ringkas, terlipat): siapa · kapan · apa yang berubah. Perubahan terjadwal lama tetap ditampilkan read-only dengan "Batalkan" yang sudah ada.

Per bagian: mode baca (ringkasan + "Ubah") ↔ mode ubah (field + "Simpan" primer + "Batal"). Hanya satu bagian terbuka; membuka bagian lain saat ada perubahan → konfirmasi "Buang perubahan?". Setiap field di outlet: teks kecil "Ikut semua outlet (X)" atau badge "Khusus outlet ini" + "Kembalikan ke semua outlet".

File: `src/routes/outlet/-detail.tsx`, `-workspace.tsx`, `-rules.ts`, `-adapters.ts`, `-api.ts`, `-types.ts`, `-point-editor.tsx`, `-list.tsx` (entri "Semua outlet" paling atas), tests terkait. Bila `-detail.tsx` terlalu besar, pecah per bagian ke `src/routes/outlet/-section-*.tsx`.

### Slice 2: hapus Kebijakan + ganti istilah
- Hapus `src/routes/-attendance-policy.tsx`, tab `kebijakan` di `-scheduling-page.tsx` dan `management-navigation.ts`, tombol di `scheduling-toolbar.tsx`, kartu di `-settings-page.tsx`.
- Redirect: `/scheduling#kebijakan` dan `/settings/attendance-policy` (sudah) → `/outlet`; link di `-reports-index-page.tsx` → `/outlet`.
- Ganti copy "kebijakan" → "aturan absen" di semua file frontend di §2 dan `personal-eligibility.ts` (contoh: "Aturan absen outlet ini hanya mengizinkan absen lewat kiosk.").
- Backend: ganti teks pesan saja di `AttendanceService.php:598,758` dan `AttendancePolicyService.php` (kode error tetap). Tidak ada migrasi.
- Keputusan #9: ganti "presensi" → "absen" di teks UI backoffice (navigasi "PRESENSI", laporan, aktivitas, notifikasi) dan pesan backend yang tampil ke user; perbarui tabel istilah di `docs/ux-writing-standard.md`. Halaman karyawan sudah ditangani worktree `ux-karyawan-*`.

## 5. State, validasi & edge cases
- **Loading/empty**: outlet tanpa titik → ringkasan "Titik belum diatur" + bagian Lokasi menampilkan tombol "Atur titik".
- **Validasi**: range dari `policy-editor.ts`; error di bawah field; Simpan menonaktifkan tombol selama request.
- **Konflik**: endpoint membalas 409/422 (versi berubah oleh orang lain) → pesan "Aturan baru saja diubah orang lain. Muat ulang untuk melihat nilai terbaru." + tombol muat ulang; nilai ketikan tidak hilang sampai user memuat ulang.
- **Versi hari ini sudah ada**: pakai jalur revisi; tidak pernah membuat versi tanggal lampau.
- **Perubahan terjadwal lama** (dibuat sebelum fitur ini): tetap ditampilkan dan bisa dibatalkan; UI baru tidak membuat yang baru.
- **Izin**: Supervisor = baca saja (tanpa tombol Ubah). Owner = ubah.
- **Semua outlet berubah** → ringkasan outlet yang mengikuti ikut berubah setelah simpan (refetch).
- **Offline/error jaringan**: pesan "Belum tersimpan. Periksa koneksi lalu coba lagi."; form tetap terbuka.

## 6. Mobile (390×844)
- Satu kolom, bagian sebagai kartu, tombol Simpan/Batal full-width 44 px di bawah form bagian.
- Peta tinggi tetap ± 240 px; tidak ada scroll horizontal.
- Daftar outlet → detail sebagai halaman (sudah ada pola master-detail di Outlet).

## 7. Kriteria terima
- Tidak ada teks "kebijakan"/"Kebijakan" di UI frontend (`rg -i kebijakan src --glob '!*.test.*'` = 0 hasil, kecuali komentar kode) dan di pesan backend yang tampil ke user.
- `/scheduling#kebijakan` dan `/settings/attendance-policy` mendarat di `/outlet`.
- Semua field §4 slice 1 bisa diubah dari halaman Outlet untuk "Semua outlet" dan per outlet; payload ke endpoint sama dengan yang dikirim editor lama untuk nilai yang sama (unit test adapter).
- "Kembalikan ke semua outlet" menghapus override field tersebut (unit test payload).
- Simpan selalu `effective_from` = hari ini Asia/Jakarta (unit test, termasuk jalur revisi).
- Vitest (outlet, policy-editor, scheduling, settings, reports) lulus; typecheck bersih; PHPUnit untuk perubahan pesan lulus.
- Screenshot before/after 1440 & 390 untuk: Semua outlet, outlet mengikuti, outlet dengan nilai khusus, bagian dalam mode ubah, Pengaturan lanjutan terbuka; `scrollWidth > clientWidth` = false.

## 8. Di luar lingkup
- Perubahan skema DB, endpoint baru, atau aturan validasi backend.
- Fitur jadwal perubahan ke depan (tanggal berlaku) di UI baru.
- Halaman Outlet di luar pengaturan (arsip, pindah karyawan, hapus): hanya disesuaikan tampilannya bila bersinggungan.
- Aplikasi karyawan (diaudit terpisah di worktree `ux-karyawan-*`), kecuali copy dari `personal-eligibility.ts`.
