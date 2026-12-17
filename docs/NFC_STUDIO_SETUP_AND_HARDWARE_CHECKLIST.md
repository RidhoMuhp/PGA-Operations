# PGA NFC Studio — Setup, Testing & Hardware Compatibility Checklist

Modul **PGA NFC Studio** adalah antarmuka manajemen kartu NFC berbasis web terintegrasi di dalam aplikasi **PGA Operations** (`Next.js 16`, `React 19`, `PostgreSQL`).

---

## 1. Prasyarat & Setup Database (Development)

Modul ini menggunakan 3 tabel tambahan yang terisolasi dan merujuk langsung ke master pegawai existing (`public.operations_employees` — tanpa membuat tabel pegawai kedua):
- `public.nfc_reader_devices` — inventaris perangkat reader USB yang pernah terdeteksi.
- `public.nfc_cards` — registry kartu NFC, metadata visual Card Designer, dan asosiasi pegawai.
- `public.nfc_card_events` — log aktivitas *append-only* (scan, registrasi, perubahan asosiasi/status, koneksi reader, simulasi baca/tulis).

Jalankan migrasi SQL secara manual sebagai admin database (`postgres`) pada lingkungan **Development**:

```powershell
psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261216_nfc_studio.sql
```

> **Catatan Keamanan**: Migrasi bersifat aditif dan idempoten; tidak mengubah atau menghapus data operasional existing. Role aplikasi `pga_app` hanya diberikan izin `SELECT, INSERT` pada `nfc_card_events` (*append-only*).

---

## 2. Hak Akses (RBAC)

Route `/nfc-studio` dan seluruh endpoint `/api/nfc/**` menggunakan autentikasi sesi PGA existing (`pga_operations_session`) dan dibatasi hanya untuk administrator berwenang:
- **Diizinkan**: `developer`, `manager`, `hrd`, `it`
- **Diblokir (401/403)**: `admin_staff`, `production_spv`, dan publik (belum login)

---

## 3. Pengujian Mode Simulasi (Phase 2–4, Tanpa Hardware Fisik)

1. Login sebagai `developer`, `manager`, `hrd`, atau `it`.
2. Buka menu **Sistem → NFC Studio** (`/nfc-studio`).
3. Buka tab **Reader Manager**:
   - Pastikan **Simulator Adapter** terpilih.
   - Klik **Hubungkan Simulator Reader** → status berubah menjadi `Terhubung (Simulasi)` dengan banner peringatan **SIMULATION MODE AKTIF**.
4. Buka tab **Card Scanner**:
   - Pilih salah satu preset simulasi (mis. `UID 4-Byte`, `UID 7-Byte`, atau `Kartu Tidak Didukung`) atau masukkan UID hex kustom, lalu klik **Jalankan Simulasi Tap Kartu**.
   - Klik **Daftarkan & Desain Kartu Ini** untuk mengirim UID ke tab **Card Designer**.
5. Buka tab **Card Designer**:
   - Pilih pegawai dari master `operations_employees`, isi nama tampilan kartu, kategori, dan status, lalu klik **Simpan ke Card Registry**.
   - Verifikasi kartu muncul di tab **Card Registry** dengan status memori fisik **`Registry Saja`** (tidak mengklaim telah ditulis ke chip fisik).
   - Coba daftarkan ulang UID yang sama → server harus menolak dengan status `409 Conflict`.
6. Buka tab **Memory Inspector**:
   - Klik **Baca Sektor 1 (Simulasi)** → menampilkan 4 blok virtual dengan kunci Sektor Trailer (`Blok 3`) tersamarkan.
   - Uji tulis ke `Blok 0 Sektor 0` atau `Blok 3` → sistem harus memblokir secara aman.
   - Uji tulis 32 karakter hex valid ke `Blok 1 Sektor 1` → buffer virtual diperbarui tanpa menyentuh kartu fisik.
7. Buka tab **Activity History**:
   - Pastikan seluruh event tercatat dengan identitas operator dari sesi server dan label mode `simulation`.

---

## 4. Phase 5 — Hardware Compatibility Checklist (Saat Perangkat BioFinger Tiba)

