# Jadwal dan Permintaan karyawan: rancang ulang

Status: disetujui Owner 18 Desember 2026, termasuk ketiga rekomendasi di §1. Cabang: `feat/karyawan-jadwal-permintaan`.

Lingkup: `/scheduling` (tampilan karyawan) dan `/requests`, termasuk formulir pengajuan dan tukar shift. HP lebih dulu (390×844), tetap rapi di 320px, tablet, dan 1440px.

## 1. Pertanyaan Owner

Tiap pertanyaan punya rekomendasi. "Approve" tanpa catatan berarti semua rekomendasi dipakai.

1. **Tukar shift pindah ke Permintaan?** Rekomendasi: ya. Pengajuan, jawaban, dan riwayatnya ada di satu tempat bersama izin, lembur, dan koreksi. Di Jadwal tersisa tombol "Tukar shift" dan pemberitahuan kalau ada rekan yang menunggu jawaban.
2. **"Koreksi absen" dan "Rekonstruksi absen" digabung?** Rekomendasi: ya, jadi "Koreksi absen". Karyawan memilih tanggal, lalu sistem menentukan jenisnya. Data yang dikirim ke server tidak berubah.
3. **"Ringkasan kehadiran" di Permintaan dihapus?** Rekomendasi: ya. Riwayat absen sudah ada di Beranda. Konsekuensinya, rentang bawaan dari server di Beranda 7 hari, sedangkan ringkasan ini 14 hari. Tanggal yang masih bisa dikoreksi tetap 14 hari, lewat "Koreksi absen".

## 2. Temuan baseline

Sumber: kode di `main` (c1910e33), DB demo lokal, dan browser pada 390×844. Screenshot baseline sisi karyawan belum berhasil diambil; diambil sebelum implementasi (§7).

### Angka

| | Jadwal | Permintaan |
|---|---|---|
| Tinggi halaman, 390px | 1262px (1,5 layar) | 844px (daftar kosong) |
| Jumlah kata di layar | 124 | 31 |
| Horizontal overflow | tidak ada | tidak ada |
| Endpoint data setelah sesi siap | 4, dalam 3 tahap berurutan | 2, berurutan |
| File utama | 1.273 + 552 baris | 2.191 baris |

Di mode dev sebagian endpoint terpanggil dua kali. `StrictMode` bawaan TanStack Start menjalankan efek dua kali di dev, jadi panggilan ganda itu tidak dihitung sebagai masalah produksi. Waktu muat di build produksi: belum diukur.

### Temuan, urut dampak

Bobot: HIGH menghambat tugas atau menyesatkan, MEDIUM mengganggu pemahaman atau efisiensi.

