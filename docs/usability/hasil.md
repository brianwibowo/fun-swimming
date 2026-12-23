# Uji kegunaan ERP Fun Swimming Course

**24 Desember 2026, revisi v1.5.** Perjalanan dari pendaftaran sampai keluarga membaca laporan lulus 24 tahap pada desktop dan 24 tahap pada emulasi ponsel di Chrome. Pemeriksaan akhir pada setiap perjalanan menemukan satu profil, satu akun siswa yang tertaut, satu cicilan dan tepat satu pemotongan sesi untuk murid yang diuji.

## Hasil setelah perbaikan

| Bagian | Perilaku yang terverifikasi |
| --- | --- |
| Draf laporan grup | Saat pelatih berpindah murid, membuka absensi, atau menyimpan laporan peserta lain, draf murid pertama tetap tersedia. Pengujian memeriksa dua isian Daily Progress Report, **Exercise** dan **Result**. Ada penanda perubahan yang belum disimpan. |
| Konfirmasi simpan | Pesan berhasil terlihat di dekat tombol simpan. Setelah halaman dimuat ulang, laporan yang sudah tersimpan terbuka pada murid yang sama. |
| Pendaftaran | Sebelas pertanyaan tambahan anak dapat dibuka sesuai kebutuhan. Di ponsel 390 px, tinggi isi formulir awal turun dari 1.760 ke 823 px dan tombol simpan langsung terlihat. Menutup formulir yang sudah diisi meminta konfirmasi. Memilih **Lanjut mengisi** mempertahankan jawaban. |
| Akses keluarga | Admin memilih **Buat akses siswa** dari profil yang baru didaftarkan. Profil tersebut langsung tertaut. Setelah profil dibuka kembali, admin dapat melihat email dan status akun. Keluarga berhasil masuk menggunakan email itu. |
| Bukti kehadiran | Nama kelas dan status **Absensi tercatat** tetap terlihat di beranda setelah halaman dimuat ulang. Saldo berubah dari 4 menjadi 3 dan riwayat memuat satu kehadiran. |
| Pengingat | Keluarga membuka jadwal dan laporan anak dari lonceng. Pelatih membuka pengingat sesi selesai langsung pada murid yang sesuai. Pengingat hilang setelah publikasi. Dua permintaan bersama menghasilkan satu pengingat per penerima, pemesanan, dan jenis. |
| Data Murid dan Data Pelatih | Pada lebar 360, 390 dan 768 px, nama terbaca per kata. Kolom sejajar dan tabel lebar dapat digulir tanpa memperlebar halaman. |
| Tabel ponsel | Pada lebar 320 dan 390 px, nomor invoice terbaca satu baris dengan ukuran tombol 123 × 40 px. Pelatih dapat mengetuk nama kelas untuk membuka sesi langsung dari kolom pertama. |
| Menu ponsel | Pada ketiga peran, fokus masuk ke menu saat dibuka. Tab dan Shift+Tab tetap di dalam menu. Escape menutup menu dan mengembalikan fokus ke tombol **Menu**. |

Perbandingan pada lebar 390 px tersedia untuk invoice dan jadwal pelatih. [Invoice sebelum](keuangan-390.png) · [Invoice sesudah](keuangan-390-sesudah.png) · [Jadwal sebelum](sesi-pelatih-390.png) · [Jadwal sesudah](sesi-pelatih-390-sesudah.png)

## Alur yang dijalankan

Pengujian menjalankan 24 tahap per ukuran layar melalui UI dengan login terpisah untuk admin, siswa, dan pelatih. Dua pengujian penuh memakai Chrome pada desktop 1440 × 900 dan emulasi ponsel sentuh 390 × 844. Pemeriksaan tambahan mencakup tampilan 320 px dan navigasi keyboard. Database awal setiap pengujian berisi data contoh dan satu kelas grup yang sedang berlangsung. Akun siswa dan data murid baru dibuat oleh admin dari UI. Aturan waktu check-in normal aktif.

