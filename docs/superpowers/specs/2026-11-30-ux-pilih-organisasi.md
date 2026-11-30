# Spec UX Pilih organisasi (modal di Hari ini) + Tambah organisasi — basis rilis 20261129e

Menggantikan spec di branch lama `feat/kelola-organisasi` (basis `8233212f`, 282 commit di belakang rilis).

## Pertanyaan owner (sudah dijawab 30 Nov)

- Pilih organisasi menjadi **modal di halaman Hari ini**, bukan halaman sendiri. ✔
- Ubah nama organisasi dikerjakan paralel → spec terpisah `2026-11-30-ux-ubah-nama-organisasi.md`. ✔
- Setelah organisasi dibuat, Owner diarahkan ke `/outlet`. ✔

Asumsi koordinator yang perlu lo koreksi bila salah: akun yang **hanya** punya peran Karyawan tidak punya akses Hari ini, jadi untuk akun seperti itu halaman `/select-tenant` lama tetap dipakai apa adanya.

## Temuan terukur

Sumber: demo lokal http://127.0.0.1:5190 (frontend = source rilis 20261129e tanpa perubahan, backend branch ini, DB demo terpisah, data sintetis). Bukti: `/Users/aryaajisadda/Development/hadirinaja-evidence/20261130-tambah-organisasi-baseline/report.md`.

| Route / state | Viewport | Heading | Body | Dokumen / main | Overflow | Screenshot |
|---|---|---|---|---|---|---|
| `/select-tenant`, 3 membership, tanpa organisasi aktif | 1440×900 | Inter Variable 24/36 | 14/21 | 900 / 900 | Tidak | `select-tenant-1440x900.png` |
| `/select-tenant` | 390×844 | 24/36 | 14/21 | 844 / 844 | Tidak | `select-tenant-390x844.png` |
| `/hari-ini`, shell + footer "Organisasi aktif · Ganti" | 1440×900 | 24/30 | 11/15.4 | 900 / 836 | Tidak | `shell-hari-ini-1440x900.png` |
| `/hari-ini`, drawer mobile terbuka | 390×844 | 24/30 | 11/15.4 | 1081 / 1017 | Tidak | `shell-drawer-mobile-390x844.png` |
| `/outlet` kosong | 1440×900 | 24/30 | 18/24.3 | 900 / 836 | Tidak | `outlet-empty-1440x900.png` |
| `/outlet` kosong | 390×844 | 24/30 | 18/24.3 | 844 / 780 | Tidak | `outlet-empty-390x844.png` |

Pengamatan:
- Saat ini pemilihan organisasi adalah halaman penuh tanpa shell. User berpindah konteks keluar dari backoffice hanya untuk memilih, dan tidak ada penanda organisasi aktif.
- Pintu masuk: setelah login tanpa organisasi aktif, dan link "Ganti" di footer shell (sidebar desktop dan drawer mobile). `src/lib/auth-navigation.ts` juga mengarahkan ke `/select-tenant` saat server menjawab `active_membership_required`.
- Owner/Supervisor setelah memilih masuk `/hari-ini`; Karyawan masuk `/attendance`.
- `/outlet` kosong sudah punya empty state "Belum ada outlet" + CTA "Tambah outlet": langkah berikutnya untuk organisasi baru, tidak diubah.
- Backend: Outlet pertama tenant baru otomatis membuat Unit bisnis "Umum" (atomik, terkunci per tenant).

## Keputusan umum

- Pemilihan dan pembuatan organisasi untuk akun backoffice (punya peran Owner atau Supervisor di salah satu membership) terjadi di **satu modal di atas `/hari-ini`**. Modal dibuka lewat search param `/hari-ini?organisasi=pilih`, sehingga bisa ditautkan, dan tombol Back menutupnya.
- Link "Ganti" di shell (desktop dan drawer mobile) membuka `/hari-ini?organisasi=pilih` dari halaman mana pun.
- `/select-tenant` tetap ada sebagai jalur masuk. Untuk akun backoffice, langsung redirect ke `/hari-ini?organisasi=pilih`; untuk akun yang hanya berperan Karyawan, halaman lama tetap tampil. Semua rujukan internal (auth-navigation, activate, shell) diarahkan sesuai aturan ini tanpa mengubah perilaku Karyawan.
- Satu modal, dua tampilan: **Daftar organisasi** dan **Tambah organisasi**. Tidak ada dialog bertumpuk.
- Komponen yang ada: Dialog shadcn, kartu organisasi gaya rilis (rounded, nama `text-label`, peran `text-caption`), Badge, Button, Field, Input. Tidak membuat komponen dasar baru.

## Detail halaman `/hari-ini` + modal

### Dua mode modal
1. **Ganti** (sudah ada organisasi aktif): modal bisa ditutup (tombol ×, Esc, klik overlay, Back). Dashboard di belakang tetap milik organisasi aktif.
2. **Wajib pilih** (belum ada organisasi aktif, mis. setelah login atau sesi kehilangan organisasi): modal tidak bisa ditutup. Shell tampil tanpa memuat data organisasi: navigasi nonaktif, area utama berupa placeholder netral. Tidak ada request data tenant sampai organisasi dipilih. Satu-satunya aksi lain adalah `Keluar dari akun`, tersedia di modal.