| # | Bobot | Temuan | Bukti | Perbaikan |
|---|---|---|---|---|
| 1 | HIGH | Membuka daftar tukar shift mengunci baris organisasi, semua outlet, dan semua karyawan. Absen masuk memakai kunci pada baris yang sama, jadi bisa ikut menunggu | `ShiftChangeService.php` `listing()` → `lock()`: 3 kueri `for update`, total 7 kueri untuk 0 baris. `AttendanceService.php:489`, `:545`, `:731` | Baca tanpa kunci (slice 1) |
| 2 | HIGH | Tombol Kembali HP keluar dari halaman saat karyawan mengisi formulir, dan isian hilang | `_employee.requests.tsx`: langkah formulir disimpan di state, bukan URL | Langkah formulir punya URL dan penjaga draf |
| 3 | HIGH | Teks galat memakai `--destructive` di atas kanvas, kontras 3,17:1 (batas 4,5:1) | `-scheduling-page.tsx:744`, `:909`, `:1046` | `--danger-strong`, 5,96:1 |
| 4 | HIGH | Hari yang bermasalah hanya berlabel "Perlu dipastikan" tanpa alasan atau langkah lanjut di daftar | `-scheduling-page.tsx:1138` | Tampilkan alasan dan siapa yang dihubungi |
| 5 | MEDIUM | Halaman Jadwal memanggil `/attendance/me` setiap 5 menit dan setiap kembali ke aplikasi, hanya untuk tahu tanggal. Endpoint itu juga menghitung 7 hari kehadiran dan opsi koreksi | `-scheduling-page.tsx:395`, `:444`; `AttendanceController::personalCurrent` | Waktu server ikut di respons jadwal |
| 6 | MEDIUM | Hari tanpa jadwal menulis "Belum dijadwalkan" dua kali di baris yang sama | `-scheduling-page.tsx:1112`, `:1137` | Satu teks per hari |
| 7 | MEDIUM | Detail hari berisi data sistem: zona waktu, sumber jadwal, status outlet | `-scheduling-page.tsx:1019`, `:1022` | Hapus panel detail; info penting tampil di barisnya |
| 8 | MEDIUM | Tukar shift hanya bisa memilih shift dari minggu yang sedang dibuka | `-shift-changes.tsx`, `future` dari `days` | Formulir memuat minggu ini dan minggu depan |
| 9 | MEDIUM | Karyawan diminta memilih "sesi #123" dan membedakan koreksi dari rekonstruksi | `_employee.requests.tsx:1204`, `:1453` | Pilih tanggal dan jam, tanpa nomor sesi |
| 10 | MEDIUM | Permintaan izin dan lembur langsung batal tanpa konfirmasi, padahal tidak bisa dikembalikan. Koreksi sudah punya konfirmasi | `_employee.requests.tsx:690` | Konfirmasi untuk semua jenis |
| 11 | MEDIUM | Tombol kirim tukar shift mati tanpa menjelaskan isian yang kurang | `-shift-changes.tsx`, `disabled` tombol "Kirim permintaan" | Tombol aktif; galat tampil di isian yang kurang |
| 12 | MEDIUM | "Catat kehadiran" dan "Buka halaman absen" mengulang menu Beranda dan memuat ulang aplikasi | `-scheduling-page.tsx:854`, `:925` | Hapus |

### Kondisi live yang harus diutamakan

Spec 17 Desember mencatat semua sesi absen live berstatus tanpa jadwal, dan menurut status R14 belum ada outlet yang aktif memakai jadwal. Jadi tampilan pertama yang dilihat hampir semua karyawan adalah **"belum ada jadwal"**. Keadaan itu dirancang sebagai tampilan utama, bukan sisa.

### Cakupan tinjauan

| Domain | Status | Yang diperiksa |
|---|---|---|
| Aksesibilitas, tata letak, penulisan | Ditinjau | Kode kedua halaman, teks yang dirender di 390px |
| Tipografi, warna | Ditinjau | Token di `src/styles.css`; 14 pasangan warna dihitung dengan rumus WCAG |
| Poles visual, gerak | Sebagian | Hanya kode; tampilan bergerak belum diperiksa |
| 320px, zoom 200%, pembaca layar | Belum diverifikasi | Masuk kriteria terima |

## 3. Keputusan umum dan arsitektur

### Arah desain

- **Pembaca:** karyawan shift, memegang HP satu tangan, sering di sela kerja. Pertanyaannya "kapan saya kerja?" dan "permintaan saya sudah dijawab?".
- **Arah:** `DESIGN.md` hanya berlaku untuk backoffice. Halaman ini memakai token bawaan karyawan yang sudah live ditambah arahan Owner: bersih, minimal, tanpa subtitle, HP dulu.
- **Dial antislop:** ENERGY 1, RHYTHM 2, MOTION 1. Ini alat kerja harian, jadi tenang; ritme berubah antara satu fokus besar dan daftar rapat.
- **Ciri khas:** jam kerja sebagai tipografi utama. Format `08.00–16.00`, angka `tabular-nums`, tampil besar di shift terdekat dan konsisten di semua daftar.

| Keputusan | Alasan |
|---|---|
| Satu fokus di Jadwal: shift hari ini | Itu alasan orang membuka halaman |
| Daftar tanpa kartu per baris | Isinya seragam dan dibaca berurutan; kotak hanya menambah garis |
| Ungu hanya untuk aksi utama dan hari ini | Aksen yang jarang membuat hari ini langsung ketemu |
| Status memakai teks, warna hanya penguat | Terbaca tanpa membedakan warna |
| Ikon hanya untuk panah minggu, kembali, dan tanda masalah | Teks sudah menjelaskan sisanya |
| Tanpa animasi masuk | Data harus langsung terbaca; drawer memakai transisi bawaan |

