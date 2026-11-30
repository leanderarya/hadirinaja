# Spec UX Karyawan: Hapus / Arsipkan + hilangkan "Berlaku mulai" — basis rilis R6 (`05509b67`)

## Pertanyaan owner

1. Hapus karyawan dibuat **dua tingkat**:
   - **Hapus permanen** hanya untuk karyawan yang belum punya riwayat apa pun (salah input).
   - **Arsipkan** untuk karyawan yang sudah pernah absen, berjadwal, atau punya PIN/undangan. Akunnya tidak bisa absen, ia hilang dari daftar aktif, tapi rekap dan CSV bulan-bulan sebelumnya tetap utuh.

   Setuju? Database menolak penghapusan karyawan yang punya riwayat (RESTRICT), jadi menghapus riwayat absensi bukan pilihan.
2. Arsip butuh **satu kolom baru** `employees.archived_at`, nullable dan aditif. Ini berarti rilis ini membawa **migration pertama sejak go-live**. Setuju?

## Temuan terukur

Sumber: `/Users/aryaajisadda/Development/hadirinaja-evidence/20261130-ops-baseline/report.md` (data QA 12 karyawan, 360 sesi, DB demo).

| Route / state | Viewport | Heading / body | Dokumen / main | Overflow | Screenshot |
|---|---|---|---|---|---|
| `/karyawan?id=<qa>` detail | 1440×900 | 24 / 14 | 900 / 997 | Tidak | `karyawan-1440x900.png` |
| `/karyawan?id=<qa>` detail | 390×844 | 24 / 14 | 1628 / 1564 | Tidak | `karyawan-390x844.png` |

**Data karyawan:**
- `employees` hanya punya kolom `id`, `tenant_id`, dan `name`, tanpa status apa pun.
- Status "Nonaktif" yang sudah ada adalah status **akses akun** (`tenant_memberships.is_active`), bukan status profil karyawan.
- Karyawan yang **belum punya akun** (contoh: 12 karyawan QA) tidak punya jalur hapus sama sekali.

**Hapus permanen yang sudah ada:**
- Endpoint `DELETE /access/members/{id}/permanent-deletion` hanya berlaku untuk membership.
- Syaratnya password Owner, alasan, dan mengetik ulang email.
- Endpoint ini menolak bila masih ada riwayat (`MemberAdministrationService.php:93-214`).

**Field "Berlaku mulai" (`-detail.tsx:192-202`):**
- Fungsinya sebagai tanggal efektif penempatan outlet utama.
- Field ini selalu kosong saat dibuka, karena API tidak mengembalikan tanggal yang sudah tersimpan.
- Field ini tidak berpengaruh bila outlet tidak diganti.
- Di reproduksi demo, tanggal 5 Des yang tampil di layar justru diterapkan sebagai hari ini.
- Kesimpulannya, field ini membingungkan dan tidak bisa diandalkan.

## Keputusan umum

**"Berlaku mulai" dihapus dari UI:**
- Field dihilangkan dari detail karyawan dan dari sheet Tambah karyawan.
- Client selalu mengirim `effective_from` = hari ini WIB, karena API tetap mewajibkan field ini.
- Pindah outlet berlaku sejak hari ini. Sesi absensi lama tetap tercatat di outlet asalnya.

**Satu aksi di zona bawah detail karyawan, khusus Owner:** label tombolnya mengikuti kondisi karyawan.

| Kondisi | Label tombol | Hasil |
|---|---|---|
| Tanpa riwayat | `Hapus karyawan` | Profil dihapus permanen. Bila ada akun tertaut, pakai alur hapus permanen yang sudah ada. |
| Punya riwayat | `Arsipkan karyawan` | Lihat rincian di bawah. |

**Efek "Arsipkan karyawan":**
- `archived_at` diisi.
- Membership tertaut dinonaktifkan, jadi karyawan tidak bisa login atau absen.
- Penempatan outlet ditutup per hari ini.
- Jadwal ke depan dihapus.

**Karyawan terarsip:**
- Tidak muncul di daftar default, Hari ini, pemilih jadwal, atau pemilih karyawan.
- Muncul di tab baru **Arsip**, dan bisa **Pulihkan**.
- Rekap dan CSV periode lampau tetap memuat datanya, dengan badge `Diarsipkan`.

**Backend:**
- `GET /management/employees/{id}/deletion-preview` mengembalikan `mode: delete | archive` beserta daftar riwayat sebagai alasan.
- `DELETE /management/employees/{id}` hanya untuk mode delete.
- `POST /management/employees/{id}/archive` dan `/restore`.
- Semua endpoint di atas Owner-only, berjalan dalam transaksi, dan tercatat di audit `management_change_events`.

## Detail

**Dialog Hapus** (mode delete):
- Judul `Hapus <nama>?`.
- Isi: `Karyawan ini belum punya riwayat absensi. Profilnya akan dihapus permanen.`
- Tombol: `Hapus permanen` (destructive) dan `Batal`.

**Dialog Arsipkan:**
- Judul `Arsipkan <nama>?`.
- Isi:
  - Ringkasan riwayat, contoh `29 hari absen, 1 akun tertaut`.
  - Tiga poin: tidak bisa login atau absen, hilang dari daftar aktif, rekap lama tetap tersedia.
- Tombol: `Arsipkan` dan `Batal`.
- Tidak perlu password, karena arsip bisa dipulihkan.

**Karyawan yang sedang bekerja** (punya sesi aktif): tombol arsip dinonaktifkan dengan keterangan `Selesaikan absen keluar dulu`.

**Pengecualian:** Owner tidak bisa mengarsipkan dirinya sendiri atau Owner terakhir.

## State

Preview memuat atau gagal; mode delete, archive, atau terblokir karena sesi aktif atau Owner terakhir; proses menyimpan; sukses (toast lalu kembali ke daftar); 403, 409 (riwayat muncul saat dialog terbuka, lalu dialog otomatis beralih ke arsip), 422. Tab Arsip kosong atau berisi; Pulihkan.

## Mobile

Tombol aksi lebar penuh di bawah detail. Dialog dengan lebar viewport dikurangi 16 px di tiap sisi, tombol bertumpuk. Tab Arsip masuk ke filter status yang sudah ada.

## Kriteria terima

- Karyawan tanpa riwayat bisa dihapus permanen. Karyawan dengan riwayat diarsipkan, dan rekap serta CSV bulan sebelumnya tidak berubah (dibandingkan sebelum dan sesudah).
- Karyawan terarsip tidak bisa absen (API menolak) dan tidak muncul di Hari ini atau jadwal. Pulihkan mengembalikannya ke kondisi sebelumnya, kecuali penempatan outlet yang harus diatur ulang.
- Field "Berlaku mulai" tidak muncul lagi di detail maupun di sheet tambah. Pindah outlet berlaku sejak hari ini.
- Supervisor tidak melihat aksi ini, dan API menolak dengan 403.
- Migration aditif dan bisa di-rollback. Tes backend mencakup preview, delete, archive, restore, guard, dan audit. Suite frontend penuh lulus.

## Di luar lingkup

Menghapus riwayat absensi; mengatur tanggal pindah outlet ke masa depan; menggabungkan karyawan; ekspor data pribadi.
