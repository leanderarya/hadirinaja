# Perawatan kode slice 2: pecah halaman absen karyawan

Tanggal: 2026-12-23 · Status: Approved Owner 23 Des 2026 · Cabang: `chore/attendance-split` (dari `main` e3ea3d4b)

Slice 1 (CSS mati) sudah jadi PR #25. Slice ini murni refactor: **perilaku, tampilan, kontrak API, dan
penyimpanan lokal tidak berubah.** Ini alur paling kritis di app (absen masuk/pulang), jadi buktinya harus
lebih ketat daripada slice 1.

## 1. Pertanyaan Owner

Tidak ada. Pembagian file adalah keputusan teknis; aturan bisnis tidak disentuh.

## 2. Temuan baseline

`src/routes/_employee.attendance.tsx` = **3.566 baris**, file terbesar di repo.

| Baris | Isi |
|---|---|
| 1–322 | import, konstanta, logika lokasi (`resolveMaxAccuracyMeters`, `personalLocationAssessment`, ±130 baris), helper persiapan (`requestPreparation`, kelas & copy galat) |
| 323–490 | `Route` + 20 tipe (`AttendanceReady`, `PendingOperation`, `AttendanceDraft`, …) |
| **491–3319** | **`AttendancePage`: satu komponen 2.830 baris** |
| 3320–3566 | helper murni: `attendanceReceiptFrom`, `formatLocalClockTime`, `eligibleCheckoutDestination`, `loadAttendanceHome` (160 baris), `checkoutSelectionFor`, `samePhotoIdentity` |

Isi `AttendancePage`:

- **State:** 36 `useState` + 12 `useRef`.
- **Hook:** 13 `useEffect`, 9 `useCallback`.
- **Kamera:** `stopCamera`, `updateCameraReadiness`, `closeCamera`, `retakePhoto`, `capturePhoto`, effect stream, effect `visibilitychange`, effect URL foto.
- **Lokasi:** `captureLocation`, `locating`, `locationError`, abort saat unmount.
- **Operasi absen:**
  - `startAttendance`, `submitOperation`, `submitVerifiedAttendance`, `recoverStatus`, `retrySameOperation`, `checkPendingAgain`, `discardStuckAttendance`;
  - alur lintas outlet;
  - `changeOutlet` / `changeCheckoutDestination`.
- **Nilai turunan:** ±100 konstanta dihitung per render (baris 2115–2470): status home, label tombol, jarak & akurasi lokasi, validasi catatan lintas outlet, badge.
- **Tampilan:** `homePage` (baris 2472–2832, ±360) dan `verificationPage` (2833–3319, ±490), keduanya JSX inline.

Pengaman yang ada:

- `src/routes/-attendance.test.tsx`: 2.525 baris, **39 test**, import `Route` dari `./_employee.attendance`.
- Test lain yang menyentuh shell karyawan: `-employee-page-cache.test.tsx`, `-employee-shell-nav.test.tsx`.
- Chunk build `_employee.attendance-*.js` = 54.684 B.

Pola pembanding yang sudah disetujui: `_employee.requests.tsx` (14 baris) + folder `-employee-requests/`.

## 3. Keputusan umum & arsitektur

Pecah dengan pola folder rute yang sudah dipakai `/requests` dan `/scheduling`:

```
src/routes/_employee.attendance.tsx          # ≤ 30 baris: Route (loader tetap sama) + render AttendancePage
src/routes/-employee-attendance/
├── -types.ts               # semua tipe (baris 114, 327–490)
├── -location.ts            # konstanta akurasi + resolveMaxAccuracyMeters + personalLocationAssessment
├── -preparation.ts         # copy galat persiapan + requestPreparation + kelas/copy galat
├── -home-data.ts           # key cache, loadAttendanceHome, loadDefaultAttendanceHome, helper murni baris 3320–3566
├── -derive.ts              # nilai turunan baris 2115–2470 → fungsi murni deriveAttendanceView(input)
├── -use-camera.ts          # state/ref/effect/handler kamera
├── -use-location.ts        # state lokasi + captureLocation + abort
├── -use-attendance.ts      # sisa state, bootstrap, operasi/pending/recovery, lintas outlet (controller)
├── -home-view.tsx          # JSX homePage, menerima props
├── -verification-view.tsx  # JSX verificationPage, menerima props
├── -page.tsx               # AttendancePage: panggil hook, derive, render view
└── -location.test.ts, -derive.test.ts   # unit test baru untuk fungsi murni yang diekstrak
```

Prinsip:

1. **Pindah, bukan tulis ulang.** Kode dipindah apa adanya. Yang boleh berubah: import/export, parameter
   eksplisit pengganti closure, dan objek return hook. Tidak ada perubahan kondisi, urutan, copy, atau nama
   kunci storage.
2. **Urutan effect dijaga.** React menjalankan effect sesuai urutan deklarasi. Hook hasil ekstraksi dipanggil
   dalam urutan yang menjaga urutan relatif semua effect seperti di file asli. Kalau ada effect yang tidak bisa
   dipindah tanpa mengubah urutan, effect itu tetap di `-use-attendance.ts`, dan alasannya dicatat.