### Pembagian isi

```
Jadwal        = kapan saya kerja (hanya baca)
Permintaan    = semua pengajuan: izin, lembur, koreksi, tukar shift
Beranda       = absen dan riwayat kehadiran (tidak diubah)
```

### Jadwal, 390px

```
Jadwal

Hari ini, Jum 18 Des
08.00–16.00                    ← text-display
Pagi · Karangawen

Rina minta tukar shift Sab, 19 Des       Jawab
                               ← hanya kalau ada

‹          14–20 Des           ›
Sen 14    08.00–16.00   Pagi
Sel 15    Libur
Rab 16    08.00–16.00   Pagi
Kam 17    13.00–21.00   Siang
Jum 18    08.00–16.00   Pagi     Hari ini
Sab 19    22.00–06.00   Malam, selesai Min
Min 20    Outlet tutup. Tanya pengelola.

[ Tukar shift ]
```

- Baris hari bukan tombol. Hari lewat memakai warna sekunder, hari ini memakai teks "Hari ini" dan tebal.
- Nama outlet hanya muncul di baris kalau karyawan punya shift di lebih dari satu outlet pada minggu itu. Nama hari libur tampil di bawah jam kalau ada.
- "Tukar shift" adalah tombol sekunder. Muncul hanya kalau minggu itu punya shift terbit yang belum dimulai.
- Kalau hari ini libur: fokusnya "Libur", lalu satu baris "Berikutnya Sab 19 Des, 08.00–16.00" bila shift itu ada di minggu yang sudah dimuat.

**Tanpa jadwal seminggu penuh** (keadaan live sekarang):

```
Jadwal

‹          14–20 Des           ›

Belum ada jadwal minggu ini.
Absen tetap bisa dicatat.
```

Tujuh baris kosong, blok hari ini, dan tombol tukar tidak ditampilkan. Panah minggu tetap ada karena minggu depan bisa saja sudah terbit.

### Permintaan, 390px

```
Permintaan                     [ Ajukan ]

Perlu jawaban Anda             ← hanya kalau ada
Tukar shift dengan Rina
Sab 19 Des, 08.00–16.00
[ Terima ]   [ Tolak ]

Menunggu
Cuti                20–22 Des
Koreksi absen       Kam 17 Des

Selesai
Lembur              Sel 15 Des   Disetujui
Izin                Sen 7 Des    Ditolak
Tampilkan semua
```

- Filter Semua/Diproses/Selesai dihapus; pengelompokan sudah menjawabnya. "Selesai" menampilkan 10 terbaru, sisanya lewat "Tampilkan semua".
- Baris riwayat adalah tombol yang membuka detail (drawer di HP, panel samping mulai 768px).
- Detail: tanggal, alasan, jam asli dan jam usulan (koreksi), bukti (koreksi), keputusan berikut alasannya, dan "Batalkan permintaan" selama menunggu. Nomor sesi dan field yang mengulang judul dihapus.

### Ajukan

Satu layar pilihan, lalu satu formulir. Setiap langkah punya URL, jadi tombol Kembali HP mundur satu langkah.

```
/requests?buat=pilih       Izin, sakit, atau cuti · Lembur · Koreksi absen · Tukar shift
/requests?buat=izin        Jenis (Izin / Sakit / Cuti) · Mulai · Sampai · Alasan
/requests?buat=lembur      Tanggal · Mulai · Selesai · Alasan
/requests?buat=koreksi     Tanggal → Jam masuk · Jam keluar · Alasan
/requests?buat=tukar       Shift saya · Tukar atau minta pengganti · Rekan · Shift rekan · Alasan
```

- Judul halaman berubah sesuai formulir, misalnya "Ajukan lembur". Tombol kirim: "Kirim permintaan".
- Tautan koreksi yang sudah ada dari Beranda (`correction`, `workDate`, `outletId`, `sessionId`, dan seterusnya) dan `#request-<id>` tetap berfungsi.

## 4. Detail implementasi

### Slice 1: backend (worker High)

