# Perawatan kode slice 3: tap absen yang terlalu cepat & test yang tidak stabil

Tanggal: 2026-12-25 · Status: Approved Owner 25 Des 2026 · Cabang: `chore/attendance-test-stability` (dari `main` f464d0ad)

Slice ini awalnya hanya "benerin test kamera yang nggak stabil". Investigasi menunjukkan test itu benar:
ada **bug di aplikasi**. Jadi slice ini memperbaiki satu bug kecil di alur absen, lalu merapikan test-nya.

## 1. Pertanyaan Owner

Tidak ada. Aturan bisnis (radius, akurasi, foto wajib) tidak berubah.

## 2. Temuan baseline

### 2.1 Bug: tap "Absen masuk" sebelum konteks lokasi siap

`src/routes/-employee-attendance/-use-location.ts:18` menyamakan `locationContext.current` dengan identitas
terbaru (user, tenant, karyawan, sesi, outlet) di dalam `useEffect`. React menjalankan `useEffect` **setelah**
layar tampil, jadi ada jeda singkat saat tombol sudah aktif tetapi konteksnya masih yang lama.

```text
data absen datang → tombol "Absen masuk" aktif
  tap diproses           context = "undefined.undefined.…"   (lama)
  useEffect berjalan     locationContext = "7.2.17..3."      (baru)
  sampel GPS / hasil     context ≠ locationContext → dibuang tanpa pesan
```

Akibat bagi karyawan: layar verifikasi terbuka tetapi berhenti di tahap lokasi. Kamera tidak pernah dibuka dan
tidak ada pesan galat. Jalan keluarnya kembali, lalu tap lagi.

- Jeda ini biasanya sangat singkat. Kemungkinannya lebih besar di HP yang lambat atau sedang sibuk.
  Seberapa sering terjadi di lapangan: `[BELUM PASTI]`, tidak ada datanya.
- Bug lama: sudah ada di kode sebelum slice 2 (`e3ea3d4b`, baris 523–529), bukan akibat pemecahan file.
- Absen tidak salah tercatat, karena alurnya berhenti sebelum foto dan pengiriman.

### 2.2 Bukti

| Percobaan | Kode sekarang | Prototipe |
|---|---|---|
| Tap tepat saat tombol aktif, kamera ditolak | gagal | lolos |
| Tap tepat saat tombol aktif, sampel GPS ±39 m | gagal | lolos |
| Test `verified_low_accuracy…` dijalankan sendirian | gagal di semua run | lolos |
| Seluruh `-attendance.test.tsx`, 3 proses bersamaan + beban CPU | tidak diukur dengan cara yang sama | 3/3 run lolos |
| Suite penuh | `main` 23 Des: 2/2 run gagal | 2 run: `-attendance.test.tsx` lolos semua; sisa gagal ada di 2.3 dan 2.4 |

Log trace: `onSample ctx=undefined.undefined.undefined... cur=7.2.17..3.`.
Kedua test yang tidak stabil (`verified_low_accuracy…` dan `explains a denied camera…`) cocok dengan akar ini.
Untuk test kedua, kecocokannya dibuktikan lewat reproduksi tap cepat, bukan dari trace kegagalan aslinya.

### 2.3 Test form izin gagal setiap 25 Desember 2026

`src/routes/-employee-requests/-requests.test.tsx`, `handles leave validation on submit…`, mengisi "Mulai" dengan
`2026-12-25`. Nilai awal kolom itu adalah tanggal hari ini. Pada 25 Des 2026 nilainya sama, event perubahan tidak
terkirim, dan test gagal. Terjadi juga di `main`. Aplikasinya tidak bermasalah.

### 2.4 Bukan masalah kode

Dua test router dan typecheck gagal di worktree baru karena `src/routeTree.gen.ts` (di-gitignore) belum dibuat.
Kedua test router lolos di `main`. Worker wajib menjalankan build lebih dulu.

