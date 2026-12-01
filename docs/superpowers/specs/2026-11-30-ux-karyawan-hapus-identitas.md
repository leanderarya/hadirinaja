# Spec UX Karyawan: Hapus permanen identitas (opsi B)

**Status:** konsep B dan spec ini disetujui Owner pada 30 Nov.

## Masalah

- Karyawan yang punya riwayat nyata hanya bisa **diarsipkan**. Contohnya Arya Ajisadda: 1 cuti yang disetujui (30 Nov) dan 1 jadwal yang sudah terbit (23 Nov).
- Owner ingin tetap punya opsi hapus permanen.
- Dialog sekarang tidak menjelaskan alasannya. Teks seperti "1 catatan lain" tidak jelas maksudnya, dan akun serta undangan ikut terhitung sebagai riwayat.

## Keputusan

Opsi B: identitas dihapus permanen, angka riwayat tetap ada.
- Rekap dan gaji periode lampau **tidak berubah**.
- Pengaman database untuk catatan absen (trigger append-only) **tidak dilonggarkan**.

## Perilaku

### Tiga jalur di detail karyawan (Owner saja)

| Kondisi | Aksi utama | Aksi sekunder |
|---|---|---|
| Tidak punya riwayat nyata | `Hapus karyawan`, hapus bersih seperti sekarang | – |
| Punya riwayat nyata | `Arsipkan karyawan` | link merah `Hapus permanen…` |
| Sudah terarsip (tab Arsip) | `Pulihkan` | link merah `Hapus permanen…` |

### Riwayat nyata vs data pengaturan

Hanya **riwayat nyata** yang menahan hapus bersih:
- absen
- pengajuan cuti/izin/lembur
- koreksi
- finalisasi
- jadwal planner yang tanggalnya **sudah lewat**

**Data pengaturan** dibersihkan otomatis dan tidak lagi memaksa arsip:
- akun karyawan tertaut (perannya karyawan saja)
- undangan
- PIN atau kode PIN
- aturan jadwal mingguan
- pengecualian jadwal dan entri planner **mulai hari ini dan seterusnya**

### Dialog "Hapus permanen Arya Ajisadda?"

- Ringkasan dalam bahasa yang jelas, tanpa label "catatan lain": `Riwayat yang tetap tercatat tanpa nama: 1 cuti (30 Nov) · 1 jadwal (23 Nov) · 12 hari absen`.
- **Yang dihapus selamanya:**
  - nama dan profil;
  - akses login ke organisasi ini;
  - PIN;
  - undangan;
  - jadwal mendatang;
  - **semua foto bukti absen**.
- **Yang tetap ada:** jam dan hari absen di Rekap tetap terhitung, dengan nama `Karyawan terhapus`.
- Peringatan: `Tidak bisa dipulihkan.`
- Konfirmasi: Owner wajib **mengetik nama karyawan** persis. Tombol `Hapus permanen` (destructive) baru aktif setelah nama cocok.

**Diblokir** (tombol nonaktif, dengan alasan jelas) bila:
- ada sesi absen aktif → `Selesaikan absen keluar dulu`;
- ada foto bukti dengan legal hold aktif atau permintaan legal hold yang tertunda → `Ada bukti foto yang sedang ditahan (legal hold)`;
- akun yang tertaut punya peran Owner atau Supervisor → `Cabut peran Owner/Supervisor dulu`. Owner tidak bisa menghapus dirinya sendiri.

### Hasil

- Toast: `Arya Ajisadda dihapus permanen`.
- Karyawan hilang dari daftar aktif, tab Arsip, filter, dan pencarian.
- Di Rekap dan CSV, baris lampau tampil sebagai **`Karyawan terhapus`**, tanpa outlet profil dan tanpa foto.
  - Klik baris itu membuka rincian read-only tanpa tombol koreksi.
- Audit `management_change_events`: aksi `identity_deleted`, pelaku Owner, dan jumlah item per kategori.
  - Audit **tidak menyimpan nama** karyawan yang dihapus.

## Backend