1. `ShiftChangeService::listing()` membaca tanpa `lockForUpdate` dan tanpa menulis. Permintaan yang lewat batas ditampilkan `expired` dari perhitungan waktu. Sekarang status `expired` dan catatan auditnya hanya ditulis oleh `listing()` dan `respond()`, sedangkan `PlannerNotificationService::queueExpired()` hanya mengirim notifikasi. Penulisan status dipindah ke `queueExpired()`, dalam transaksi yang sama dengan notifikasinya. `respond()` tidak berubah.
   - Perubahan dari versi yang disetujui (menunggu konfirmasi Owner saat review slice 1): `queueExpired()` tidak menulis catatan audit. `scheduling_change_events.actor_user_id` wajib berisi pengguna, sedangkan kedaluwarsa dikerjakan sistem. Waktu dan status kedaluwarsa tetap tersimpan di `shift_change_requests`. Alternatifnya migrasi supaya audit menerima pelaku sistem.
   - Syarat: cron scheduler di live `[BELUM PASTI]`, sama seperti catatan spec 17 Desember. Kalau cron mati, tampilan tetap benar, tetapi status di database dan notifikasi kedaluwarsa tertunda. Periksa sebelum deploy.
2. `present()` mengambil nama karyawan, outlet, dan entri jadwal secara massal. Jumlah kueri tetap, tidak bertambah per baris.
3. `GET /management/scheduling/me/week` menambah `server_time` (ISO 8601 UTC). Field lama tidak berubah.
4. `GET me/changes` menambah `employee_id` milik karyawan yang login, supaya Permintaan bisa membedakan pengaju dan penerima tanpa endpoint ketiga. Ditambahkan saat slice 2.
5. Tanpa migrasi. `lock()` di `create()` dan `respond()` tidak diubah.

### Slice 2: Permintaan (worker High)

Pecah `_employee.requests.tsx` ke `src/routes/-employee-requests/`:

| File | Isi |
|---|---|
| `-page.tsx` | Memilih daftar atau formulir dari URL |
| `-list.tsx`, `-detail.tsx` | Daftar berkelompok dan detail |
| `-form-leave.tsx`, `-form-overtime.tsx`, `-form-correction.tsx`, `-form-swap.tsx` | Satu formulir per jenis |
| `-data.ts` | Tipe, pemanggil API, penggabungan dua sumber jadi satu daftar |
| `-submit.ts` | Kunci idempoten dan hasil yang belum pasti |
| `-labels.ts` | Judul, status, dan pesan galat |

- Halaman daftar memuat `/attendance/me/requests` dan `/management/scheduling/me/changes` **bersamaan**. Gagal salah satu tidak menyembunyikan yang lain.
- `/attendance/me/effective` hanya dimuat saat formulir koreksi dibuka, atau saat datang dari tautan koreksi.
- Formulir tukar memuat minggu ini dan minggu depan bersamaan, lalu `changes/options` setelah shift dipilih. Jawaban yang terlambat dari pilihan lama diabaikan, seperti sekarang.
- Formulir koreksi mencocokkan tanggal dengan `correction_options`. Ada sesi berarti koreksi sesi; tidak ada sesi berarti rekonstruksi. Kalau satu tanggal punya lebih dari satu pilihan, tampilkan jam masuk dan outletnya, tanpa nomor sesi.
- Lembur: `attendance_session_id` opsional di server dan tidak lagi diminta di formulir.
- `-shift-changes.tsx` dihapus setelah semua perilakunya pindah.

### Slice 3: Jadwal (worker Medium, setelah slice 2)

Pecah tampilan ke `src/routes/-employee-schedule/` (`-page.tsx`, `-today.tsx`, `-week.tsx`, `-data.ts`).

