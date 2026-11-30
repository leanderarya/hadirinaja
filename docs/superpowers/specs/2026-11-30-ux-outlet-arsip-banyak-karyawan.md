# Spec UX Outlet: Arsip terblokir oleh banyak karyawan

## Pertanyaan owner

Kalau outlet masih punya banyak karyawan aktif, dua opsi:
- **A. Arahkan ke daftar karyawan yang sudah difilter.** Karyawan dipindah satu per satu dari halaman Karyawan.
- **A + B. Tambah "Pindahkan semua karyawan".** Dari outlet ini, semua karyawan dipindah sekaligus ke outlet lain dalam satu langkah, lalu outlet bisa langsung diarsipkan.

Gue rekomendasikan **A + B**. Alasannya, untuk outlet tutup permanen dengan 10+ karyawan, cara satu per satu itu lambat dan rawan ada yang terlewat.

## Temuan

Screenshot owner, 30 Nov 18.47:
- Blok terblokir berupa tombol `Arsipkan outlet` yang dinonaktifkan, berwarna merah pudar sehingga ambigu antara aktif dan nonaktif.
- Di bawahnya ada caption `Pindahkan karyawan aktif dulu` dan daftar link nama, satu nama per baris.
- Dengan 12 karyawan, daftar ini memanjang ±12 × 24 px di bawah detail, tanpa ringkasan dan tanpa jalan keluar.

## Keputusan umum

### A. Panel "Belum bisa diarsipkan" (wajib)

Panel ini menggantikan tombol nonaktif, caption, dan daftar link. Lokasinya di zona bawah detail outlet.

```
┌───────────────────────────────────────────────┐
│ 🔒 Belum bisa diarsipkan                       │
│ 12 karyawan masih ditempatkan di outlet ini:   │
│ Arya, Budi, Citra, dan 9 lainnya.              │
│                                                │
│ [Pindahkan semua karyawan…]  [Lihat karyawan →]│
└───────────────────────────────────────────────┘
```

- **Isi panel:**
  - Paling banyak 3 nama, lalu `dan n lainnya`. Bila ≤ 3 karyawan, semua nama ditampilkan.
  - Nama bukan link.
- **`Lihat karyawan →`** membuka `/karyawan?outlet=<id>`, yaitu daftar Karyawan yang sudah difilter ke outlet ini. Filter ini sudah ada.
- **Bila ada sesi aktif:** baris tambahan `Ada karyawan yang sedang bekerja di outlet ini. Tunggu sampai absen keluar.`
- **Tombol `Arsipkan outlet`** tidak ditampilkan selama terblokir. Panel ini yang menjelaskan alasannya.
- Setelah blokir hilang (misalnya karyawan sudah dipindah lalu kembali ke halaman ini), tombol `Arsipkan outlet` muncul seperti biasa.

### B. "Pindahkan semua karyawan…" (opsi; butuh persetujuan)

Dialog:
- Judul `Pindahkan 12 karyawan dari QA Outlet North`.
- Isi:
  - Select `Outlet tujuan`, berisi outlet aktif lain milik organisasi.
  - Keterangan `Berlaku mulai hari ini. Riwayat absen lama tetap tercatat di QA Outlet North.`
  - Checkbox `Arsipkan QA Outlet North setelah dipindah`, default aktif.
- Tombol `Pindahkan` dan `Batal`.

**Backend:**
- Endpoint baru `POST /management/outlets/{id}/move-employees` dengan isian `{ target_outlet_id }`.
- Owner-only, berjalan dalam satu transaksi.
- Untuk setiap karyawan aktif: penempatan utama ditutup hari ini dan dibuka di outlet tujuan. Ini memakai `EmployeeOutletAssignmentService` yang sudah ada.
- Satu audit per karyawan.
- Ditolak 409 bila ada sesi aktif di outlet asal.
- Penempatan sementara ke outlet lain tidak diubah.
- Arsip setelah pindah memanggil endpoint archive yang sudah ada, setelah pemindahan berhasil.

**Hasil:**
- Toast `12 karyawan dipindah ke QA Outlet South` (dan `· outlet diarsipkan` bila diarsipkan).
- Detail outlet dimuat ulang.

**Tidak termasuk:**
- Memindahkan sebagian karyawan.
- Memilih tujuan berbeda per karyawan. Untuk itu pakai `Lihat karyawan`.
- Jadwal minggu depan di outlet asal tidak dipindah. Jadwal itu terhapus saat arsip, sesuai spec arsip.

## State

- **Panel:** memuat preview; terblokir oleh karyawan aktif; terblokir oleh sesi aktif; keduanya.
- **Dialog B:**
  - Tidak ada outlet tujuan: tombol Pindahkan nonaktif, dengan keterangan `Tambah outlet lain dulu`.
  - Proses menyimpan; sukses.
  - 409 karena ada sesi aktif: dialog tetap terbuka dengan pesan, lalu panel dimuat ulang.
  - 422.

## Mobile

- Panel lebar penuh di bawah drawer detail, dengan dua tombol bertumpuk dan target sentuh ≥ 44 px.
- Dialog B selebar viewport dikurangi 16 px per sisi.

## Kriteria terima

- 12 karyawan aktif ditampilkan sebagai 3 nama + `dan 9 lainnya`. Tinggi panel tetap, tidak bertambah per karyawan.
- `Lihat karyawan` membuka daftar Karyawan yang hanya berisi karyawan outlet ini.
- **(B)** Pindah semua memindahkan seluruh karyawan aktif dalam satu transaksi. Bila ada sesi aktif, tidak ada yang dipindah. Rekap lampau tidak berubah. Opsi arsip setelah pindah bekerja.
- Supervisor tidak melihat panel aksi, dan API mengembalikan 403.
- Tes backend dan frontend ditambahkan, dan suite penuh lulus.

## Di luar lingkup

Pemindahan sebagian; tujuan berbeda per karyawan; memindahkan jadwal.
