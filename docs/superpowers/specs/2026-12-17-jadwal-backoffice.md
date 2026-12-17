# Jadwal di backoffice + pembersihan awal

Status: draf, menunggu Approve Owner (2026-12-17).

## 1. Keputusan Owner (17 Des 2026, lewat popup)

1. **Pembersihan:** hapus semua kode yang tidak dipakai versi live. `/ui-kit` tetap ada, tapi hanya di DEV.
2. **API:** hapus endpoint yang datanya 0 dan UI-nya hilang, yaitu pola mingguan lama, pengecualian, dan business-units. Legal hold, `/health`, dan `pin/verify` tetap ada. Tabel DB tidak dihapus.
3. **Cara menjadwal:** satu planner mingguan per outlet. Perubahan tersimpan otomatis sebagai draf, lalu **Terbitkan** membuatnya berlaku. Pola mingguan dan pengecualian lama dihapus dari UI dan API.
4. **Mulai berlaku:** Owner mengaktifkan sendiri per outlet lewat "Mulai pakai jadwal", mulai Senin berikutnya.
5. **Shift dan hari libur:** diatur di halaman Jadwal. Nama shift bebas.
6. **Menu:** grup Absen, urutannya Hari ini · **Jadwal** · Perlu ditindak · Rekap.
7. **Target staf:** opsional per outlet. Kalau kosong, tidak ada pengecekan. Kekurangan staf hanya berupa peringatan dan tetap bisa diterbitkan setelah dikonfirmasi. Aturan khusus Cepat Kopi dihapus.
8. **Absen tanpa jadwal:** tetap diterima, ditandai "Tanpa jadwal", dan durasinya dihitung mentah.
9. **Cek berkala:** peringatan tampil di Hari ini dan di atas halaman Jadwal, dengan tombol langsung ke minggu yang bermasalah.

## 2. Temuan baseline

### Data live (SELECT saja, 17 Des 09.xx WIB)

| | Cepat Kopi (tenant 1) | Teh Poci (tenant 2) |
|---|---|---|
| Outlet aktif | 2 (Kaliceret, Karangawen) | 3 (Karangawen, Sugihmanik, Kaliceret) |
| Karyawan dengan penugasan aktif | 7 | 6 |
| Sesi absen sejak go-live | 106, **100% `unscheduled`** | 78, **100% `unscheduled`** |
| Template shift | 5 (nama berisi hari: "Senin–Kamis 08:00–16:00", dll.) | 0 |
| `schedule_weeks` | 2 draf minggu 23 Nov, 0 entri, tidak pernah terbit | 0 |
| `weekly_planner_start_on` | NULL di semua outlet | NULL |
| `weekly_schedule_rules` / `schedule_exceptions` | 0 / 0 | 0 / 0 |
| Kalender outlet | 1 versi per outlet | 1 versi per outlet |
| Hari libur | 0 | 0 |
| Supervisor | 0 | 0 |

Akibatnya, rumus jam kerja sesuai jadwal (R9) belum pernah berlaku, dan semua durasi di Rekap masih mentah.

### Kode

- **Halaman live:** jadwal manajer ada di `/scheduling` (`-scheduling-page.tsx`, 3.406 baris; `-weekly-planner.tsx`, 808; `-shift-templates.tsx`, 505). Halaman ini layar penuh dengan desain lama dan tidak ada di menu backoffice. Rute yang sama juga dipakai jadwal karyawan (`_employee.scheduling.tsx`).
- **Prototipe:** `dev-backoffice-jadwal.tsx` (901 baris) memakai data contoh dan tersembunyi di build produksi.
- **Backend planner** (`WeeklyPlannerService.php`, `PlannerStaffingService.php`):
  - Yang sudah benar: draf/terbit per outlet per minggu (mulai Senin), `lock_version` (409 kalau versi berubah), kunci idempoten, larangan mengubah hari yang sudah lewat atau shift yang sudah mulai, larangan menghapus entri historis, cek bentrok dengan outlet lain, `schedule_snapshot` saat terbit, dan cutover hanya bisa Senin berikutnya oleh Owner.
  - Yang masih terkunci ke pilot Cepat Kopi: `SHIFTS` (pagi/tengah/sore dengan jam tetap), target 1/1/1 di hari biasa dan 2/2 di akhir pekan, larangan shift tengah di akhir pekan, profil `cepat_kopi`, dan Terbitkan ditolak kalau ketiga shift itu belum dikonfigurasi.
