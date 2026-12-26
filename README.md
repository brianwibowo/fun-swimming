# Fun Swimming Course — ERP admin

Aplikasi internal untuk input WhatsApp, pendaftaran anak atau dewasa/lansia, penerbitan paket, jadwal latihan, absensi, laporan perkembangan, penerimaan pembayaran, dan pengeluaran honor pelatih. UI menggunakan React dan Vite dengan token tema MIT dari Shadcn Admin. NestJS melayani REST API, Prisma menyimpan data di PostgreSQL. Pengguna masuk dengan email dan kata sandi. Dashboard mengikuti peran yang ditetapkan admin. Sesi cookie berlaku 12 jam.

## Akses admin

Email awal adalah `admin@funswim.test`. Untuk instalasi baru, tetapkan `ADMIN_EMAIL` di file `.env` agar admin utama memakai alamat yang diinginkan. Pada startup pertama, API menyimpan hash dari `ADMIN_PASSWORD` di PostgreSQL. Migrasi mempertahankan ID dan sandi akun lama. Alamat login umumnya menjadi `<nama-pengguna>@funswim.test`. Alamat untuk nama lama yang tidak cocok menjadi `akun-<id>@legacy.funswim.test`. Admin dapat melihat daftar alamat di Manajemen pengguna. Setelah admin mengubah kata sandi melalui **Pengaturan → Akun saya → Ganti kata sandi**, perubahan bertahan setelah restart.

Jika admin lupa kata sandi, pengelola server membuat kode sekali pakai. Dari source yang sudah dibangun, jalankan `npm run admin:recover`. Pada VPS jalankan `docker compose exec api npm run admin:recover`. Berikan kode hanya kepada admin melalui kanal pribadi. Pilih **Lupa kata sandi?**, masukkan email, kode dan kata sandi baru. Untuk pengguna lain, tambahkan email, misalnya `npm run admin:recover -- staf@funswim.test`. Kode berlaku 15 menit dan penerbitan kode baru menggantikan kode lama. Penggantian maupun pemulihan kata sandi menutup seluruh sesi akun ini.

Di **Pengaturan → Akun saya**, pengguna dapat mengubah nama tampilan dan kata sandinya. Semua admin dapat membuat akun Admin, Pelatih, dan Siswa melalui **Manajemen pengguna**. Akun admin pertama dilindungi dari penghapusan dan penonaktifan. Menonaktifkan pengguna menutup seluruh sesi akun tersebut.

Untuk mengganti kata sandi pengguna lain, buka **Pengaturan → Manajemen pengguna → Edit → Ganti kata sandi**. Masukkan kata sandi baru dua kali dan pilih **Simpan perubahan**. Pengguna harus masuk kembali di semua perangkat dan kode pemulihan lama tidak berlaku lagi. Hanya pemilik akun admin utama yang bisa mengubah kata sandinya lewat **Akun saya**.

Pelatih mengisi absensi dan evaluasi pada sesi yang ditugaskan kepadanya. Akun **Siswa** dipakai oleh siswa atau orang tua. Admin memilih satu atau beberapa profil murid untuk akun tersebut. Jika ada beberapa profil, orang tua bisa berpindah anak di beranda untuk melihat jadwal, saldo, evaluasi, dan mencatat kehadiran melalui **Absen sesi ini**. Migrasi mengalihkan akun Wali lama ke peran Siswa dengan email, sandi, serta tautan anak yang sama.

## Alur operasional