- **Migration** (aditif, nullable, ber-index): `employees.identity_deleted_at`. Ikut **R8** dengan prosedur backup seperti R7.
- **Endpoint** `POST /management/employees/{employee}/delete-identity`:
  - Owner-only, dengan idempotency.
  - Body `{ confirm_name }` harus sama dengan nama saat ini. Bila tidak, 422.
- **Satu transaksi** dengan `lockForUpdate`:
  1. Cek blokir: sesi aktif, legal hold, atau peran Owner/Supervisor pada akun tertaut → 409 dengan kode alasan.
  2. Membership tenant ini dicabut dan link dihapus.
     - **User global tidak dihapus** bila masih punya membership di organisasi lain.
     - Bila user itu tidak punya membership lain, user juga dihapus beserta token dan sesi loginnya.
  3. Undangan, PIN, kode PIN, aturan jadwal mingguan, serta pengecualian dan entri planner **mulai hari ini** dihapus. Entri planner yang sudah lewat tetap ada (riwayat).
  4. Penempatan outlet ditutup pada waktu sekarang. Penempatan lampau tetap ada supaya rekap per outlet tidak berubah.
  5. `name` diganti `Karyawan terhapus`, lalu `archived_at` dan `identity_deleted_at` diisi `now`.
  6. Audit dicatat.
- **Foto bukti dihapus setelah transaksi commit**, memakai pola `AttendanceEvidenceExpirationService`:
  - file storage dihapus;
  - `lifecycle_state` diubah menjadi `purged`, dengan kolom metadata file dikosongkan;
  - audit evidence dicatat.
  - Yang gagal dicoba ulang oleh job expiry yang sudah ada. Tidak ada foto yang terlewat.
- **Filter:**
  - `identity_deleted_at` tidak muncul di daftar arsip, pencarian, picker, maupun ringkasan.
  - Endpoint restore menolak karyawan ini dengan **409**.
  - Endpoint koreksi, rekonstruksi, dan finalisasi juga menolak dengan **409** `employee_identity_deleted`.
- **Preview** `deletion-preview` diperluas dengan:
  - `history` berkategori jelas: `attendance_days`, `leave_requests`, `permission_requests`, `overtime_requests`, `corrections`, `finalizations`, `past_schedules`;
  - `can_delete_identity` dan `identity_blocked_reason`.
  - Kunci `other_records` hanya muncul untuk referensi tak dikenal, dan **memblokir** hapus identitas sampai ada pemetaannya.

## Frontend

- `-detail.tsx`: link sekunder `Hapus permanen…` di bawah tombol arsip/pulihkan.
- Dialog baru dengan input ketik nama:
  - fokus otomatis;
  - tombol aktif hanya bila nama cocok, setelah trim dan tanpa beda huruf besar-kecil;
  - state `pending`, `409` (pesan alasan), dan `422`.
- Teks ringkasan riwayat dirapikan, dan label "catatan lain" dihapus.
- Rekap: render `Karyawan terhapus` untuk baris tanpa identitas, rincian read-only.
- Setelah sukses: `invalidating()` cache, keluar dari tab Arsip bila perlu, lalu muat ulang.
- **Mobile:** dialog selebar viewport dikurangi 16 px per sisi, input 44 px.

## Kriteria terima

- Arya (cuti 30 Nov + jadwal 23 Nov) bisa dihapus identitasnya, dan total Rekap 30 Nov sebelum dan sesudahnya **sama**.
- Karyawan yang hanya punya akun, undangan, atau jadwal mendatang → `Hapus karyawan` bersih, tanpa arsip.
- Sesi aktif, legal hold, atau akun Owner/Supervisor → diblokir dengan alasan yang jelas. Tidak ada data yang berubah.
- File foto bukti benar-benar hilang dari storage, dan legal hold dihormati.
- User yang punya membership di organisasi lain tetap bisa login ke organisasi lain itu.
- Restore, koreksi, dan finalisasi untuk karyawan terhapus → 409.
- Supervisor → 403.
- Tes backend dan frontend ditambahkan, dan suite penuh lulus. Review Owner di demo.

## Di luar lingkup

- Hapus total yang menghapus angka absen (opsi A).
- Anonimisasi teks alasan pada pengajuan cuti/izin lama.
  - Bila perlu, ini dibuat sebagai spec terpisah.
