# Panduan Integrasi & Operasional Mandiri (Serah Terima Klien)

Dokumen ini disiapkan agar tim IT klien / pengelola outlet dapat menghubungkan perangkat **Turnstile Gate**, mengatur **Pembayaran Non-Tunai**, dan mengelola **Backup Database (Lokal / NAS / Google Drive)** langsung dari dashboard Admin **tanpa perlu mengubah kode sumber**.

---

## 1. Integrasi Hardware Turnstile Gate (`/app/gates`)

Semua gate fisik dan Simulator memanggil endpoint API yang sama (`POST /api/v1/gate/verify-access`).

### Langkah Pemasangan di Outlet:
1. Login sebagai **Admin**, lalu buka menu **Perangkat Gate** (`/app/gates`).
2. Klik **+ Tambah Gate** (atau pilih gate yang sudah ada seperti `GATE-IN-01` / `GATE-OUT-01`).
3. Klik tombol **Reset Key** -> salin kunci rahasia (`x-gate-key`, format `ptg_...`).
   > Simpan kunci tersebut di perangkat/aplikasi *bridge* gate karena hanya ditampilkan satu kali saat dibuat.
4. Hubungkan perangkat scanner & kontroler relay gate:
   - **Header wajib:** `x-gate-key: <API_KEY>`
   - **Endpoint Scan Tiket/RFID:** `POST <URL_BACKEND>/api/v1/gate/verify-access`
   - **Body JSON:**
     ```json
     {
       "gate_id": "GATE-IN-01",
       "direction": "IN",
       "credential_type": "QR",
       "credential_value": "TCK-XXXX-XXXXXXXX"
     }
     ```
   - **Respons Kontrol Relay:**
     - Bila `action === "OPEN_GATE"`, buka relay pintu selama `relay_duration_ms` (default `10000` ms / 10 detik).
     - Bila `action === "KEEP_LOCKED"`, tetap kunci gate & bunyikan buzzer peringatan.
5. **Heartbeat Online/Offline:** Panggil `POST <URL_BACKEND>/api/v1/gate/heartbeat` setiap 60 detik agar status perangkat di dashboard tampil **Online** secara real-time.
6. Untuk mesin gate yang memakai relay USB/LAN di PC kasir, vendor tinggal memakai template siap jalan di `scripts/gate-bridge-example.mjs`.

---

## 2. Pengaturan Pembayaran QRIS & EDC (`/app/system/settings` & `/app/pos`)

- **QRIS Outlet:** Di menu **Pengaturan Operasional**, ubah **Mode Tampilan Pembayaran QRIS Kasir** ke **QRIS Statis Outlet / Konfirmasi Kasir (Produksi)** agar label uji coba (*sandbox*) tidak tampil di kasir.
- **Mesin EDC / Kartu Debit:** Saat kasir memproses transaksi `Kartu Debit`, kolom **No. Approval / Trace EDC** dan **4 Digit Kartu** bersifat opsional sesuai nomor pada struk EDC fisik.
- **No. Referensi QRIS:** Opsional untuk memasukkan nomor referensi mutasi QRIS merchant jika diperlukan untuk rekonsiliasi.

---

## 3. Backup Database Fleksibel: Lokal, NAS, atau Google Drive (`/app/reports/backups`)

1. Buka menu **Backup Database** (`/app/reports/backups`) sebagai **Admin**.
2. Pada kolom **Folder Tujuan Backup**, masukkan lokasi folder yang diinginkan:
   - **Google Drive:** Pasang *Google Drive for Desktop* di PC/Server, lalu arahkan path ke folder sinkronisasi Drive (misal: `G:\My Drive\Playtopia-Backups`).
   - **NAS Lokal:** Arahkan ke *mapped drive* atau folder jaringan NAS SMB (misal: `Z:\Playtopia-Backups` atau `\\192.168.1.10\Backup\Playtopia`).
   - **Lokal Server:** Biarkan default atau isi folder lokal lain.
3. Klik **Uji Folder** untuk memastikan sistem punya izin baca & tulis (*writable*) ke lokasi tersebut.
4. Aktifkan sakelar **Jalankan backup otomatis tiap hari** dan tentukan jam (misal `23:00` setelah tutup outlet) + jumlah retensi file terbaru.
5. Centang **Kirim salinan file backup ke Email Admin** jika ingin salinan `.sql.gz` dikirim otomatis via SMTP Gmail (selama ukuran <= 15 MB).
6. Klik **Simpan Konfigurasi**, lalu klik **Backup Sekarang** untuk pengujian pertama. File dapat langsung diunduh lewat tombol **Unduh** pada tabel riwayat.

---

## 4. Checklist Sebelum Outlet Resmi Buka (*Go-Live*)

1. **Matikan Mode Simulasi Waktu:**
   - Buka **Pengaturan Operasional** (`/app/system/settings`).
   - Matikan sakelar **Simulasi Percepat Waktu Overtime (Testing UAT)** lalu klik **Simpan Perubahan**. Tombol & API percepat waktu akan otomatis terkunci (`403`) di produksi.
2. **Batasi Akses Menu Kasir:**
   - Buka **Role & Akses** (`/app/system/roles`).
   - Pastikan role **Kasir** tidak memiliki centang untuk menu **Simulator Gate** (sisakan untuk Admin / Supervisor sebagai pembuka gate darurat bila QR pengunjung rusak).
3. **Pastikan Mode QRIS = Produksi:**
   - Pada `/app/system/settings`, pastikan **Mode Tampilan Pembayaran QRIS** diset ke *Produksi*.
4. **Ganti Password Akun Default & Email Laporan:**
   - Buka **Pengguna** (`/app/system/users`) untuk mengganti password default akun Admin, Owner, dan Kasir.
   - Buka **Laporan Otomatis Email** (`/app/reports/schedules`) untuk memastikan email tujuan Owner dan 16-digit *Google App Password* sudah aktif.