### 2.5 Test yang bisa lolos diam-diam

Dua test GPS memakai `successCb?.(…)`. Kalau `watchPosition` belum dipanggil, sampel dilewati tanpa galat.

## 3. Keputusan

1. **Perbaiki aplikasinya, bukan memperpanjang batas tunggu test.** Test sampling tetap gagal dengan batas
   tunggu lebih panjang, karena update-nya hilang, bukan terlambat.
2. **`useEffect` → `useLayoutEffect`** untuk sinkronisasi `locationContext`. React menjalankannya sebelum browser
   bisa memproses tap berikutnya. Isi dan dependency tetap.
3. Alternatif yang ditolak: menulis ref saat render (tidak aman bila render diulang) dan menonaktifkan tombol
   sampai effect selesai (menambah state dan render).
4. Alur checkout dan outlet lain mengisi `locationContext` sendiri sebelum mengambil lokasi. Alur itu tidak diubah.

## 4. Detail implementasi

| File | Perubahan |
|---|---|
| `src/routes/-employee-attendance/-use-location.ts` | import + satu hook, dengan komentar singkat alasannya |
| `src/routes/-attendance.test.tsx` | 2 test regresi tap cepat (kamera ditolak, sampel GPS); 2 test GPS menunggu `watchPosition` terpanggil, lalu memakai callback tanpa `?.` |
| `src/routes/-employee-requests/-requests.test.tsx` | jam dikunci ke 18 Des 2026 hanya di test terkait, dipulihkan setelahnya |

Test regresi harus menekan tombol pada commit yang sama saat tombol aktif (pola `MutationObserver` di
`early-tap-probe.test.tsx`) dan mengembalikan `IS_REACT_ACT_ENVIRONMENT` serta root React setelah selesai.
Tidak ada migration, API, dependency, atau copy yang berubah.

## 5. State & edge case

| Kondisi | Harapan |
|---|---|
| Tap tepat saat tombol aktif | sampel diterima, kamera terbuka atau galatnya tampil |
| Lokasi tidak diwajibkan | langsung ke tahap foto |
| Identitas atau outlet berubah saat GPS mencari | hasil lama tetap dibuang (perlindungan ini tidak dilonggarkan) |
| Verifikasi ditutup saat GPS mencari | `clearWatch` tetap terpanggil |
| Checkout dan absen di outlet lain | sama seperti sekarang, dijaga test yang ada |

## 6. Mobile

Tampilan tidak berubah, jadi tidak ada perbandingan screenshot. Uji absen di HP asli tetap diperlukan sebelum
rilis, sama seperti slice 2.

## 7. Kriteria terima

1. Dua test regresi **gagal** di kode sekarang dan **lolos** setelah perbaikan; kedua hasil dilampirkan.
2. `verified_low_accuracy…` lolos 5/5 saat dijalankan sendirian.
3. `-attendance.test.tsx` lolos 3/3 di bawah beban CPU.
4. Suite penuh lolos 3 run berturut-turut, 0 gagal.
5. Test form izin lolos saat tanggal sistem 25 Des 2026 dan tanggal lain.
6. Build dan typecheck lolos. Biome tidak menambah galat (`-attendance.test.tsx` sudah punya 1 galat format di `main`).
7. Diff kode aplikasi hanya di `-use-location.ts`.
8. Tidak ada test yang dihapus, di-skip, diberi retry, atau diperpanjang batas tunggunya.

## 8. Di luar lingkup

- Pesan untuk kasus hasil lokasi dibuang karena konteks memang berubah.
- Memecah `-attendance.test.tsx` (2.525 baris) dan mempercepat suite.
- Audit test lain yang bergantung pada tanggal.
- `karyawan/-workspace.tsx` (calon slice 4), deploy, staging.

Pelaksana: satu worker `gemini-helium-medium`. Bukti: `hadirinaja-evidence/20261225-test-absen/`.