- Hapus panggilan `/management/scheduling/context` dan `/attendance/me`. Peran diambil dari sesi; `employee_id` dan zona waktu dari respons jadwal.
- `me/week` dan `me/changes` dimuat bersamaan. Minggu pertama ditebak dari jam perangkat di `Asia/Jakarta`, lalu dikoreksi kalau `server_time` menunjukkan minggu lain dan karyawan belum memilih minggu.
- Cache per minggu memakai `useSwr`. Setelah minggu ini tampil, minggu depan dimuat di latar.
- Pembaruan saat kembali ke aplikasi hanya kalau data berumur lebih dari 30 detik. Polling 5 menit dihapus; pergantian hari dihitung dari selisih waktu server.
- Pengalihan Owner dan Supervisor ke `/jadwal`, `#kebijakan` ke `/outlet`, dan tautan notifikasi `?week=` tetap berfungsi.
- "Jawab" membuka `/requests`; "Tukar shift" membuka `/requests?buat=tukar&week=<senin>`. Keduanya navigasi tanpa muat ulang.

### Teks

| Sekarang | Jadi |
|---|---|
| Permintaan saya | Permintaan |
| Belum dijadwalkan | Belum ada jadwal |
| Hari libur terkonfirmasi | Libur |
| Perlu dipastikan (outlet tutup) | Outlet tutup. Tanya pengelola. |
| Perlu dipastikan (lainnya) | Jadwal bermasalah. Tanya pengelola. |
| Menunggu penerima | Menunggu jawaban {nama} |
| Dibalik | Koreksi dibatalkan pengelola |
| Penggantian shift | Minta pengganti |
| Waktu masuk efektif | Jam masuk |

`attendance_policy_missing` pada hari tanpa shift tidak ditampilkan sebagai masalah. Di data demo, alasan ini membuat Senin sampai Kamis terlihat bermasalah padahal karyawan memang tidak dijadwalkan.

### Ukuran

- `text-title` judul, `text-display` jam hari ini, `text-body` isi, `text-label` label, `text-caption` hanya info sekunder. Input minimal 16px di HP supaya iOS tidak memperbesar layar.
- Jarak 8px di dalam kelompok, 24px antar kelompok. Baris hari minimal 48px; target sentuh minimal 44px dengan jarak antar tombol minimal 8px.
- Konten memakai lebar kerangka karyawan yang ada (maksimal 48rem). Mulai 768px formulir memakai dua kolom untuk pasangan tanggal atau jam, dan detail menjadi panel samping.

## 5. Keadaan, validasi, dan kasus tepi

| Keadaan | Perilaku |
|---|---|
| Muat pertama | Judul langsung tampil; kerangka seukuran isi akhir supaya layout tidak lompat |
| Kunjungan ulang | Data terakhir langsung tampil, diperbarui di latar |
| Gagal memuat, ada data lama | Data lama tetap tampil dengan "Jadwal belum diperbarui. Coba lagi" |
| Gagal memuat, tanpa data | "Jadwal belum dapat dimuat." dan tombol "Coba lagi" |
| Belum ada permintaan | "Belum ada permintaan." Tombol "Ajukan" sudah di atas |
| Akun belum terhubung atau bukan Karyawan | Penjelasan dan siapa yang dihubungi; tombol "Ajukan" tidak tampil |
| Shift lewat tengah malam | "22.00–06.00", diikuti "selesai Min" |
| Satu tanggal punya dua catatan | "Jadwal bermasalah. Tanya pengelola."; tidak memilih salah satu diam-diam |
| Isian kurang atau salah | Galat tepat di bawah isian, fokus pindah ke isian pertama yang salah |
| Tanggal "Sampai" sebelum "Mulai" | Ikut digeser saat "Mulai" berubah; diperiksa lagi saat kirim |
| Batas koreksi lewat | Tanggal tetap terlihat, tidak bisa dipilih, dengan alasannya |
| Zona waktu HP beda dari outlet | Petunjuk jam hanya tampil dalam kondisi ini |
| Kategori Sakit | Petunjuk "Tidak perlu menulis diagnosis." |
| Kembali dengan isian terisi | Konfirmasi "Buang isian?" dengan "Buang" dan "Lanjut mengisi" |
| Tombol kirim ditekan dua kali | Satu pengiriman; kunci idempoten sama |
| Jaringan putus setelah kirim | "Pengajuan belum dipastikan" dan "Periksa status", memakai kunci yang sama |
| Permintaan berubah saat dijawab (409) | Pesan server tampil dan daftar dimuat ulang |
| Terima tukar shift | Konfirmasi menyebut shift yang dilepas dan didapat, karena jadwal dua orang berubah |
| Batalkan permintaan | Konfirmasi untuk semua jenis |

