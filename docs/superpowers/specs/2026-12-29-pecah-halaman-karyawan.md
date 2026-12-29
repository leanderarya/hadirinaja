# Perawatan kode slice 4: pecah halaman Karyawan (backoffice)

Tanggal: 2026-12-29 · Status: Approved Owner 29 Des 2026 · Cabang: `chore/karyawan-split` (dari `main` b14fb6fe)

Murni refactor: **perilaku, tampilan, teks, URL, dan kontrak API tidak berubah.** Tujuannya supaya halaman ini
lebih mudah dan aman diubah. Slice ini **tidak membuat aplikasi lebih cepat**; ukuran unduhan bisa naik sedikit.

## 1. Pertanyaan Owner

Tidak ada. Pembagian file adalah keputusan teknis.

## 2. Temuan baseline

`src/routes/karyawan/-workspace.tsx` = **1.614 baris**. Halaman ini dipakai Owner untuk mengelola karyawan,
undangan, peran, dan akses, dan dipakai Supervisor untuk melihat.

| Baris | Isi |
|---|---|
| 1–93 | import, `UrlState`, baca/tulis URL |
| 95–117 | `KaryawanWorkspaceProps` |
| **119–1503** | **`KaryawanWorkspace`: satu komponen ±1.385 baris** (25 state, 8 effect, 12 callback, 4 memo, 7 ref) |
| 1505–1583 | teks riwayat, alasan blokir, skeleton, deskripsi Supervisor |
| 1585–1614 | `KaryawanWorkspaceShell` (dipakai `-page.tsx` dan 2 file test) |

Isi komponen utamanya: muat data dan token undangan → URL dan pilihan baris → KPI dan filter → arsip/hapus →
undangan → ubah profil → nonaktif/aktifkan → pembungkus API per karyawan → tampilan dan 5 dialog.

Angka awal:

- Test terkait: **8 file, 60 test, semua lolos**. Biome pada file ini 0 galat.
- Chunk JS `karyawan`: **81.749 B** (gzip 22.688 B).
- Alur yang belum dijaga test: navigasi keyboard, tombol Back browser, aktifkan kembali, pulihkan dari arsip,
  dan "Muat ulang" di mode arsip.

### Temuan lain (tidak dikerjakan di slice ini)

1. **Bug: "Muat ulang" tidak menyegarkan total bulan ini.** Hari, jam, dan absen terakhir di rincian karyawan
   disimpan selama halaman terbuka. Bukti: server sudah menjawab 13 hari, layar tetap 12 hari, dan tidak ada
   permintaan baru (`summary-probe.txt`). Data di server dan Rekap tidak terpengaruh.
2. **Kode khusus "preview" sudah tidak punya pemakai di produksi**: aksi massal, `subscribe`, cakupan Supervisor
   simulasi, dan beberapa opsi `capabilities`. Satu-satunya sumber data non-test adalah `createApiDataSource`.

Keduanya mengubah atau menghapus perilaku. Kalau dicampur dengan pemindahan kode, review jadi sulit. Usulan:
slice 5, setelah pemecahan ini selesai.

## 3. Keputusan umum & arsitektur

```
src/routes/karyawan/
├── -workspace.tsx           # props, KaryawanWorkspace (merangkai hook + tampilan), Shell      ≤ 350 baris
├── -workspace-url.ts        # UrlState, DEFAULT_URL, readUrlState, writeUrlState
├── -workspace-copy.ts       # historySummary, format tanggal, identityBlockedText, supervisorDescription
├── -roster-view.ts          # fungsi murni: cakupan, ringkasan KPI, filter baris
├── -use-roster.ts           # status, snapshot, token undangan, load/refresh/patch, URL       (effect 1–3)
├── -use-selection.ts        # baris terpilih, preview hapus, ringkasan bulan, keyboard         (effect 4–8)
├── -use-profile-actions.ts  # arsip, pulihkan, hapus permanen
├── -use-account-actions.ts  # undangan, salin tautan, draft/simpan, nonaktif/aktifkan, tambah
├── -employee-client.ts      # pembungkus API per karyawan (isi clientFor)
├── -workspace-actions.tsx   # tombol Arsip / Muat ulang / Tambah karyawan
├── -archive-dialogs.tsx     # dialog arsip/hapus dan dialog hapus permanen
└── -workspace.test.tsx, -roster-view.test.ts, -workspace-copy.test.ts
```

Prinsip:

1. **Pindah, bukan tulis ulang.** Yang boleh berubah hanya import/export, parameter pengganti closure, dan objek
   return hook. Kondisi, urutan `await`, teks, dan class CSS tetap.
2. **Urutan effect tetap:** muat data → `popstate` → `subscribe` → preview hapus → ringkasan bulan →
   sinkron `url.id` → bersihkan pilihan → keyboard. `useIsMobile` juga punya effect, jadi dipanggil **sebelum**
   `useRoster`, seperti sekarang.
