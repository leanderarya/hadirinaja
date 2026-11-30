# Spec UX Absen karyawan: pesan gagal persiapan yang jelas — basis rilis R6 (`05509b67`)

## Pertanyaan owner

- Error "Data sementara tidak dapat disiapkan dengan aman" (insiden 30 Nov 15.53 WIB) akan dipecah sesuai penyebabnya.
- Kegagalan jaringan dicoba ulang otomatis.

Setuju?

## Temuan

**Insiden:**
- Karyawan memakai iPhone, tanpa sinyal seluler, tersambung WiFi.
- Akun yang sama berhasil absen dari HP teman (masuk ke DB 16.02 WIB). Artinya server dan akun normal.
- Log Laravel bersih.

**Sumber pesan di kode:** `src/routes/_employee.attendance.tsx:1083-1097`. Satu cabang `catch` dengan `!requestStarted` menampilkan pesan yang sama untuk empat kegagalan berbeda:
1. `savePendingAttendancePhoto` (IndexedDB) gagal: Private mode, memori penuh, atau browser di dalam app lain.
2. `savePendingAttendanceMetadata` (localStorage) gagal.
3. `GET /auth/me` atau `GET /attendance/me` gagal jaringan: WiFi tanpa internet atau koneksi putus sesaat.
4. Kedua GET di atas mengembalikan 401/419: sesi habis. Saat ini kasus ini tidak diarahkan ke login.

## Keputusan umum

**Kegagalan diklasifikasikan:**

| Kelas | Deteksi | Pesan | Aksi |
|---|---|---|---|
| Jaringan | `TypeError` fetch, abort, timeout, atau 5xx pada GET persiapan | `Koneksi ke server terputus. Presensi belum dikirim.` | Coba ulang otomatis 2× (1 s, lalu 3 s). Bila tetap gagal, tampilkan pesan dengan tombol `Coba lagi`. Foto tetap disimpan agar tidak perlu memotret ulang. |
| Penyimpanan | Exception dari IndexedDB atau localStorage | `HP tidak dapat menyimpan foto absen sementara. Buka aplikasi di Safari/Chrome biasa (bukan mode Private atau dari WhatsApp) dan pastikan memori HP cukup.` | Tombol `Coba lagi`. |
| Sesi | 401/419 | Diarahkan ke `/login?expired=1` sesuai pola yang ada. | — |
| Identitas berubah | Sudah ada | Tetap seperti sekarang. | — |

**Diagnostik:**
- `console.warn` dengan kelas kegagalan dan `error.name`, tanpa data pribadi.
- Kelas kegagalan juga ditulis di atribut `data-failure-class` pada status presensi, supaya screenshot dari karyawan bisa langsung dibaca tim.
- Tidak ada endpoint telemetri baru.

## State

Mencoba ulang (`Menghubungkan ulang… (1/2)`); gagal jaringan; gagal penyimpanan; sesi habis; sukses setelah percobaan ulang.

## Mobile

Pesan tampil di kartu Status presensi dan toast yang sudah ada. Tombol `Coba lagi` lebar penuh di bawah pesan.

## Kriteria terima

- Tes unit untuk keempat kelas: tiruan fetch reject, 503, 401, dan IndexedDB throw. Pesan dan aksi sesuai tabel.
- Percobaan ulang tidak pernah mengirim POST absen ganda. Idempotency key tetap sama.
- Absen yang berhasil setelah percobaan ulang tercatat satu kali.
- Suite frontend penuh lulus.

## Di luar lingkup

Mode offline atau antrean latar; perubahan backend; aplikasi native.