## 6. Adaptasi mobile

- Satu kolom di bawah 768px, dapat dipakai penuh di 320px dan zoom 200% tanpa geser samping.
- Formulir adalah halaman, bukan dialog, supaya keyboard HP tidak menutup tombol kirim. Tombol kirim mengikuti alur isi, di atas bilah menu bawah dan area aman.
- Tanggal dan jam memakai pemilih bawaan HP. Pilihan Izin/Sakit/Cuti memakai radio yang terlihat semua.
- Tidak ada fungsi yang hanya muncul saat hover. Tidak ada perubahan native atau Capacitor.

## 7. Kriteria terima

**Sebelum implementasi:** screenshot dan waktu muat baseline dari build produksi lokal, untuk kedua halaman.

**Fungsi**
- Semua jenis permintaan bisa dikirim, dilihat, dan dibatalkan. Payload ke server sama dengan sekarang, kecuali `attendance_session_id` lembur yang tidak lagi dikirim.
- Tombol Kembali mundur satu langkah di setiap formulir. Isian tidak hilang tanpa konfirmasi.
- Tautan lama (`?week=`, tautan koreksi, `#request-<id>`) membuka tempat yang benar.

**Performa** (build produksi, data demo sama, median 5 kali)
- Data tampil 3 kali lebih cepat dari baseline di kedua halaman. Kalau target tidak tercapai, angkanya dilaporkan apa adanya beserta penyebabnya.
- Setelah sesi siap: Jadwal 2 endpoint dalam 1 tahap (sekarang 4 dalam 3). Permintaan 2 endpoint dalam 1 tahap.
- `GET me/changes`: 0 kueri `for update`, dan jumlah kueri sama untuk 1 dan 50 baris.

**Tampilan**
- Jadwal seminggu penuh tampil dalam satu layar 390×844 tanpa scroll untuk karyawan satu outlet, di luar pemberitahuan tukar shift.
- Keadaan tanpa jadwal: maksimal 25 kata di luar menu.
- Tanpa overflow di 320, 390, 768, dan 1440px. Semua target sentuh minimal 44px. Semua teks minimal 4,5:1.
- Semua alur selesai hanya dengan keyboard; fokus terlihat dan kembali ke pemicu setelah drawer ditutup.
- Delivery Gate antislop lolos, dengan catatan klik per elemen.

**Uji otomatis**
- Skenario di `-requests-context`, `-scheduling-context`, `-shift-changes`, dan `-employee-page-cache` tetap tercakup. Uji yang berubah karena desain dicatat alasannya satu per satu.
- Uji baru: URL tiap langkah, penjaga draf, penggabungan dua sumber, gagal sebagian, shift lewat tengah malam, minggu tanpa jadwal, dan koreksi jam perangkat.
- Backend: daftar tanpa kunci, tampilan kedaluwarsa, status dan notifikasi kedaluwarsa tertulis tepat sekali, jumlah kueri tetap, isolasi antar organisasi.
- typecheck 0 error, biome tanpa temuan baru, PHPUnit terfokus lulus.

## 8. Urutan kerja dan di luar lingkup

| Slice | Isi | Worker | Commit |
|---|---|---|---|
| 1 | Backend: baca tanpa kunci, `server_time` | Hydrogen High | 1 |
| 2 | Permintaan dan semua formulir | Hydrogen High | 1 |
| 3 | Jadwal | Hydrogen Medium | 1 |

Berurutan, karena slice 2 dan 3 memakai hasil slice sebelumnya. Tiap slice berhenti untuk ditinjau Owner sebelum commit. Saat deploy, backend naik lebih dulu; frontend tetap memakai jam perangkat kalau `server_time` belum ada.

**Di luar lingkup:**
- Beranda/absen, Profil, dan menu bawah.
- Angka pemberitahuan di menu Permintaan.
- Jenis permintaan baru, lampiran untuk izin sakit, dan sisa cuti.
- Aturan persetujuan, tukar shift antar outlet, dan halaman backoffice.
- Push, merge, dan deploy; masing-masing butuh izin terpisah.
