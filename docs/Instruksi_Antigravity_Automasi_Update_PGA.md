# Instruksi Antigravity --- Automasi Update & Deployment PGA

## Tujuan

Bangun workflow otomatis untuk memperbarui aplikasi PGA dari Development
sampai Production pada server Windows Server 2019, dengan Git sebagai
kontrol versi dan PostgreSQL tetap menggunakan konfigurasi masing-masing
environment.

**Prioritas utama: Production tidak boleh rusak, konfigurasi rahasia
tidak boleh tertimpa, dan rollback harus tersedia.**

Dokumen ini adalah spesifikasi implementasi. Jangan langsung menjalankan
deployment atau mengubah service Production saat membaca instruksi ini.

------------------------------------------------------------------------

## 1. Kondisi lingkungan saat ini

### Server dan aplikasi

-   OS server: Windows Server 2019 Standard.
-   Root aplikasi: `D:\PGA\applications`
-   Folder Development: `D:\PGA\applications\PGA-Development`
-   Folder Production: `D:\PGA\applications\PGA`
-   Production service NSSM: `PGA-Next`
-   NSSM executable: `C:\Tools\nssm-2.24\win64\nssm.exe`
-   Production AppDirectory saat ini: `D:\PGA\applications\PGA`
-   Production executable: `C:\Program Files\nodejs\node.exe`
-   Production start command saat ini:
    `D:\PGA\applications\PGA\node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000`
-   Production port: `3000`
-   Development port: `3001`
-   Node.js saat ini: `v26.13.1`
-   npm saat ini: `11.20.0`
-   Database PostgreSQL service: `postgresql-x64-18`, port `5432`.
-   Production memakai `.env.local` sendiri.
-   Development memakai `.env.local` sendiri dan harus terhubung ke
    database Development, bukan database Production.

### Git

Repository GitHub: `https://github.com/RidhoMuhp/PGA-Operations.git`

Branch: - `development`: pekerjaan dan pengujian. - `main`: versi yang
disetujui untuk Production.

Commit yang terakhir diketahui: -
`681899d refactor: modernize PGA application UI and UX`

Pada saat dokumen ini dibuat, Development dan Production sudah
disinkronkan ke `681899d`, `npm ci` berhasil di Production, dan
`npm run build` Production berhasil. Service Production belum boleh
diasumsikan sudah direstart hanya berdasarkan hasil build.

### Folder dan file yang harus dilindungi

Jangan pernah menghapus, menimpa, meng-commit, atau mengirim ke
GitHub: - `.env.local` - `.env.local.backup` - `logs\` - file backup
database - konfigurasi rahasia, password, token, connection string, dan
auth secret.

Jangan pernah mencetak isi `.env.local` ke log atau terminal.

Jangan mengubah database, menjalankan migrasi, menghapus data, atau
melakukan restore database sebagai bagian dari deployment otomatis
kecuali ada prosedur migrasi terpisah yang secara eksplisit disetujui.

------------------------------------------------------------------------

## 2. Workflow yang diinginkan

### A. Development

1.  Developer bekerja hanya di `PGA-Development` pada branch
    `development`.
2.  Jalankan lint, test, dan build sesuai script yang tersedia.
3.  Pastikan konfigurasi Development menunjuk ke database Development.
4.  Periksa perubahan Git dan buat commit.
5.  Push branch `development` ke GitHub.
6.  Periksa hasil pengujian dan perubahan sebelum promosi ke `main`.

### B. Promosi versi ke main

Sediakan proses yang aman untuk mempromosikan `development` ke `main`.

Persyaratan: - Pastikan working tree bersih. - Pastikan branch aktif dan
commit yang akan dipromosikan jelas. - Fetch remote terlebih dahulu. -
Pastikan `development` berasal dari riwayat `main` yang benar. - Jangan
gunakan `reset --hard`, force push, rebase destruktif, atau menghapus
branch. - Gunakan fast-forward bila memungkinkan; jika tidak, berhenti
dan jelaskan konflik kepada pengguna. - Sebelum push, tampilkan
ringkasan commit dan perubahan yang akan dikirim. - Minta persetujuan
eksplisit pengguna sebelum push/merge ke `main`. - Jangan otomatis merge
Pull Request atau mengubah branch default GitHub.

### C. Deployment Production

Buat satu entry point PowerShell yang mudah dijalankan, misalnya:

`D:\PGA\applications\deploy-production.ps1`

Sediakan mode seperti: - `-Preflight`: hanya pemeriksaan, tidak mengubah
apa pun. - `-Deploy`: menjalankan deployment setelah seluruh pemeriksaan
lolos. - `-Rollback`: mengembalikan release sebelumnya setelah
konfirmasi. - `-Status`: menampilkan versi Git, status service, dan
health check.

Nama parameter boleh disesuaikan jika ada rancangan yang lebih baik,
tetapi harus sederhana dan terdokumentasi.

------------------------------------------------------------------------

## 3. Persyaratan keselamatan deployment

### Preflight wajib

Sebelum deployment, script harus memeriksa:

1.  Berjalan dengan hak akses yang memadai.
2.  Folder Production benar: `D:\PGA\applications\PGA`.
3.  Remote Git benar: repository PGA yang ditentukan.
4.  Branch Production adalah `main`.
5.  Working tree bersih, kecuali item yang secara eksplisit diizinkan
    seperti `logs\` dan file environment lokal yang memang diabaikan
    Git.
6.  Remote `origin/main` tersedia dan commit target diketahui.
7.  Tidak ada proses Git/npm/build/deployment lain yang sedang berjalan
    pada folder/release yang sama.
8.  Node.js dan npm tersedia.
9.  PostgreSQL service tersedia/berjalan. Jangan restart PostgreSQL.
10. NSSM service `PGA-Next` ditemukan dan konfigurasi targetnya sesuai.
    Jangan mengubah konfigurasi NSSM tanpa persetujuan.
11. `.env.local` tersedia. Periksa keberadaan saja; jangan tampilkan
    nilainya.
12. Ruang disk mencukupi untuk backup dan release baru.
13. Target commit dan commit aktif ditampilkan dengan jelas.

Jika pemeriksaan kritis gagal, hentikan proses sebelum menyentuh service
atau source Production.

### Strategi release yang direkomendasikan

Utamakan model **release/staging terpisah dan aktivasi atomik**, bukan
membangun langsung ke folder yang sedang dijalankan oleh `next start`.

Pertimbangkan struktur seperti:

``` text
D:\PGA\
  applications\
    PGA\                  # folder aktif saat ini / kompatibilitas
    PGA-Development\
  releases\
    <commit-id>\
  shared\
    production.env        # jika desain memerlukan, proteksi ACL ketat
  backups\
    deployments\
  logs\
  scripts\