### Tampilan Daftar organisasi
- Judul `Pilih organisasi`; deskripsi `Data yang tampil mengikuti organisasi yang dipilih.`
- Kartu per membership: nama organisasi, semua peran. Satu kolom di mobile, dua kolom di desktop (lebar modal sekitar 640 px).
- Organisasi aktif: kontras penuh, badge `Sedang digunakan`, tanpa panah, `aria-current="true"`, tidak bisa diklik.
- Klik organisasi lain: loading di kartu itu, kartu lain nonaktif sampai server menjawab. Sukses: Owner/Supervisor ke `/hari-ini` (modal tertutup, data dimuat ulang untuk organisasi baru); Karyawan ke `/attendance`.
- Gagal: tetap di modal, muat ulang daftar, pesan `Organisasi belum dapat dipilih. Daftar terbaru sudah dimuat; coba pilih lagi.`
- Akun dengan peran Owner melihat tombol outline `+ Tambah organisasi` di bawah daftar.

### Tampilan Tambah organisasi
- Tombol `← Kembali` ke daftar, judul `Tambah organisasi`, deskripsi `Organisasi baru langsung aktif untuk akun Anda. Setelah itu, tambahkan outlet pertamanya.`
- Field `Nama organisasi` (wajib, trim, maks 255), tombol `Buat organisasi` (primary) dan `Batal` (kembali ke daftar).
- Menyimpan: `Membuat organisasi…`, field dan tombol nonaktif, modal tidak bisa ditutup.
- Sukses: arahkan ke `/outlet` organisasi baru (empty state rilis).
- 422: pesan di bawah field. 403: pesan server. 401/419: `/login?expired=1`. 429: `Terlalu banyak percobaan. Coba lagi dalam satu menit.`
- Hasil tidak pasti (jaringan/5xx/respons tidak lengkap): kirim ulang dikunci sampai daftar dimuat ulang. Organisasi baru ada dan aktif → `/outlet`; ada tapi tidak aktif → kembali ke daftar dengan pesan untuk memilihnya; tidak ada → boleh coba lagi.

## State

Modal: memuat daftar, daftar (dengan/tanpa aktif), mode Ganti vs Wajib pilih, pengalihan berlangsung/gagal, daftar kosong; Tambah: kosong, tidak valid, menyimpan, sukses, 403/422/429, tidak pasti, status dimuat ulang. Halaman: `/hari-ini` normal di belakang modal Ganti; shell placeholder di belakang modal Wajib pilih.

## Mobile (390×844)

- Modal hampir layar penuh: lebar viewport minus 16 px tiap sisi, tinggi maksimal `100dvh - 32px`, konten daftar bisa di-scroll dan header modal tetap terlihat.
- Kartu satu kolom; nama panjang membungkus.
- Tombol `Tambah organisasi` lebar penuh; di tampilan Tambah, `Buat organisasi` di atas `Batal`, lebar penuh, tanpa scroll untuk satu field.
- "Ganti" di drawer menutup drawer lalu membuka modal.
- Fokus: modal → judul atau kartu pertama; tampilan Tambah → field nama; tutup modal → kembali ke pemicu ("Ganti") bila ada.

## Kriteria terima

- Dari demo: login → modal Wajib pilih di atas Hari ini → pilih organisasi → dashboard. Dari shell "Ganti" di halaman mana pun → `/hari-ini` dengan modal Ganti, organisasi aktif bertanda dan bisa ditutup.
- Owner membuat "Teh Poci" dari modal → langsung masuk `/outlet` kosong → menambah 3 Outlet tanpa error Unit bisnis.
- Akun tanpa peran Owner tidak melihat Tambah organisasi; API menolak 403.
- Akun yang hanya berperan Karyawan tetap memakai alur lama dan masuk `/attendance`.
- Klik ganda atau hasil tidak pasti tidak membuat organisasi ganda.
- Tanpa overflow, teks terpotong, atau elemen bertumpuk di 1440×900 dan 390×844; dapat dipakai dengan keyboard dan screen reader.
- Tes frontend mencakup kedua mode modal, redirect `/select-tenant`, pembuatan sukses/gagal/tidak pasti, dan peran.

## Di luar lingkup

- Ubah nama organisasi (spec terpisah).
- Unit bisnis di UI; perubahan halaman `/outlet`.
- Mengubah alur Karyawan atau halaman `/attendance`.
- Membuat akun Owner lain atau mengundang Owner.
- Nama organisasi panjang yang terpotong di footer shell (perilaku rilis yang ada).
- Tanggal efektif kebijakan awal berbasis UTC (bisa mundur 1 hari bila dibuat 00:00–07:00 WIB; tidak merusak).