3. **Ref yang ditulis saat render tetap ditulis saat render** (`urlRef`, `selectedRef`, `backgroundRevalidate`).
   Memindahkannya ke effect bisa membuka lagi jenis bug yang diperbaiki di slice 3.
4. **Dependency `useCallback`/`useMemo`/`useEffect` tetap**, dan tidak ada memo baru.
5. **Satu penggabungan yang diizinkan:** tiga tombol aksi yang sekarang ditulis dua kali (header dan mode embedded)
   jadi satu komponen. Elemen pembungkus dan class masing-masing tetap.
6. Kode preview ikut dipindah apa adanya. Penghapusannya menunggu slice 5.
7. Target tiap file baru ≤ 400 baris. Kalau lebih, laporkan alasannya; jangan mengubah logika demi angka.

## 4. Detail implementasi

1. **Test pengaman dulu, di kode lama.** Tulis `-workspace.test.tsx` untuk alur yang belum terjaga (§7 no. 1).
   Harus lolos di kode lama. Setelah itu file ini tidak boleh diubah.
2. **Baseline tampilan:** build, lalu screenshot semua state di §5, dua kali, untuk mengukur derau.
3. Pindahkan fungsi murni (`-workspace-url`, `-workspace-copy`, `-roster-view`) + unit test.
4. Pindahkan tampilan (`-workspace-actions`, `-archive-dialogs`).
5. Pindahkan hook: `-use-roster` → `-use-selection` → `-use-profile-actions` → `-employee-client` →
   `-use-account-actions`.
6. Verifikasi akhir (§7).

Setelah tiap langkah, test terkait dijalankan dan harus lolos. Diff per langkah disimpan di folder bukti.
Worker tidak melakukan commit. Backend, API, `-page.tsx`, `src/lib/*`, dan test yang sudah ada tidak diubah.

## 5. State, validasi & edge cases

| Kelompok | State yang dibuktikan sama |
|---|---|
| Halaman | memuat, berisi, kosong, galat + Coba lagi, tanpa akses (403) |
| Tab | Aktif, Menunggu, Belum ada akun, Nonaktif, mode arsip |
| Rincian | tampil, ada perubahan belum disimpan, galat simpan |
| Dialog | tambah karyawan, arsip, hapus permanen (boleh / diblokir), nonaktifkan, aktifkan kembali |
| Peran | Owner, Supervisor |

Perilaku yang wajib tetap:

- Token undangan yang baru dibuat bertahan setelah data dimuat ulang, dan hilang setelah undangan diterima.
- Jawaban server yang terlambat tidak menimpa data yang lebih baru (`ticket`).
- Pindah karyawan saat preview masih dimuat tidak meninggalkan status "Memeriksa riwayat…".
- Hapus permanen tetap menuntut nama yang cocok.

## 6. Mobile / client

`390×844`: daftar, rincian sebagai lembar layar penuh, dan semua dialog dibandingkan dengan sebelum perubahan.
Tidak boleh ada overflow horizontal baru.

## 7. Kriteria terima

1. Test pengaman mencakup: panah/`j`/`k` memindahkan pilihan dan diabaikan saat mengetik; Back browser
   mengembalikan tab dan pilihan; aktifkan kembali; pulihkan dari arsip; "Muat ulang" di mode arsip memuat arsip.
   Lolos di kode lama **dan** baru, tanpa perubahan isi test.
2. 60 test terkait yang ada tetap lolos tanpa diubah.
3. Suite penuh lolos, 0 gagal, dijalankan sendirian (tidak bersamaan dengan pekerjaan berat lain).
4. Screenshot di `1440×900` dan `390×844` sama dengan sebelumnya, dalam batas derau baseline.
5. Build dan typecheck lolos; Biome 0 galat di semua file yang disentuh.
6. Chunk `karyawan` naik **≤ 5%** (≤ 85.836 B). Kalau lebih, worker berhenti dan Owner yang memutuskan.
7. `-workspace.tsx` ≤ 350 baris. Ada peta pemindahan yang mencakup baris 1–1614.
   **Hasil: 499 baris, diterima Owner 29 Des 2026.** Sisanya penyambung hook dan susunan tampilan; memecahnya lagi
   berisiko melewati batas ukuran no. 6 (hasil: 85.554 B, +4,65%).
8. Tidak ada test yang dihapus, di-skip, diberi retry, atau diperpanjang batas tunggunya.

Semua request saat QA dijawab fixture lokal. Tidak ada akses ke server live, database, atau akun asli.

## 8. Di luar lingkup

- Dua temuan di §2 (calon slice 5).
- File besar lain: `-access-dialogs.tsx` (1.150 baris), `-access-section.tsx` (707), `-api-data.ts` (597).
- Deploy. **Merge ke `main` disarankan menunggu R17 terbukti aman di HP karyawan**, supaya perbaikan darurat
  R17 tidak ikut membawa perubahan ini.

Pelaksana: satu worker `gemini-helium-high`, karena urutan effect dan state antar-hook saling terkait.
Bukti: `hadirinaja-evidence/20261229-pecah-karyawan/`.