```

Namun, jangan langsung memindahkan folder Production atau mengganti
`AppDirectory` NSSM. Audit dahulu dependensi aplikasi terhadap lokasi
file, `.env.local`, upload/vault, logs, dan konfigurasi service.

Jika staging release terpisah layak: - Buat release baru dari commit
target yang sudah diverifikasi. - Pasang dependency berdasarkan
`package-lock.json`. - Salin konfigurasi Production secara aman dari
lokasi shared/backup tanpa menampilkan secret. - Build release baru di
lokasi staging, bukan di `.next` yang sedang dipakai service aktif. -
Jalankan pemeriksaan health/smoke test pada release staging bila
memungkinkan. - Aktifkan release baru dengan prosedur yang kompatibel
dengan Windows/NSSM. - Simpan minimal beberapa release sebelumnya untuk
rollback. - Pastikan log, upload, dan data persisten tidak tersimpan di
folder release yang akan diganti.

Jika strategi release terpisah terlalu berisiko untuk struktur saat ini,
implementasikan prosedur sederhana yang aman dengan downtime
terkontrol: 1. Backup source, `.next` yang aktif, file konfigurasi yang
diperlukan, dan metadata Git. 2. Verifikasi backup dapat dibaca. 3.
Hentikan service hanya setelah backup dan semua pemeriksaan berhasil. 4.
Update source ke commit target secara fast-forward. 5. Jalankan `npm ci`
dan `npm run build`. 6. Jika seluruh langkah berhasil, start service. 7.
Jika ada kegagalan, pulihkan source/build sebelumnya dan start service
sebelumnya. 8. Jangan pernah meninggalkan service dalam keadaan berhenti
tanpa memberikan status yang jelas.

Jangan melakukan build di folder `.next` aktif ketika server Next.js
sedang melayani request, kecuali telah dibuktikan aman melalui
arsitektur staging.

### Health check setelah aktivasi

Setelah service dinyalakan: - Pastikan service `PGA-Next` berstatus
`Running`. - Periksa port `3000`. - Lakukan HTTP health check ke
`http://127.0.0.1:3000` dengan timeout yang wajar. - Jika endpoint
health khusus belum ada, usulkan endpoint ringan yang tidak membocorkan
informasi internal. - Periksa log aplikasi untuk error startup. - Jangan
menganggap HTTP 200 saja membuktikan koneksi database benar. - Tambahkan
smoke test yang aman untuk memastikan aplikasi dapat mengakses database
Production tanpa mengubah data. - Jika health check gagal, jalankan
rollback otomatis hanya jika rollback telah diuji dan aman; jika tidak,
hentikan dan minta tindakan operator dengan instruksi yang jelas.

------------------------------------------------------------------------

## 4. Rollback dan backup

Setiap deployment harus memiliki ID/commit release dan catatan waktu.