**Target Hardware**: Samsung Galaxy Tab A9 + Google Chrome + BioFinger Mobile Reader NFC Classic (USB-C / OTG) + Kartu 13.56 MHz ISO/IEC 14443A (iklan 1 KB).

Lakukan verifikasi berurutan berikut **sebelum** mengimplementasikan perintah baca/tulis memori fisik:

### A. Lingkungan Browser & HTTPS
- [ ] Aplikasi PGA diakses melalui **HTTPS** (`window.isSecureContext === true`) pada Samsung Galaxy Tab A9 — bukan `http://<IP-LAN>:3000`.
- [ ] Pada tab **Reader Manager → Deteksi Kapabilitas Browser**, pastikan status `Secure Context (HTTPS)` = **Aktif** dan `WebUSB API` = **Tersedia**.
- [ ] Pastikan kabel/adaptor USB-C OTG menyalakan LED/indikator daya pada BioFinger reader.

### B. Inspeksi Descriptor USB Aktual (Tanpa Menebak Protokol)
- [ ] Pilih **WebUSB (USB-C / OTG)** di tab **Reader Manager**, lalu klik **Hubungkan WEBUSB Reader**.
- [ ] Catat nilai aktual yang terbaca dari perangkat (jangan fabrikasi):
  - `Vendor ID (VID)`: `0x____`
  - `Product ID (PID)`: `0x____`
  - `Product Name`: `____________________`
  - `Manufacturer`: `____________________`
  - `USB Interface Class`:
    - [ ] `0x03` — **USB HID** (Keyboard Wedge / Vendor HID)
    - [ ] `0x0B` — **CCID / Smart Card**
    - [ ] `0xFF` — **Vendor-Specific**
- [ ] Jika perangkat tidak muncul di dialog WebUSB Android, uji **Mode Tangkap UID — USB HID Keyboard Wedge** pada tab **Card Scanner**: fokuskan input teks lalu tap kartu. Jika UID otomatis terketik + Enter, perangkat bekerja sebagai **HID Keyboard Wedge**.

### C. Verifikasi Jenis Chip Kartu Fisik (Jangan Asumsikan MIFARE Classic)
- [ ] Identifikasi chip aktual (ATQA, SAK, ATS, dan kapasitas memori asli) menggunakan dokumentasi/utilitas verifikasi:
  - [ ] NXP MIFARE Classic 1K (EV1)
  - [ ] Fudan FM11RF08 / kompatibel 1K
  - [ ] NTAG21x / MIFARE Ultralight (ISO 14443A, bukan sektor MIFARE Classic)
  - [ ] UID-only / tidak mendukung tulis memori
- [ ] Pastikan ukuran memori fisik terverifikasi sebelum mengubah flag `memory_verified`.

### D. Keputusan Arsitektur Berdasarkan Hasil Uji Phase 5
1. **Jika BioFinger adalah Keyboard Wedge (`0x03`)**:
   - Gunakan langsung mode **Keyboard Wedge UID Capture** di Samsung Galaxy Tab A9 + Chrome Android untuk registrasi & absensi tanpa driver/aplikasi tambahan.
   - Catatan keamanan: Jangan jadikan UID saja sebagai autentikasi kriptografis tunggal; gunakan validasi server-side + status aktif registry + absensi/foto/log.
2. **Jika BioFinger adalah Vendor-Specific (`0xFF`) dan terbuka di WebUSB Android**:
   - Implementasikan protokol perintah resmi terdokumentasi di `src/lib/nfc/webusb-adapter.ts` untuk baca UID dan baca/tulis blok terverifikasi.
3. **Jika BioFinger adalah CCID (`0x0B`) dan diblokir Chrome Android WebUSB**:
   - Opsi utama: gunakan PC Windows + Chrome Desktop (atau bridge PC/SC lokal) sebagai stasiun penulisan/provisioning kartu, sementara Samsung Galaxy Tab A9 menggunakan PGA NFC Studio web untuk manajemen & scanning.
   - Opsi cadangan terakhir: pertimbangkan companion USB-OTG bridge minimal hanya jika penulisan memori wajib dilakukan langsung dari tablet.