3. **Tanpa optimasi baru.** Tidak menambah `useMemo`/`memo`. Kalau `-derive.ts` jadi fungsi murni, itu cukup
   (bisa diuji); memoisasi adalah keputusan terpisah.
4. **Batas ukuran:** file rute ≤ 30 baris; target setiap file baru ≤ 1.000 baris. `-use-attendance.ts` boleh
   sampai 1.300 baris kalau pemecahan lanjutan butuh perubahan logika. Angka aktualnya dilaporkan.

## 4. Detail implementasi

Satu worker, berurutan, commit dipisah per langkah supaya mudah direview dan di-bisect. Squash atau tidak
diputuskan saat review.

1. **Baseline:**
   - Jalankan 3 file test di atas, catat jumlah pass.
   - Build, catat ukuran chunk.
   - Ambil screenshot harness slice 1 (`hadirinaja-evidence/20261223-css-mati/harness/`, disalin ke folder
     bukti slice ini) untuk state halaman absen, lihat §5.
2. **Pindah tipe & fungsi murni** (`-types.ts`, `-location.ts`, `-preparation.ts`, `-home-data.ts`) + unit test baru.
3. **Ekstrak view** (`-home-view.tsx`, `-verification-view.tsx`) sebagai komponen presentasional dengan props eksplisit.
4. **Ekstrak `-derive.ts`** + unit test (minimal: state check-in, check-out, lintas outlet, identitas belum terhubung, pending lama).
5. **Ekstrak hook** kamera → lokasi → controller, lalu `-page.tsx`, lalu rute jadi tipis.
6. **Verifikasi akhir** (§7).

Tidak ada perubahan backend, API, skema, atau `src/lib/*`.

## 5. State, validasi & edge cases

State yang wajib terbukti sama (lewat test lama dan screenshot harness):

- **Home:**
  - bisa absen masuk;
  - sedang bekerja (bisa pulang);
  - identitas belum terhubung;
  - sesi belum selesai/perlu koreksi;
  - pending lama yang bisa dibuang;
  - loading;
  - galat jaringan persiapan.
- **Verifikasi:** tahap lokasi (akurasi baik / buruk / di luar geofence), tahap foto (capture / preview /
  galat kamera), lintas outlet (catatan kosong / terlalu panjang / valid).
- **Struk** setelah berhasil.
- **Recovery:** operasi pending dipulihkan setelah reload. Aksi ganda dicegah (`submissionInFlight`,
  `statusCheckInFlight`). Ganti identitas di tengah verifikasi membatalkan percobaan. Kamera berhenti saat tab
  disembunyikan. Lokasi di-abort saat unmount. Jam header tetap tick per menit dan berhenti saat tab tersembunyi.

Harness: kamera palsu Chromium (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`) dan
geolokasi palsu Playwright. Fixture tambahan untuk state di atas boleh ditambah di folder harness, bukan di repo.
Harness tidak boleh melakukan check-in/check-out ke sistem nyata. Semua request tetap ke fixture lokal.

## 6. Mobile / client adaptation

Tidak ada perubahan layout. Halaman absen karyawan (390×844) wajib identik piksel, termasuk dock navigasi,
tombol utama, dan sheet. Perilaku PWA (`useAppUpdateHold`, cache halaman karyawan) tidak berubah.

## 7. Kriteria terima

- **Test lama:** `-attendance.test.tsx` 39/39 lulus **tanpa mengubah file test**; `-employee-page-cache` dan
  `-employee-shell-nav` lulus.
- **Test baru:** `-location.test.ts` dan `-derive.test.ts` lulus, dengan kasus batas akurasi (10 / 50 / 150 m)
  dan state utama home.
- **Ukuran file:** `_employee.attendance.tsx` ≤ 30 baris. Tidak ada file baru > 1.000 baris (pengecualian
  `-use-attendance.ts` ≤ 1.300, dengan alasan).
- **Diff visual:** 0 piksel berbeda (di luar noise antialiasing yang juga muncul di uji stabilitas) untuk semua
  state di §5 pada 1440 dan 390.
- **Bundle:** halaman absen tetap dimuat terpisah (lazy). Total JS chunk absen tidak naik lebih dari 2% dari
  54.684 B. Peta geofence tetap lazy.
- **Gate:** `bun run typecheck`, biome pada file yang disentuh (0 error baru), dan `bun run build` lulus.
- **Peta pindah:** worker melampirkan tabel "baris asal → file tujuan" supaya review bisa memastikan tidak ada
  kode yang hilang atau berubah.

## 8. Di luar lingkup

- Mengubah perilaku, copy, desain, atau aturan absen. Memperbaiki bug yang ditemukan (dicatat saja, dikerjakan
  di slice terpisah).
- Memoisasi/optimasi render, pindah ke store/state library, atau mengubah `src/lib/*`.
- `karyawan/-workspace.tsx` dan file besar lain (slice berikutnya). Menyatukan library ikon.
- Merge PR, deploy.