1. Buka **Data murid**. Cari nama, wali, atau nomor WhatsApp sebelum memilih **Daftarkan murid**. Beberapa anak bisa memakai nomor kontak wali yang sama. Untuk memberikan akses portal, pilih **Buat akses siswa** di profil murid yang baru didaftarkan, lalu isi email dan sandi keluarga. Akun langsung tertaut ke profil tersebut.
2. Di profil murid, pilih **Tambah paket**, pilih paket dan tanggal mulai, lalu periksa jatah dan masa berlaku. Paket menyimpan salinan ketentuan katalog saat diterbitkan.
3. Pilih **Jadwalkan sesi** dari paket di profil murid untuk memilih pertemuan yang masih tersedia. Untuk pembayaran, **Catat pembayaran** membuka invoice paket tersebut. Admin juga dapat mengatur peserta dari **Jadwal & Sesi**. Setiap jadwal menahan satu kuota sampai kehadiran dicatat. Saldo sesi terpotong saat murid hadir. Sistem menolak waktu latihan yang saling bertabrakan untuk murid yang sama, termasuk saat memakai dua paket berbeda.
4. Setelah latihan dimulai, pilih status per murid lalu simpan. Seluruh daftar yang diubah dalam sekali simpan diproses dalam satu transaksi. Riwayat pertemuan di profil murid mencatat waktu koreksi, perubahan status, dan saldo setelah setiap perubahan.
5. Untuk memindahkan jadwal, buka pertemuan asal, pilih **Pindahkan peserta ke pertemuan lain**, lalu simpan. Sistem mengembalikan sesi yang telah terpakai dan mendaftarkan peserta ke jadwal pengganti dalam satu transaksi. Pertemuan pengganti harus masuk dalam masa berlaku paket dan belum selesai. Untuk booking lama dengan paket habis, pilih **Ganti paket peserta** di daftar hadir sebelum mencatat Hadir. Pilih paket lain milik murid tersebut dengan program, masa berlaku, dan kuota yang sesuai. Tambahkan paket baru di profil untuk perpanjangan.

6. Di kalender atau daftar sesi, buka pertemuan lalu pilih **Laporan latihan**. Pilih nama murid yang hadir, cek riwayat, isi **Exercise** dan **Result**, lalu pilih **Simpan & publikasikan**. Draf tiap murid tetap ada selama pertemuan terbuka. Keluarga hanya melihat hasil yang sudah terbit untuk anak yang tertaut.
7. Di **Keuangan → Pembayaran**, buka nomor invoice untuk mencatat cicilan atau pelunasan. Koreksi penerimaan membutuhkan alasan dan menyimpan riwayat. Pembatalan invoice tetap mempertahankan jadwal dan paket agar admin dapat menerbitkan tagihan pengganti. Bila layanan juga dibatalkan, perbarui keduanya secara terpisah. Paket lama tanpa invoice bisa ditagihkan manual.
8. Di **Katalog Layanan**, booking untuk peserta baru atau murid terdaftar membuat invoice. Untuk peserta baru, daftarkan murid lalu tautkan invoice ke profilnya untuk mengaktifkan paket. Jam pada booking adalah permintaan. Setelah profil tertaut, buka **Jadwalkan sesi** dari invoice untuk mengonfirmasi slot di kelas yang tersedia atau membuat kelas sekaligus memasukkan murid.
9. Di **Jadwal & Sesi**, gunakan **Rekap kehadiran** atau **Perkembangan murid** untuk menelusuri riwayat lintas pertemuan. Di portal Siswa, pilih **Riwayat & progres** untuk membuka perkembangan anak yang dipilih.
10. Di **Data Pelatih**, isi profil dan lisensi sebelum penugasan. Selesaikan atau alihkan seluruh sesi yang masih berjalan atau akan datang sebelum menonaktifkan pelatih. Pelatih nonaktif tetap tercantum di riwayat.

## Panduan revisi FSC v1.5

- Di **Data Murid → Import Data**, unduh template atau pilih CSV/XLSX hingga 8 MB dan 500 baris. Hanya **Nama Murid** yang wajib. Tinjau pratinjau sebelum menyimpan. Nama yang sama setelah huruf besar-kecil dan spasi diseragamkan perlu persetujuan admin. Impor membuat profil baru tanpa menimpa data lama. Kelas dan keanggotaan dari file menjadi catatan profil. Paket, jadwal, tagihan, dan akun tetap dibuat terpisah.
- Di **Jadwal & Sesi → Grup latihan**, atur anggota, kategori, pelatih dan **Lokasi / lapangan**. Saat menjadwalkan pertemuan, pilih grup lalu paket yang sesuai untuk tiap peserta. Mengubah anggota grup tidak mengubah peserta pada sesi yang sudah dibuat. Migrasi mengambil anggota awal dari pertemuan terakhir setiap grup. Periksa kembali daftar tersebut sebelum membuat sesi baru.
- Jadwal bisa disimpan dengan pelatih **Belum ditentukan** atau nama manual. Hanya pelatih yang dipilih dari daftar resmi yang mendapat akses ke sesi, bisa dicatat kehadirannya sebagai pelatih, dan masuk rekap honor.
- **Pusat pengingat** di ikon lonceng menampilkan jadwal dan laporan baru untuk akun Siswa yang sesuai. Setiap menit sistem memeriksa sesi yang telah selesai dalam WIB. Pelatih terdaftar mendapat pengingat untuk tiap murid yang hadir dan belum punya laporan. Setelah publikasi, pengingat mengisi laporan hilang. Admin dapat memantau penerima dan status baca. Pengingat ini hanya di aplikasi.
- **Keuangan** menyatukan pembayaran dan riwayat invoice. Di **Rekap penggajian → Tambah honor**, pilih pelatih dan periode. Jumlah sesi dan menit berasal dari kehadiran pelatih. Admin mengisi nominal total sesuai kesepakatan. **Tandai dibayar** mencatat satu pengeluaran pada tanggal pembayaran. Periode rekap seorang pelatih tidak boleh beririsan, termasuk tanggal pertama dan terakhir. Pembayaran rekap lama yang beririsan dengan periode yang sudah dibayar ditolak.
- Di **Katalog Layanan**, admin dapat mengunggah, mengganti, atau menghapus gambar per jenis layanan. Foto JPG, PNG, atau WebP hingga 5 MB dan 25 megapiksel disimpan sebagai WebP di PostgreSQL. Katalog dan formulir booking memakai gambar yang sama. Pelatih dan siswa hanya dapat melihatnya.

