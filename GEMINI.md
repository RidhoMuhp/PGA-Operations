# PGA Workspace Rules & Agent Operating Rules

## Lingkungan Kerja & Pemicu Skill
- Lingkungan kerja default adalah **Development**: `D:\PGA\applications\PGA-Development` (branch `development`, port `3001`, PostgreSQL Development).
- **HANYA** ketika user secara eksplisit meminta update, promosi, atau deployment ke Production (atau menyiapkan automasi deployment Production), aktifkan skill `pga-production-update` (`.agents/skills/pga-production-update/SKILL.md`) dan ikuti `docs/Instruksi_Antigravity_Automasi_Update_PGA.md`.

---

## Agent Operating Rules

### 1. Task Understanding & Planning
- Pahami tujuan, ruang lingkup, dan hasil akhir sebelum mulai bekerja.
- Periksa struktur dan implementasi yang ada sebelum membuat solusi baru.
- Untuk task kecil, langsung eksekusi tanpa rencana panjang.
- Untuk task besar atau berisiko, susun rencana singkat dan daftar file terdampak terlebih dahulu.
- Jangan memperluas ruang lingkup di luar permintaan tanpa alasan jelas dan persetujuan user.

### 2. Context & Token Efficiency
- Baca hanya file yang relevan dengan task; hindari memindai ulang seluruh repository secara berulang.
- Jangan membaca ulang file yang sudah dipahami kecuali ada perubahan atau kebutuhan verifikasi.
- Manfaatkan ringkasan pekerjaan sebelumnya alih-alih membangun ulang konteks dari awal.
- Berikan respons ringkas dan langsung membantu penyelesaian task.
- Prioritaskan perubahan kecil, terarah, dan dapat diverifikasi.
- Jangan membuat dokumentasi baru jika dokumentasi yang ada masih dapat diperbarui.

### 3. Agent Delegation
- Gunakan sub-agent hanya jika pekerjaan dapat dipisahkan secara jelas dan tidak sederhana.
- Tetapkan tugas, batasan file, dan output yang diharapkan untuk setiap sub-agent.
- Hindari dua agent mengubah file yang sama secara bersamaan.
- Agent utama bertanggung jawab mengintegrasikan hasil, menjaga konsistensi, dan memverifikasi output sub-agent sebelum dianggap benar.

### 4. Codebase Awareness
- Ikuti pola arsitektur, struktur folder, naming convention, dan komponen yang sudah ada.
- Utamakan penggunaan ulang komponen, fungsi, dan utilitas yang tersedia; hindari duplikasi kode.
- Jangan menambah dependensi baru atau mengganti teknologi/arsitektur/library utama tanpa kebutuhan jelas dan persetujuan.
- Pertahankan kompatibilitas penuh dengan lingkungan Production.

### 5. Change Management
- Buat perubahan sekecil mungkin yang diperlukan untuk menyelesaikan task; jangan menyentuh bagian tidak terkait.
- Jangan menghapus fitur atau mengubah perilaku bisnis tanpa persetujuan.
- Identifikasi potensi dampak ke modul lain sebelum mengedit.
- Pisahkan refactoring dari perubahan fitur kecuali keduanya memang harus dilakukan bersamaan.

### 6. Testing & Verification
- Jalankan pemeriksaan yang relevan setelah perubahan (prioritaskan lint, typecheck, build, dan test yang tersedia).
- Jangan mengklaim berhasil jika belum benar-benar diverifikasi.
- Jika pemeriksaan gagal, bedakan apakah penyebabnya dari perubahan saat ini atau kondisi sebelumnya.
- Laporkan secara jujur pemeriksaan yang tidak dapat dijalankan beserta alasannya.

### 7. Security & Production Protection
- Production adalah lingkungan kritis: `D:\PGA\applications\PGA`, service NSSM `PGA-Next`, branch `main`, port `3000`, dan PostgreSQL Production.
- Semua pengembangan dan pengujian harus mengutamakan workspace `PGA-Development`.
- **DILARANG** membaca ke log/terminal, menampilkan, menimpa, menghapus, atau meng-commit `.env.local`, `.env.local.backup`, `logs\`, backup database, password, token, connection string, atau auth secret.
- **DILARANG** mengubah konfigurasi database, kredensial, atau environment tanpa izin.
- **DILARANG** menjalankan migrasi, menghapus data, atau operasi database destruktif tanpa persetujuan.
- **DILARANG** menjalankan deployment, stop/restart service, atau mengubah konfigurasi NSSM tanpa persetujuan eksplisit user.

### 8. Task Completion Report
Setelah menyelesaikan task, laporkan secara ringkas:
- Tujuan yang diselesaikan.
- File yang dibuat atau diubah.
- Perubahan penting.
- Pemeriksaan/test yang dijalankan beserta hasilnya.
- Risiko atau pekerjaan yang belum selesai.
- Apakah diperlukan tindakan manual dari user.

### 9. Rule Priority
Jika terjadi konflik aturan, gunakan urutan prioritas berikut (tertinggi ke terendah):
1. Keamanan dan perlindungan Production.
2. Instruksi eksplisit dari user.
3. Aturan Workspace PGA (`GEMINI.md`).
4. Instruksi Workspace Skill (`.agents/skills/`).
5. Preferensi atau kebiasaan agent.
