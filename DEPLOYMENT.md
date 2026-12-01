# Panduan Update & Deployment Production — PGA Operations

Dokumen ini menjelaskan prosedur standar yang aman untuk memperbarui aplikasi **PGA Operations** dari lingkungan **Development** (`D:\PGA\applications\PGA-Development`, branch `development`, port `3001`) ke **Production** (`D:\PGA\applications\PGA`, branch `main`, port `3000`, service NSSM `PGA-Next`).

---

## 1. Prasyarat & Lingkungan

| Komponen | Nilai |
| :--- | :--- |
| **OS Server** | Windows Server 2019 Standard |
| **Folder Development** | `D:\PGA\applications\PGA-Development` (branch `development`, port `3001`) |
| **Folder Production** | `D:\PGA\applications\PGA` (branch `main`, port `3000`) |
| **Service Aplikasi** | NSSM `PGA-Next` (`C:\Tools\nssm-2.24\win64\nssm.exe`) |
| **Database** | PostgreSQL `postgresql-x64-18` (port `5432`) — DB Dev & Prod terpisah |
| **Backup Deployment** | `D:\PGA\backups\deployments\<timestamp>-<commit>\` |
| **Log Deployment** | `D:\PGA\logs\deployments\` |

### Aturan Keselamatan Wajib
- **DILARANG** meng-commit, menimpa, menghapus, atau mencetak isi `.env.local`, `.env.local.backup`, `logs\`, password, token, connection string, atau auth secret.
- **DILARANG** menjalankan `git reset --hard`, `git push --force`, atau menghapus branch.
- **DILARANG** menjalankan `npm run build` di folder `.next` Production saat `PGA-Next` sedang `Running`.
- **Database PostgreSQL tidak pernah dimigrasi, direstart, atau dimodifikasi otomatis** oleh script deployment aplikasi.

---

## 2. Daftar Script Automasi

| Script | Fungsi | Hak Akses |
| :--- | :--- | :--- |
| `scripts/promote-development.ps1` | Memeriksa dan mempromosikan branch lokal `development` → `main` secara fast-forward dengan konfirmasi eksplisit. | User biasa |
| `scripts/check-production.ps1` | Pemeriksaan read-only status Git, service `PGA-Next`, PostgreSQL, `.env.local`, port `3000`, dan health check `/api/health`. | User biasa |
| `scripts/deploy-production.ps1 -Preflight` | Pemeriksaan 12 syarat keselamatan deployment tanpa mengubah apa pun. | User biasa |
| `scripts/deploy-production.ps1 -Deploy` | Menjalankan deployment Production terkontrol (backup → stop → fast-forward pull → `npm ci` → `npm run build` → start → health check + rollback otomatis bila gagal). | **Run as Administrator** |
| `scripts/deploy-production.ps1 -Rollback` | Mengembalikan Production ke backup release sebelumnya (tanpa `git reset --hard` dan tanpa mengubah DB). | **Run as Administrator** |

---

## 3. Alur Normal Update Production

### Langkah A — Verifikasi & Commit di Development
Jalankan di PowerShell pada `D:\PGA\applications\PGA-Development` (branch `development`):

```powershell
npx tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
```

Periksa `git status` (pastikan tidak ada `.env.local`, backup, atau log), lalu buat commit di branch `development`.

### Langkah B — Promosi `development` → `main`
Pratinjau perubahan terlebih dahulu (dry-run, tidak mengubah apa pun):

```powershell
.\scripts\promote-development.ps1 -DryRun
```

Jika ringkasan commit & file sudah sesuai, jalankan promosi dan ketik `PROMOTE` saat diminta:

```powershell
.\scripts\promote-development.ps1
```

### Langkah C — Backup & Migrasi Database Production (Hanya Bila Ada Perubahan Skema SQL)
Jika rilis menyertakan perubahan skema PostgreSQL (contoh: `supabase/pga_schema_latest_fixed.sql`), jalankan **manual sebagai `postgres`** setelah membuat backup database Production:

```powershell
# 1. Backup DB Production terlebih dahulu (sesuaikan nama database Production Anda)
pg_dump -U postgres -Fc -d <nama_db_production> -f "D:\PGA\backups\db-prod-$(Get-Date -Format yyyyMMdd-HHmmss).dump"

