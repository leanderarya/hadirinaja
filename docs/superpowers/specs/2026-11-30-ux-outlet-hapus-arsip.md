# Spec UX Outlet: Hapus / Arsipkan outlet — basis rilis R6 (`05509b67`)

## Pertanyaan owner

1. Polanya sama dengan Karyawan:
   - **Hapus permanen** untuk outlet yang belum pernah dipakai, misalnya salah buat.
   - **Arsipkan** untuk outlet yang punya riwayat absensi, jadwal, atau kebijakan.

   Setuju?
2. Outlet yang masih punya **karyawan aktif** tidak bisa diarsipkan sampai karyawannya dipindah ke outlet lain. Gue usul tidak ada pemindahan otomatis, karena outlet tujuan adalah keputusan Owner. Setuju?

## Temuan terukur

Sumber: `/Users/aryaajisadda/Development/hadirinaja-evidence/20261130-ops-baseline/report.md`.

| Route / state | Viewport | Heading / body | Dokumen / main | Overflow | Screenshot |
|---|---|---|---|---|---|
| `/outlet` daftar + detail | 1440×900 | 24 / 11 | 900 / 871 | Tidak | `outlet-1440x900.png` |
| `/outlet` daftar + drawer | 390×844 | 24 / 11 | 844 / 780 | Tidak | `outlet-390x844.png` |

- `outlets` tidak punya kolom status.
- API outlet hanya mendukung POST, GET, dan PUT. UI hanya menyediakan tambah dan edit.
- Ada 17 tabel yang merujuk outlet, semuanya RESTRICT: sesi dan event absensi, kebijakan/geofence, kalender, jadwal, cakupan Supervisor, penempatan karyawan, kiosk, audit, dan ekspor.

## Keputusan umum

**Kolom baru:** `outlets.archived_at`, nullable. Masuk ke migration yang sama dengan arsip karyawan.

**Satu aksi di detail outlet, khusus Owner:** label tombolnya mengikuti kondisi outlet.

| Kondisi | Label tombol | Hasil |
|---|---|---|
| Tanpa referensi | `Hapus outlet` | Dihapus permanen beserta kebijakan awal dan Unit bisnis otomatisnya, bila tidak dipakai outlet lain. |
| Punya riwayat, tanpa karyawan aktif | `Arsipkan outlet` | Lihat rincian di bawah. |
| Masih ada karyawan aktif | — | Diblokir, dengan daftar karyawan dan tautan ke halaman mereka. |

**Efek "Arsipkan outlet":**
- `archived_at` diisi.
- Absen masuk di outlet ini ditolak.
- Jadwal ke depan dihapus.
- Cakupan Supervisor untuk outlet ini dicabut.

**Outlet terarsip:**
- Tidak muncul di daftar default, pemilih outlet (Hari ini, Rekap "Semua outlet", karyawan, jadwal), maupun pilihan absen karyawan.
- Tab atau filter `Arsip` di `/outlet` menampilkannya, dan bisa **Pulihkan**.
- Rekap periode lampau tetap menampilkan data outlet ini, dengan badge `Diarsipkan`.

**Backend:** pola endpoint sama dengan karyawan, yaitu `deletion-preview`, `DELETE`, `archive`, dan `restore`. Owner-only, transaksi, audit.

## Detail

**Dialog Hapus:**
- Judul `Hapus <nama outlet>?`.
- Isi: `Outlet ini belum pernah dipakai untuk absensi atau jadwal. Akan dihapus permanen.`

**Dialog Arsipkan:**
- Isi:
  - Ringkasan riwayat, contoh `312 absensi · 3 jadwal mingguan`.
  - Poin-poin: karyawan tidak bisa absen di outlet ini, outlet hilang dari pilihan, rekap lama tetap ada.

**Kondisi terblokir:**
- Tampil `Pindahkan 4 karyawan aktif dulu`, berisi daftar nama yang bisa diklik dan membuka `/karyawan?id=`.
- Bila ada karyawan yang sedang bekerja di outlet ini, aksi juga diblokir dengan keterangan `Ada karyawan yang sedang bekerja di outlet ini`.

**Outlet terakhir:** outlet aktif satu-satunya boleh diarsipkan, tapi dialog menampilkan peringatan `Organisasi tidak akan punya outlet aktif`.

## State

Preview memuat atau gagal; mode delete, archive, atau terblokir karena karyawan aktif atau sesi aktif; proses menyimpan; sukses; 403, 409 (kondisi berubah saat dialog terbuka, lalu preview dimuat ulang), 422. Arsip kosong atau berisi; Pulihkan.

## Mobile

Aksi ditempatkan di bagian bawah drawer detail, lebar penuh. Dialog bertumpuk. Daftar karyawan pemblokir bisa di-scroll.

## Kriteria terima

- Outlet tanpa referensi bisa dihapus permanen. Outlet dengan riwayat diarsipkan, dan rekap lampau tidak berubah.
- Outlet terarsip tidak muncul di pemilih mana pun, dan absen di outlet ini ditolak API. Pulihkan mengembalikannya.
- Arsip diblokir selama masih ada karyawan aktif atau sesi aktif.
- Supervisor tidak melihat aksi ini, dan API menolak dengan 403.
- Tes backend mencakup preview, delete, archive, restore, guard, dan audit. Suite frontend penuh lulus.

## Di luar lingkup

Memindahkan karyawan secara massal; menggabungkan outlet; menghapus riwayat.