Backup minimal: - Source/commit sebelumnya. - Build `.next` sebelumnya
atau release sebelumnya yang siap dijalankan. - Konfigurasi service NSSM
(metadata konfigurasi saja, jangan log secret). - File konfigurasi lokal
yang diperlukan. - Referensi backup database terbaru.

Jangan membuat salinan database besar secara otomatis tanpa kebijakan
backup yang sudah ada. Deployment aplikasi tidak boleh mengubah
database.

Rollback harus: - Memilih release sebelumnya yang diketahui berhasil. -
Tidak menghapus release lain. - Tidak menjalankan `git reset --hard`. -
Tidak mengubah database. - Mengembalikan service ke versi sebelumnya. -
Melakukan health check lagi setelah rollback.

------------------------------------------------------------------------

## 5. Logging dan laporan

Setiap eksekusi harus menghasilkan log di lokasi khusus, misalnya:

`D:\PGA\logs\deployments\`

Log harus mencatat: - Waktu mulai dan selesai. - Mode yang dijalankan. -
Commit sebelum dan sesudah. - Tahap yang berhasil/gagal. - Durasi tiap
tahap. - Status service sebelum/sesudah. - Hasil health check. - Lokasi
backup/release. - Instruksi tindakan berikutnya.

Jangan pernah mencatat: - Isi `.env.local`. - Password. - Token. -
Database URL lengkap. - Auth secret.

Tampilkan ringkasan akhir yang mudah dipahami, misalnya: - Deployment
berhasil. - Commit aktif. - Service Running/Stopped. - Health check
berhasil/gagal. - Lokasi backup. - Jika gagal, tahap dan penyebabnya.

------------------------------------------------------------------------

## 6. File yang diminta dari Antigravity

Implementasikan dan dokumentasikan:

1.  `scripts/deploy-production.ps1` --- entry point deployment.
2.  `scripts/promote-development.ps1` --- pemeriksaan dan promosi branch
    lokal `development` ke `main`, dengan persetujuan sebelum perubahan
    remote.
3.  `scripts/check-production.ps1` --- pemeriksaan status Git, service,
    port, dan health.
4.  `DEPLOYMENT.md` --- panduan penggunaan, prasyarat, alur normal,
    rollback, dan pemecahan masalah.

Jika lebih baik menggunakan satu script PowerShell dengan beberapa mode,
boleh; hindari duplikasi logika.

Tambahkan guard agar script hanya berjalan pada path yang sudah
diizinkan dan menolak folder yang salah.

Jangan menyimpan credential GitHub di script. Gunakan autentikasi Git
yang sudah dikonfigurasi di mesin.

Jangan membuat scheduled task atau deployment otomatis setiap kali ada
push. Deployment harus tetap manual dengan satu perintah dan persetujuan
operator sampai sistem terbukti stabil.

------------------------------------------------------------------------

## 7. Pengujian implementasi

Sebelum menyatakan selesai:

1.  Lakukan code review script.
2.  Jalankan mode `-Preflight` dan `-Status` saja.
3.  Uji kondisi working tree kotor.
4.  Uji remote tidak tersedia.
5.  Uji target branch bukan `main`.
6.  Uji `.env.local` tidak tersedia.
7.  Uji build gagal.
8.  Uji service gagal start.
9.  Uji rollback pada salinan/staging, bukan Production aktif.
10. Pastikan script tidak pernah menjalankan perintah destruktif tanpa
    konfirmasi eksplisit.

**Jangan menjalankan `-Deploy`, menghentikan/restart `PGA-Next`,
mengubah konfigurasi NSSM, memindahkan folder Production, atau
memodifikasi database selama tahap implementasi dan pengujian awal.**
Minta persetujuan pengguna setelah hasil audit dan rencana perubahan
ditampilkan.

------------------------------------------------------------------------

## 8. Kriteria selesai

Implementasi dianggap selesai jika: - Satu perintah dapat memeriksa
status update. - Satu perintah dapat melakukan deployment Production
dengan preflight, backup, build, aktivasi, dan health check. - Rollback
terdokumentasi dan diuji di staging. - Tidak ada secret yang tercetak
atau masuk Git. - Database Production tidak tersentuh oleh deployment. -
Development dan Production tetap memakai environment/database
masing-masing. - Service NSSM tetap menggunakan konfigurasi yang
benar. - Tidak ada deployment otomatis tanpa persetujuan pengguna.

**Instruksi akhir:** Mulai dengan audit repository, script, struktur
folder, `.gitignore`, konfigurasi NSSM, dan alur runtime yang ada.
Berikan rencana implementasi dan daftar file yang akan dibuat/diubah
terlebih dahulu. Implementasikan script dan dokumentasi tanpa
menjalankan deployment Production. Jangan mengasumsikan detail yang
belum diperiksa dan jangan mengubah arsitektur Production secara
sepihak.