- **Resolver** (`EffectiveScheduleResolver`) memakai pola mingguan lama + pengecualian sebelum cutover, lalu entri planner setelah cutover.
- **Pengingat:** `remindDue` hanya dikirim ke **Supervisor** (sedangkan di live jumlahnya 0) setiap Jumat 09.00. Scheduler Laravel (`planner:notifications-dispatch`, `attendance:auto-close`) butuh cron di Hostinger `[BELUM PASTI apakah cron sudah terpasang]`.
- **Kode mati di frontend:** 130 file, sekitar 34.700 baris, tidak terjangkau dari rute live. Dihitung dengan analisis import statis (`reach.mjs`). Rute DEV, `dashboard-*`, `ui-kit`, dan komponen rute yang cuma redirect tidak dihitung sebagai titik masuk.
  - Komponen di balik rute redirect: `-approvals-page` (2.129 baris), `-workspace-page` (1.423), `-access-page` (1.169), `-reports-audit-page` (860), `-reports-index-page` (859), `-member-administration`, `-organization-experience`, `-email-change-link`, `-settings-page`, `-owner-password-reset`, beserta file `-*-search.ts`.
  - Sisa template: `dashboard-1/2/3`, `-dashboard-3-page`, dan komponen landing page (`hero`, `pricing-section`, `footer`, `header*`, `logo-cloud`, `team-section`, `metrics-section`, `cta-section`, `news-section`, `support-section`, `infrastructure-section`, `logos-section`, ikon sosial).
  - Prototipe DEV: `dev-backoffice-*` (kecuali file yang di-import halaman live), `dev-employee-*`, `dev-scheduling-preview`, dan `-employee-*-prototype`.
  - Sisanya: `components/r2c`, `components/backoffice/backoffice-session`, `lib/offline-backoffice-api`, `lib/backoffice-jadwal`, `scheduling-toolbar`, `backoffice-blocks`, `lib/motion`, `lib/policy-presentation`, `lib/audit-time`, dan 22 komponen `components/ui` yang tidak dipakai. Komponen `ui` ini disimpan karena merupakan basis shadcn dan dipakai UI kit.
  - Halaman live masih meng-import file dari folder `dev-backoffice-{rekap,karyawan,lainnya}`. File-file ini dipindahkan, bukan dihapus.