## Aturan awal untuk konfirmasi klien

- **Hadir** memakai satu sesi. **Izin, alpa, dijadwalkan ulang, dibatalkan pelatih**, dan **terjadwal** memakai nol. Koreksi status mengembalikan atau memakai selisih sesi. Aturan debit ada di `shared/workflow.ts`.
- Alpa membuat paket kedaluwarsa. Pertemuan terjadwal yang belum dikonfirmasi sampai akhir sesi (WIB) diproses otomatis saat API berjalan. Check-in siswa atau wali mencatat hadir dan memakai satu sesi. Admin dapat mencatat konfirmasi WhatsApp lebih awal di daftar hadir. Jadwal historis sebelum migrasi tidak diproses surut.
- Setelah menerima izin atau permintaan pindah jadwal lewat chat, admin mencatat izin pada pertemuan terkait dan memilih **Keanggotaan → Bekukan**. **Buka kembali** mengaktifkan akses dan mempertahankan saldo. Masa berlaku bertambah sesuai jumlah hari kalender pembekuan. Jika masa berlaku sudah lewat setelah dihitung ulang, admin menentukan tanggal akhir baru.
- Privat Silver dan Bronze memakai saldo per anak. Harga di katalog merupakan harga yang tertulis di dokumen klien. Admin memasukkan nominal tagihan tiap peserta Silver, Bronze, dan ekstrakurikuler sesuai kesepakatan. Invoice mewakili jumlah yang ditagih, penerimaan dicatat saat pembayaran masuk.
- Masa 35 hari untuk privat dan grup mencakup tanggal mulai sebagai hari pertama. Program dengan masa berlaku yang belum disebut di katalog memakai tanggal akhir kosong. Kapasitas awal untuk program tanpa angka kapasitas adalah satu peserta. Admin bisa mengubah ketentuan di **Layanan & Paket**.
- Profil yang baru didaftarkan langsung tersedia untuk proses internal. Ringkasan dibentuk dari data operasional yang tercatat di aplikasi.
- Admin dapat memilih **Hapus** di Data Murid, Data Pelatih, atau Keanggotaan. Konfirmasi mengeluarkan baris dari daftar operasional. Gunakan **Dihapus → Pulihkan** di halaman yang sama untuk mengembalikannya. Riwayat absensi, invoice, pembayaran, dan honor tetap tersimpan. Menghapus keanggotaan tidak membatalkan tagihan.
- Pulihkan murid untuk menampilkan kembali paketnya. Paket yang sebelumnya dihapus satu per satu tetap perlu dipulihkan lewat Keanggotaan. Selesaikan dahulu jadwal yang masih berjalan atau mendatang. Untuk profil yang masih dipakai, periksa juga grup latihan dan akun aktif.

## Menjalankan dari source

Gunakan Node.js 24, npm, dan satu database PostgreSQL. Buat file `.env` di root dengan `DATABASE_URL` dan `ADMIN_PASSWORD` minimal 6 karakter. Contoh URL untuk database milik proyek adalah `postgresql://funswim:PASSWORD@127.0.0.1:5432/funswim`. Jaga file ini tetap privat.