# 2. Jalankan skema SQL aditif & idempoten
psql -U postgres -d <nama_db_production> -v ON_ERROR_STOP=1 -f .\supabase\pga_schema_latest_fixed.sql
```

### Langkah D — Preflight Production (Read-Only)
Jalankan pemeriksaan sebelum deploy:

```powershell
.\scripts\deploy-production.ps1 -Preflight
```

Pastikan status **Preflight LOLOS** dan commit target sesuai.

### Langkah E — Eksekusi Deployment Production
Buka **PowerShell (Run as Administrator)**, jalankan:

```powershell
.\scripts\deploy-production.ps1 -Deploy
```

Periksa ringkasan commit aktif vs target, lalu ketik `DEPLOY` untuk memulai. Script akan otomatis:
1. Membuat backup `.next`, manifest `package*.json`, dan metadata NSSM (tanpa secret) di `D:\PGA\backups\deployments\<timestamp>-<commit>\`.
2. Menghentikan service `PGA-Next`.
3. Menarik `origin/main` dengan `git pull --ff-only`.
4. Menjalankan `npm ci` dan `npm run build`.
5. Menyalakan kembali service `PGA-Next`.
6. Menjalankan health check ke `http://127.0.0.1:3000/api/health` (verifikasi HTTP `200` + koneksi PostgreSQL `connected`).
7. Jika ada tahap gagal, menjalankan **rollback otomatis** ke release sebelumnya dan menyalakan ulang `PGA-Next`.

### Langkah F — Verifikasi Status Pasca-Deploy
```powershell
.\scripts\check-production.ps1
```

---

## 4. Prosedur Rollback Manual

Jika setelah deployment ditemukan regresi fungsional, jalankan di **PowerShell (Run as Administrator)**:

```powershell
# Rollback ke backup terbaru:
.\scripts\deploy-production.ps1 -Rollback

# Atau pilih BackupId spesifik dari D:\PGA\backups\deployments\:
.\scripts\deploy-production.ps1 -Rollback -BackupId 20261201-090000-681899d
```

Ketik `ROLLBACK` saat diminta. Script akan:
- Menghentikan `PGA-Next`,
- Melakukan checkout commit sebelumnya tanpa `git reset --hard`,
- Memulihkan folder `.next` dari backup (dan `npm ci` jika `package-lock.json` berbeda),
- Menyalakan ulang `PGA-Next` dan memverifikasi health check.

> **Catatan setelah rollback**: repository Production berada pada detached HEAD di commit stabil sebelumnya. Setelah perbaikan siap dan dipromosikan ke `origin/main`, jalankan `git -C D:\PGA\applications\PGA checkout main` sebelum menjalankan `-Deploy` berikutnya.

---

## 5. Pemecahan Masalah (Troubleshooting)

| Gejala | Penyebab Umum | Penanganan |
| :--- | :--- | :--- |
| Preflight gagal: `Working tree Production kotor` | Ada file tidak ter-track atau perubahan lokal di `D:\PGA\applications\PGA`. | Jalankan `git -C D:\PGA\applications\PGA status` dan bersihkan/pindahkan file lokal yang tidak seharusnya ada (jangan hapus `.env.local` atau `logs\`). |
| Preflight gagal: `lock file deployment aktif` | Proses deploy lain masih berjalan atau sempat terputus mendadak. | Pastikan tidak ada window deploy lain aktif, lalu hapus `D:\PGA\logs\deployments\.deploy.lock`. |
| Health check gagal: `HTTP 503` pada `/api/health` | Koneksi PostgreSQL gagal atau kredensial `.env.local` bermasalah. | Periksa status service `postgresql-x64-18` dan log `D:\PGA\applications\PGA\logs\error.log` (jangan tampilkan secret). |
| `promote-development.ps1` menolak promosi | Branch `development` tertinggal dari `origin/main` atau working tree kotor. | Commit perubahan lokal, lalu sinkronkan `development` dengan `origin/main` secara aman sebelum mengulang promosi. |