| Tugas | Hasil yang diperiksa |
| --- | --- |
| Admin mendaftarkan anak dari percakapan WhatsApp | Alamat sengaja dikosongkan. Fokus kembali ke isian yang kurang dan nama serta nomor WhatsApp tetap terisi. Setelah diperbaiki, hanya satu profil tercatat. |
| Admin mengaktifkan paket, menerima cicilan, dan menjadwalkan sesi | Paket berisi 4 sesi. Cicilan Rp50.000 pada invoice Rp200.000 menyisakan Rp150.000. Menambahkan anak ke jadwal mempertahankan saldo 4 sesi. |
| Admin membuat akses keluarga | Akun Siswa berhasil dibuat, ditautkan ke anak yang baru didaftarkan, dan digunakan untuk masuk. |
| Siswa melakukan check-in | Beranda menampilkan kelas dan saldo. Sesudah check-in saldo menjadi 3 sesi dan tetap 3 setelah halaman dimuat ulang. Riwayat menampilkan satu kehadiran. |
| Pelatih mencatat evaluasi | Pelatih membuka kelas hari itu, melihat siswa sudah hadir, mengisi laporan, berpindah ke absensi, lalu menyimpan laporan peserta lain. Saat kembali, kedua isian murid pertama tetap utuh dan bisa disimpan. |
| Keluarga membaca hasil latihan | Siswa yang sama bisa membaca latihan dan hasil yang dipublikasikan pelatih. Saldo tetap 3. Pemeriksaan akhir database menemukan satu pendaftaran, satu invoice dengan satu cicilan, dan satu pemotongan sesi. |

## Temuan sebelum perbaikan pada 2 Desember 2026

| Prioritas | Yang dialami pengguna | Perbaikan yang disarankan |
| --- | --- | --- |
| 1 | Saat pelatih mengisi latihan, hasil, dan target untuk murid A, memilih murid B, lalu kembali ke A, ketiga isian kosong. Tidak muncul konfirmasi. Pada uji terpisah dari akun admin, 23 karakter di kolom hasil juga kembali menjadi 0. | Pertahankan draf per murid selama sesi terbuka. Tampilkan penanda perubahan yang belum disimpan. |
| 2 | Pada layar 390 px, nomor invoice menjadi kolom vertikal selebar sekitar 10 px dan setinggi 306 px. Pada daftar sesi pelatih, tepi kiri tombol **Buka sesi** berada di posisi 528 px. Pengguna perlu menggeser tabel ke samping untuk menemukannya. | Beri ruang minimum agar nomor invoice terbaca mendatar. Jadikan nama kelas sebagai tombol buka sesi di kolom yang langsung terlihat. |
| 3 | Form pendaftaran anak mempunyai 18 isian. Tombol simpan berada setelah 11 pertanyaan opsional. Pada ponsel, isi form setinggi 1.760 px dengan area terlihat 724 px. Setelah dua isian diisi, menekan Escape lalu membuka form lagi mengosongkan keduanya. | Kelompokkan pertanyaan opsional di bagian yang bisa dibuka. Pertahankan draf atau minta konfirmasi sebelum menghapus isian. |
| 4 | Pada ketiga role, membuka menu ponsel dengan keyboard lalu menekan Tab memindahkan fokus ke kontrol header di balik menu. Escape tidak menutup menu. | Pindahkan fokus ke pilihan menu ketika terbuka. Dukungan Escape dan pengembalian fokus ke tombol Menu membantu pengguna melanjutkan navigasi. |

Pengujian awal juga mencatat tiga hambatan sepanjang alur.

- **Aktivasi akun.** Setelah mendaftarkan anak, admin harus pergi ke Pengaturan dan memilih kembali anak tersebut dari daftar berisi 222 profil pada data uji. Tindakan **Buat akses siswa** dari profil anak dapat membawa pilihan itu secara otomatis.
- **Bukti check-in.** Ketika beranda dimuat ulang setelah check-in, panel sesi bisa menampilkan “Belum ada sesi terjadwal.” Bukti hadir tetap tersedia di riwayat. Menampilkan status kehadiran sesi hari ini di beranda akan membuat hasilnya langsung terlihat.
- **Konfirmasi laporan.** Setelah tombol simpan ditekan, kurang dari separuh pesan konfirmasi terlihat pada posisi gulir saat itu. Ketika laporan grup dibuka ulang melalui alamat sesi umum, pilihan murid kembali ke peserta pertama. Letakkan status simpan di dekat tombol dan pertahankan murid yang sedang dilihat.

## Mengulang pengujian

Perintah berikut memakai Chrome dan PostgreSQL pengembangan. Jalankan dari root proyek setelah memasang dependensi.

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:usability
```

Perintah ini membuat skema PostgreSQL sementara per ukuran layar, menjalankan aplikasi dan browser, mencetak hasil setiap tahap, lalu membersihkan skema uji. Pengujian akan gagal jika hasil interaksi, relasi data atau saldo yang diperiksa berubah.

Hasil ini mencakup perilaku UI yang dapat diulang. Untuk menilai apakah alurnya mudah ditemukan tanpa petunjuk, minta admin sungguhan mendaftarkan satu anak dan pelatih mengisi laporan untuk dua anak dalam satu kelas. Amati di langkah mana mereka berhenti, kembali, atau bertanya.
