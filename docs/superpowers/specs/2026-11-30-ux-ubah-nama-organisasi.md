# Spec UX Ubah nama organisasi (halaman Lainnya) — basis rilis 20261129e

## Pertanyaan owner

Usulan gue: ubah nama ditempatkan di **Lainnya**, sebagai kartu `Organisasi` di grid ringkasan (sejajar Riwayat aktivitas, Jadwal & shift, Akses & peran, Kiosk). Rilis tidak punya halaman pengaturan organisasi, dan Lainnya sudah menjadi tempat pengaturan tingkat organisasi. Setuju?

## Temuan terukur

Sumber: demo lokal http://127.0.0.1:5190 (rilis 20261129e, data sintetis). Bukti: `/Users/aryaajisadda/Development/hadirinaja-evidence/20261130-tambah-organisasi-baseline/`.

| Route / state | Viewport | Heading | Body | Dokumen / main | Overflow | Screenshot |
|---|---|---|---|---|---|---|
| `/lainnya`, Owner | 1440×900 | Inter Variable 24/30 | 11/15.4 | 900 / 836 | Tidak | `lainnya-1440x900.png` |
| `/lainnya`, Owner | 390×844 | 24/30 | 11/15.4 | 867 / 803 | Tidak | `lainnya-390x844.png` |

Pengamatan: Lainnya berisi grid kartu ringkasan (ikon + label kecil, nilai `text-title`, keterangan caption), lalu panel Riwayat aktivitas. Nama organisasi aktif tampil di header shell, footer "Organisasi aktif", dan diteruskan ke Lainnya (`organizationName={session.tenantName}`). Backend `PUT /api/v1/management/organization` sudah ada dan teruji: Owner saja, trim, maks 255, audit `tenant updated`, tidak mengubah ID/relasi.

## Keputusan umum

- Kartu baru `Organisasi` di urutan pertama grid Lainnya: label `Organisasi`, nilai nama organisasi aktif (membungkus, tidak terpotong), keterangan `Nama tampil di seluruh aplikasi`.
- Owner: kartu punya aksi `Ubah nama` yang membuka Dialog. Supervisor: kartu tampil tanpa aksi.
- Setelah sukses, nama baru tampil konsisten di kartu, header shell, footer "Organisasi aktif", dan modal Pilih organisasi tanpa reload penuh. Perubahan masuk Riwayat aktivitas bila jenis `tenant` didukung feed; bila tidak, catat sebagai keterbatasan.

## Detail

- Dialog `Ubah nama organisasi`: field `Nama organisasi` terisi nama sekarang dan langsung fokus; tombol `Simpan` (nonaktif bila kosong atau tidak berubah) dan `Batal`.
- Menyimpan: `Menyimpan…`, field dan tombol nonaktif, dialog tidak bisa ditutup.
- Sukses: dialog tertutup, toast/status `Nama organisasi diperbarui.`, nilai di semua lokasi di atas diperbarui.
- 422: pesan di bawah field. 403: `Hanya Owner yang dapat mengubah nama organisasi.` 401/419: `/login?expired=1`.
- Hasil tidak pasti: jangan kirim ulang otomatis; muat ulang sesi/nama, lalu tunjukkan apakah nama sudah berubah sebelum mengizinkan simpan lagi.

## State

Kartu (Owner/Supervisor, nama panjang); dialog: awal, tidak berubah, kosong, tidak valid, menyimpan, sukses, 403/422, tidak pasti.

## Mobile (390×844)

Kartu satu kolom seperti grid rilis; aksi `Ubah nama` target sentuh ≥ 44 px; dialog lebar viewport minus 16 px tiap sisi, tombol lebar penuh, tanpa scroll.

## Kriteria terima

- Owner mengubah nama di Lainnya; nama baru tampil di kartu, header shell, footer, dan modal Pilih organisasi; ID dan data lain tidak berubah.
- Supervisor tidak melihat aksi; API menolak 403.
- Tanpa overflow di 1440×900 dan 390×844; keyboard dan screen reader berfungsi.
- Tes frontend: Owner sukses, tidak berubah/kosong nonaktif, 422, Supervisor tanpa aksi, propagasi nama ke shell.

## Di luar lingkup

Hapus, gabung, pindah kepemilikan organisasi; logo/branding; perubahan kartu Lainnya yang lain; alur Pilih/Tambah organisasi (spec terpisah).