```sh
npm ci
npm run build
npm run migrate
npm start
```

Di terminal lain jalankan `npm run dev:web -- --host 127.0.0.1 --port 5175`, lalu buka `http://127.0.0.1:5175`. Vite meneruskan permintaan API ke port 3100.

Untuk uji integrasi gunakan `npm test` dengan database lokal khusus pengembangan. Pengujian membuat skema acak, menjalankan migrasi, membuka API di port loopback sementara, dan membersihkan skema itu setelah selesai.

Untuk menguji login, navigasi desktop dan seluler serta interaksi tiap peran di Chromium, jalankan `npx playwright install chromium` lalu `npm run test:browser`. Jika Chrome sudah terpasang, gunakan `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`. Uji browser membuat skema dan data demo sementara.

Untuk mengulang uji kegunaan lintas akun dari pendaftaran sampai laporan dibaca keluarga, gunakan `PLAYWRIGHT_CHANNEL=chrome npm run test:usability`. [Hasil uji desktop dan ponsel](docs/usability/hasil.md)

Jalankan `PLAYWRIGHT_CHANNEL=chrome npm run test:regression` untuk menguji skenario tambahan penjadwalan dan koreksi, booking dan honor, serta pembaruan portal lintas akun dan tab. Gunakan database uji lokal yang sama dengan rangkaian tes lainnya.

### Pratinjau pada checkout ini

Untuk menyiapkan demo baru, jalankan `npm run demo:seed` setelah build dan migrasi. Seed lokal membuat akun `pelatih@funswim.test` dan `siswa@funswim.test` dengan sandi `secret123`. Pada instalasi demo baru, tetapkan `ADMIN_EMAIL=admin@funswim.test` dan `ADMIN_PASSWORD=secret123` sebelum startup pertama untuk login admin yang sama. Seed dapat dijalankan ulang.

Check-in tersedia selama sesi berlangsung. Untuk demo lokal, `FSC_DEMO_PREVIEW=true` di file `.env` juga membuka check-in jadwal mendatang pada paket aktif. Opsi ini diabaikan pada mode produksi. Pengingat sesi dan laporan memakai notifikasi di aplikasi. Pengiriman melalui WhatsApp dan email belum diaktifkan.

Setiap reservasi memiliki satu identitas di database dan menyimpan rincian transaksi saat pemesanan. Nilai evaluasi terkait ke satu kehadiran. PostgreSQL membatasi skor pada 0–100 dan mengharuskan paket di baris kehadiran menjadi milik siswa yang sama. Jawaban formulir kesehatan tetap berupa dokumen per pendaftaran karena pertanyaannya berbeda untuk anak dan dewasa.

Kata sandi awal admin lokal berasal dari `.env`. Untuk menyalakan kembali database pratinjau setelah komputer dimulai ulang, jalankan perintah berikut dari root proyek, lalu jalankan API dan Vite seperti di atas. Cluster privat ini memakai socket di dalam `.local`.

```sh
pg_ctl -D .local/postgres -l .local/pg.log -o "-c listen_addresses='' -k '$PWD/.local/pgsocket' -p 55482" start
```

## Deploy di VPS dengan Docker Compose

Siapkan Docker Engine dengan Compose, arahkan DNS domain ERP ke VPS, dan sediakan port TCP 80 dan 443 untuk Caddy. Salin source ke VPS, lalu dari direktori proyek jalankan:

```sh
cp .env.example .env
chmod 600 .env
```

Isi `FSC_DOMAIN`, `ADMIN_PASSWORD`, dan `POSTGRES_PASSWORD` di file tersebut. Gunakan keluaran `openssl rand -hex 32` untuk kata sandi PostgreSQL agar aman digunakan dalam URL koneksi.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=60 api
```

Buka domain melalui HTTPS. Caddy menyajikan frontend dan memproksikan `/api`. API menunggu PostgreSQL siap dan menerapkan migrasi saat mulai. Data PostgreSQL dan sertifikat TLS berada di volume terpisah. Compose hanya memublikasikan port web.

Untuk membuat backup database sebelum pembaruan:

```sh
umask 077
docker compose exec -T db pg_dump -U funswim -d funswim -Fc > "funswim-$(date +%F-%H%M%S).dump"
```

Simpan salinan terenkripsi di luar VPS dan uji pemulihan ke database terpisah. Penjadwalan backup dan tujuan penyimpanan mengikuti lingkungan VPS.
