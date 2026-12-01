# Spec UX: Setup aturan presensi saat tambah organisasi & outlet (ikut R8)

**Status:** disetujui Owner 1 Des 2026 (memakai opsi D1).

## Masalah (hasil cek kode dan produksi, 1 Des)

1. **Tambah organisasi** hanya meminta nama. Aturan presensi diisi diam-diam dengan default `SchedulingDefaults`:
   - mode `kiosk`;
   - tanpa foto;
   - radius 100 m.

   Kiosk tidak tersedia di V1 (`features.kiosk_enabled=false`). Akibatnya semua karyawan Teh Poci tidak bisa absen. Datanya sudah diperbaiki 1 Des (versi aturan #3), dan default di kode sudah diubah ke `personal` di branch R8.
2. **Foto wajib** hanya tampil sebagai teks dengan catatan "hanya dapat diubah oleh pengelola konfigurasi presensi". Owner tidak bisa mengubahnya.
   - Backend sebenarnya sudah menerima `require_personal_photo` di aturan organisasi, tapi **belum** menerimanya sebagai aturan khusus outlet.
3. **"Absen keluar ditutup otomatis setelah 16 jam" belum ada di backend.**
   - Teks ini konstanta di frontend.
   - Tidak ada job yang menutup sesi: `routes/console.php` kosong, dan tidak ada command terjadwal.
   - Sesi yang lupa ditutup tetap terbuka sampai Owner menutupnya dari Rekap. Contohnya sesi Rizal pada 30 Nov.
4. **Mode absen** (Personal/Kiosk) tidak terlihat di mana pun di backoffice.
5. **Tambah outlet** hanya meminta nama, alamat, koordinat, dan radius. Foto dan aturan lain tidak bisa diatur saat outlet dibuat.

## Perilaku baru

### A. Tambah organisasi: langkah "Aturan presensi"

Setelah nama organisasi diisi, dialog yang sama menampilkan bagian **Aturan presensi** dengan pilihan:
- **Cara absen:**
  - `Dari HP karyawan` → personal, terpilih.
  - `Kiosk di outlet` dan `Campuran` tampil **nonaktif** dengan label `Belum tersedia`.
  - Opsi yang ditampilkan mengikuti fitur yang aktif di server, jadi kiosk otomatis terbuka bila `kiosk_enabled` dinyalakan.
- **Foto saat absen:** `Wajib` / `Tidak wajib`. Default `Tidak wajib`.
- **Radius absen:** default 100 m, dengan batas 10–500 m sama seperti sekarang.
- **Absen keluar otomatis:** lihat bagian D.

Semua isian bisa diubah nanti di **Outlet → Aturan organisasi**. Tombolnya `Buat organisasi`.

### B. Aturan organisasi (Outlet → Aturan organisasi)

- Baris baru **Cara absen**: pilihan seperti di A, dan hanya opsi yang tersedia yang bisa dipilih.
  - Mengganti mode ditolak bila masih ada sesi aktif. Pesannya sudah ada: `Tutup sesi presensi yang masih aktif…`.
- **Foto wajib** menjadi switch yang bisa diubah Owner. Catatan "pengelola konfigurasi presensi" dihapus.
  - Bila server mewajibkan foto secara global (`attendance_evidence.require_personal_photo=true`), switch terkunci aktif dengan teks `Diwajibkan sistem`.
- **Absen keluar otomatis**: lihat bagian D.

### C. Outlet: aturan khusus dan tambah outlet

- Detail outlet menambah aturan khusus **Foto saat absen**, dengan pilihan `Ikuti organisasi` / `Wajib` / `Tidak wajib`. Polanya sama dengan radius.
- **Tambah outlet** mendapat bagian ringkas `Aturan presensi`:
  - Radius, foto, dan absen keluar otomatis, masing-masing dengan default `Ikuti organisasi`.
  - Bagian ini bisa diciutkan supaya form tetap pendek.
- Chip di daftar outlet menampilkan nilai yang berlaku. Contoh: `Radius 35 m · Foto wajib · Tutup 12 j`.

### D. Absen keluar otomatis (butuh keputusan Owner)

**Opsi D1 (rekomendasi): dibuat sungguhan.**
- Command terjadwal setiap 15 menit menutup sesi yang terbuka lebih dari **N jam**:
  - N bisa dipilih: 8, 10, 12, 14, atau 16 jam; atau `Mati`.
  - Default 16 jam, bisa diatur per organisasi dan per outlet.
- Jam keluar dicatat sama dengan **jam masuk + N**. Sesi ditandai `administratively_resolved` dengan alasan `Ditutup otomatis` lewat jalur rekonsiliasi yang sudah ada.
- Sesi itu muncul di **Perlu ditindak/Rekap** sebagai `Perlu dicek`, supaya Owner bisa membetulkan jamnya lewat koreksi.
- Tidak ada event absen palsu. Yang dibuat adalah penyelesaian administratif dengan audit.
- **Cron Hostinger:** `crontab` tidak tersedia lewat SSH (sudah dicek 1 Des), jadi cron dipasang lewat **hPanel → Cron Jobs**.
  - Perintahnya: `cd ~/hadirinaja-staging/app && /opt/alt/php83/usr/bin/php artisan schedule:run`, dijalankan setiap menit.
  - Dipasang saat R8 dengan GO Owner.
- **Pengaman bila cron mati:** layanan yang sama (`closeOverdue`) juga dipanggil sebelum check-in karyawan itu dan saat status absennya dimuat. Dengan begitu, sesi kemarin yang terlupa tidak pernah memblokir absen hari ini.

**Opsi D2: hapus klaim yang salah.**
- Teks diganti dengan `Absen keluar yang terlupa ditutup Owner dari Rekap`.
- Ditambah R7.1, yaitu tombol `Tutup absen keluar` untuk sesi yang masih aktif hari ini.
- Lebih kecil, tapi Owner harus menutup sesi satu per satu secara manual.

## Backend

- `POST` buat organisasi menerima `attendance_policy` opsional:
  - `attendance_mode`, divalidasi terhadap mode yang tersedia: `kiosk`/`hybrid` ditolak bila `kiosk_enabled=false`;
  - `require_personal_photo`;
  - `radius_meters`;
  - `auto_checkout_hours` bila memilih D1.

  Tanpa field ini, backend memakai default `personal`.
- Endpoint sesi/fitur mengirim `available_attendance_modes`, supaya UI tidak menebak.
- Override outlet menerima `require_personal_photo` (dan `auto_checkout_hours` bila D1). `effective()` menggabungkannya seperti radius.
- **Bila D1:**
  - command `attendance:auto-close` (idempotent, dengan lock), didaftarkan di `routes/console.php`;
  - kunci konfigurasi `auto_checkout_hours`, dengan `null` = mati;
  - tes: batas jam tepat, sesi kiosk tidak terganggu, legal hold, dan proses berulang tidak menggandakan.
- **Tanpa migration:** semua pengaturan disimpan di JSON `configuration` versi aturan.

## Kriteria terima

- Organisasi baru yang dibuat lewat UI langsung bisa dipakai karyawan untuk absen dari HP. Mode tersimpan sesuai pilihan, dan kiosk tidak bisa dipilih selama nonaktif.
- Owner bisa mengubah foto wajib di aturan organisasi dan per outlet. Absen berikutnya mengikuti aturan baru, sementara sesi lama tetap memakai snapshot-nya.
- Tambah outlet bisa langsung mengisi radius, foto, dan tutup otomatis, atau mengikuti organisasi.
- Bila D1: sesi yang terbuka melewati N jam tertutup otomatis dalam ≤ 15 menit setelah batasnya dan muncul sebagai `Perlu dicek`. Bila D2: tidak ada lagi teks yang menjanjikan tutup otomatis.
- Suite backend dan frontend lulus. Screenshot 1440 dan 390. Review Owner di demo.

## Di luar lingkup

- Kiosk itu sendiri, yaitu perangkat dan PIN di outlet.
- Toleransi telat dan jendela absen masuk. Keduanya tetap tersembunyi selama organisasi tidak memakai jadwal (`ORGANIZATION_USES_SCHEDULES`).