- **API tanpa pemanggil dari frontend live:** `business-units` (POST/PUT, hanya dipakai halaman mati), `weekly-rules`, `exceptions`, `resolve` `[dicek ulang di slice 0]`. Endpoint legal hold (7), `/v1/health`, dan `kiosk/pin/verify` tidak dipanggil tapi **tetap ada** (keputusan #2).

## 3. Keputusan umum & arsitektur

```
Backoffice (Owner, Supervisor sesuai outlet yang dipegang)
  Absen
    Hari ini      ← kartu "Jadwal perlu dicek" (slice 3)
    Jadwal  (baru, /jadwal)
      [Outlet ▾] [‹ Minggu ini ›]  status: Belum aktif | Draf | Terbit | Ada perubahan belum terbit
      Tabel karyawan × Sen..Min, tiap kotak: Shift | Libur | kosong
      Salin minggu lalu · Terbitkan
      Panel: Shift · Hari libur · Target staf (opsional)
    Perlu ditindak
    Rekap
Karyawan: /scheduling tetap halaman jadwal karyawan (read-only + tukar shift)
```

- **Satu sumber jadwal:** hanya planner mingguan. Resolver membaca entri planner yang sudah terbit, ditambah kalender outlet dan hari libur. Cabang pola mingguan lama dan pengecualian dihapus dari resolver (datanya 0).
- **Satu tempat:** semua pengaturan jadwal manajer pindah ke `/jadwal`. Manajer yang membuka `/scheduling` diarahkan ke `/jadwal`, sedangkan karyawan tetap di `/scheduling`.
- **Draf otomatis:** setiap perubahan kotak disimpan ke draf (debounce sekitar 800 ms, `expected_version`, kunci idempoten per perubahan). Terbitkan memakai endpoint `publish` yang sudah ada.
- **Mulai pakai jadwal:** kartu di outlet yang belum aktif. Owner menyusun minggu pertama (Senin berikutnya), lalu "Terbitkan dan mulai pakai jadwal" memanggil `publish` dengan `activate_cutover: true`.

## 4. Detail implementasi

### Slice 0: pembersihan (frontend dan backend, tanpa perubahan perilaku)

- Hapus file mati dari daftar §2, kecuali `components/ui/*`.
- Rute redirect tetap ada (supaya link lama masih berfungsi), tapi `component:` dan import komponen lamanya dibuang.
- Pindahkan file yang di-import halaman live keluar dari `dev-backoffice-{rekap,karyawan,lainnya}/` ke folder rute produksinya (`rekap/`, `karyawan/`, `lainnya/`). Setelah itu hapus rute dan folder `dev-backoffice-*`.
- `/ui-kit`: `beforeLoad` melempar `notFound()` di PROD, sama seperti rute DEV lain. Katalog dan demo dirapikan dari komponen yang dihapus. Komponen hanya dihapus dari demo kalau komponennya memang dihapus.
- Hapus `dashboard-1/2/3` dan komponen landing.
- Backend:
  - Hapus route dan method controller untuk `business-units` (POST/PUT). `GET` dicek dulu: tetap ada kalau dipakai halaman Outlet atau Karyawan.
  - Hapus `weekly-rules`, `exceptions`, dan `resolve` kalau tidak dipanggil.
  - Hapus service atau test yang hanya melayani endpoint itu.
  - Tabel tetap ada.
- Pastikan `src/routeTree.gen.ts` dibuat ulang. Tidak ada rute produksi yang hilang selain yang memang dihapus.

### Slice 1: backend planner umum

- **Migration aditif:** kolom `outlets.planner_min_staff` JSON nullable, berisi `{ "1": n, …, "7": n }` (ISO weekday). `null` berarti tanpa target.
- `PlannerStaffingService`:
  - Hapus `SHIFTS`, `CEPAT_KOPI_*`, profil `cepat_kopi`, `weekend_starts_on`, dan pembagian pagi/tengah/sore.
  - `report()` menghitung jumlah orang berstatus `work` per tanggal dibanding target hari itu. Hasilnya `deficits[]`, ditambah `checksum` yang sudah ada.
  - Kalau target kosong, `enabled=false` dan Terbitkan **tidak** ditolak.
- `WeeklyPlannerService`:
  - Hapus validasi aturan akhir pekan Cepat Kopi dan syarat "Konfigurasikan shift pagi, tengah, dan sore".
  - Field `staffing` di draf dihapus dari kontrak, karena target sekarang milik outlet.
  - Validasi tanggal lewat, bentrok, penugasan outlet, dan versi shift tetap seperti sekarang.
- **Endpoint baru:**
  - `PUT /management/scheduling/outlets/{outlet}/min-staff`, hanya Owner, dengan alasan (audit).
  - `GET /management/scheduling/health`, berisi per outlet yang dapat diakses: `active` (punya cutover), status minggu ini dan minggu depan (`none|draft|published|published_with_draft`), karyawan aktif tanpa entri di minggu yang sudah terbit, jumlah sesi `unscheduled` minggu ini, dan `deficits` minggu depan.
- **Resolver:** hapus cabang `weekly_schedule_rules` dan `schedule_exceptions`.
- **Pengingat Jumat 09.00:** dikirim ke Owner **dan** Supervisor untuk outlet aktif yang minggu depannya belum terbit.
- **Template shift:** endpoint yang ada tetap dipakai. Tambah `archive`, supaya template yang sudah dipakai tidak hilang dari riwayat, kalau belum ada `[dicek di slice 1]`.
- **Test:** PHPUnit untuk target per hari (kosong, kurang, cukup), terbit dengan kekurangan staf + checksum, cutover per outlet, health, pengingat ke Owner, dan resolver tanpa cabang lama. Test lama yang menguji aturan Cepat Kopi diperbarui atau dihapus.

### Slice 2: halaman Jadwal (frontend)

- Rute `/jadwal` di backoffice shell. Masuk menu grup Absen setelah Hari ini, dengan judul dokumen "Jadwal".
- **Header:** pilih outlet (outlet yang diingat dari kunjungan terakhir, atau outlet pertama), navigasi minggu (‹ Minggu ini ›, label "15–21 Des"), dan chip status.
- **Tabel:**
  - Baris = karyawan dengan penugasan aktif di outlet itu pada minggu tersebut. Kolom = Sen–Min. Tanggal tutup outlet dan hari libur diberi tanda di kepala kolom.
  - Klik kotak membuka popover berisi daftar shift ("Pagi 08:00–16:00"), Libur, Kosongkan, dan "+ Shift baru".
  - Pilih banyak kotak lalu isi sekaligus (Shift+klik atau seret).
  - Kotak di tanggal lewat atau shift yang sudah mulai: terkunci, tetap terlihat, dengan tooltip "Sudah berjalan".
  - Ringkasan per hari di bawah tiap kolom: jumlah orang dibanding target (kalau ada target).
- **Aksi:**
  - "Salin minggu lalu" menyalin dari minggu terbit terakhir. Kalau tidak ada, tombol nonaktif dengan alasan.
  - "Terbitkan" membuka dialog ringkasan: N perubahan, karyawan yang akan diberi tahu, dan peringatan kekurangan staf beserta konfirmasinya.
  - Setelah terbit, status menjadi "Terbit" dan muncul toast.
- **Belum aktif:** kartu "Mulai pakai jadwal di <Outlet>" muncul di atas tabel minggu Senin berikutnya. Tombol Terbitkan berubah menjadi "Terbitkan dan mulai pakai jadwal". Supervisor tidak melihat tombol ini dan mendapat teks "Minta Owner mengaktifkan".
- **Panel Shift:** daftar template, tambah, ubah jam (versi baru berlaku mulai tanggal yang dipilih), dan arsip.
- **Panel Hari libur:** hari buka per outlet (kalender) dan hari libur nasional/perusahaan.
- **Panel Target staf:** 7 angka per outlet. Kosong berarti tanpa target.
- **Supervisor:**
  - Hanya outlet yang dipegang.
  - Boleh mengubah draf dan menerbitkan.
  - Panel Shift, Hari libur, dan Target staf hanya bisa dilihat.
- **`/scheduling`:**
  - Cabang manajer di `-scheduling-page.tsx` dihapus, dan manajer di-redirect ke `/jadwal`.
  - File ini jadi khusus karyawan (dipecah bila perlu).
  - `-weekly-planner.tsx`, `-shift-templates.tsx`, dan `settings_.shift-templates` / `settings_.outlet-calendar` diganti komponen baru. Rute lama diarahkan ke `/jadwal`.
- **UI kit:** tambahkan komponen blok baru (kotak jadwal, chip status minggu) ke `/ui-kit` sesuai aturan repo.

### Slice 3: cek berkala

- **Hari ini:** kartu "Jadwal perlu dicek" tampil kalau `health` menemukan salah satu kondisi berikut, masing-masing satu baris dengan tombol ke `/jadwal?outlet=&week=`:
  - Minggu depan belum terbit (mulai Kamis).
  - Ada draf yang belum diterbitkan.
  - Ada karyawan tanpa jadwal di minggu terbit.
  - Ada sesi "Tanpa jadwal" minggu ini.
  - Ada kekurangan staf minggu depan.
- **Halaman Jadwal:** daftar yang sama di atas tabel, difilter ke outlet yang sedang dibuka. Outlet lain yang bermasalah ditandai titik di pemilih outlet.
- **Rekap dan Hari ini:** sesi `unscheduled` di outlet aktif diberi label "Tanpa jadwal" (label sudah ada) beserta tautan ke kotak jadwal tanggal itu.

## 5. State, validasi & edge cases

| Kasus | Perilaku |
|---|---|
| Outlet belum aktif | Kartu Mulai pakai jadwal. Minggu ini tidak bisa dijadwalkan, paling cepat Senin depan. |
| Draf diubah dua orang sekaligus | 409 "Jadwal baru saja diubah orang lain." Draf dimuat ulang, perubahan lokal yang belum tersimpan ditampilkan untuk diulang. |
| Simpan draf gagal (offline) | Kotak diberi tanda "Belum tersimpan". Dicoba ulang otomatis saat online, dan Terbitkan nonaktif sampai semua tersimpan. |
| Terbitkan saat versi berubah | 409. Ringkasan dimuat ulang, lalu minta konfirmasi lagi. |
| Kekurangan staf | Peringatan dan checkbox "Tetap terbitkan". Checksum dikirim, dan kalau checksum berubah, dialog dimuat ulang. |
| Tanggal lewat / shift sudah mulai | Kotak terkunci. Backend tetap menolak (409) kalau dipaksa. |
| Karyawan baru ditugaskan di tengah minggu | Hanya tanggal setelah `effective_from` yang bisa diisi. Tanggal sebelumnya abu-abu. |
| Karyawan diarsipkan atau dipindah outlet | Tidak muncul lagi di minggu berikutnya. Entri historis tetap ada. |
| Karyawan di dua outlet | Backend menolak bentrok jam. Pesannya menyebut outlet lain. |
| Shift lewat tengah malam | Ditampilkan "22:00–06:00 (+1)". Bentrok dengan hari berikutnya dicek backend. |
| Outlet tutup atau hari libur | Kolom ditandai. Mengisi shift tetap boleh, dengan peringatan "Outlet tutup". |
| Template shift diubah jamnya | Versi baru berlaku dari tanggal yang dipilih. Jadwal yang sudah terbit tetap memakai snapshot. |
| Belum ada template shift (Teh Poci) | Tabel menampilkan ajakan "Buat shift pertama" sebelum kotak bisa diisi. |
| Salin minggu lalu dengan karyawan yang sudah tidak ditugaskan | Karyawan itu dilewati, dengan info jumlah yang dilewati. |
| Tukar shift karyawan saat ada draf | Backend menolak ("Selesaikan draf…"). Halaman Jadwal menampilkan permintaan yang menunggu. |
| Absen tanpa jadwal di outlet aktif | Tetap diterima dan ditandai. Masuk daftar cek berkala. |
| Izin | Owner: semua. Supervisor: outlet yang dipegang, tanpa aktivasi, shift, hari libur, atau target. Karyawan: tidak bisa membuka `/jadwal` (redirect ke beranda). |
| Kosong | Outlet tanpa karyawan: "Belum ada karyawan di outlet ini" dengan tautan ke Karyawan. |

## 6. Mobile (390×844)

- Tabel berubah menjadi daftar per hari: pilih hari lewat chip Sen–Min yang bisa digeser, lalu tampil daftar karyawan dengan shift masing-masing. Ketuk baris untuk membuka bottom sheet pilihan shift.
- Terbitkan berupa tombol penuh di bawah. Status minggu tampil di header.
- Panel Shift, Hari libur, dan Target staf berupa sheet.
- Target sentuh minimal 44 px. Tidak ada geser horizontal di level halaman (`scrollWidth ≤ clientWidth`).

## 7. Kriteria terima

- **Slice 0:**
  - `reach.mjs` menunjukkan 0 file mati di luar `components/ui/*`.
  - Typecheck bersih, Vitest penuh lulus (kecuali 2 test flaky yang sudah diketahui, yang harus lulus saat dijalankan terpisah), PHPUnit lulus.
  - Semua rute live dan redirect lama tetap berfungsi (`-production-routes`, `-legacy-redirects`).
  - Bundle produksi tidak berisi `dashboard`, `hero`, atau `pricing`.
- **Slice 1:**
  - PHPUnit untuk semua kasus §4 slice 1.
  - Tidak ada lagi string `cepat_kopi`, `morning`, `middle`, atau `evening` di service planner.
  - Migration aditif dan bisa di-rollback.
- **Slice 2:**
  - Vitest untuk adapter (payload draf, terbit, cutover), state tabel (terkunci, kosong, belum tersimpan, 409), dan izin Supervisor.
  - Screenshot 1440 dan 390 untuk: belum aktif, draf, terbit, ada perubahan belum terbit, dialog terbit dengan kekurangan staf, panel Shift, dan tampilan Supervisor.
  - `scrollWidth > clientWidth` = false.
- **Slice 3:**
  - Vitest untuk kartu Hari ini di tiap kondisi.
  - PHPUnit untuk `health`.
  - Tautan dari kartu membuka outlet dan minggu yang tepat.
- **Deploy:** backup terverifikasi sebelum migration. Migration hanya yang aditif. Smoke test baca-saja.

## 8. Di luar lingkup

- Menghapus tabel `weekly_schedule_rules` dan `schedule_exceptions` (hanya endpoint dan kodenya yang dihapus).
- Legal hold bukti absen, `/health`, dan `pin/verify` kiosk.
- Menjadwalkan ulang data masa lalu. Minggu sebelum cutover tetap "Tanpa jadwal".
- Membuat jadwal atau template untuk Owner. Gue tidak menerbitkan atau mengisi jadwal live.
- Pindah ke domain produksi. Memasang cron Hostinger dikerjakan terpisah kalau ternyata belum ada `[BELUM PASTI]`.
