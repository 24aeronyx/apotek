# Backup & Restore Database Apotek

Panduan singkat backup/restore database MySQL `apotek_db` (XAMPP, `mysqldump`/`mysql`).

## 1. Lokasi & konfigurasi

- Folder backup default: `backup/` di root proyek (sudah masuk `.gitignore`).
- File backup: `apotek_db_YYYYMMDD-HHMMSS.sql`.
- Log backup: `backup/riwayat_backup.log`.
- Jumlah file disimpan: 14 file terbaru (yang lebih lama dihapus otomatis).

Variabel lingkungan opsional:

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `MYSQLDUMP_PATH` | `C:\xampp\mysql\bin\mysqldump.exe` (auto-detect) | Lokasi `mysqldump.exe` |
| `MYSQL_PATH` | `C:\xampp\mysql\bin\mysql.exe` (auto-detect) | Lokasi `mysql.exe` |
| `BACKUP_DIR` | `backup/` | Folder penyimpanan file `.sql` |
| `BACKUP_SIMPAN` | `14` | Jumlah file backup yang disimpan (rotasi) |
| `BACKUP_OTOMATIS` | `1` | `0`/`off` untuk mematikan penjadwal in-process |
| `BACKUP_JAM` | `23` | Jam (0-23) backup otomatis harian dijalankan |

Kredensial diambil dari `DATABASE_URL` (`backend/database.py`), default
`mysql+pymysql://root:@localhost/apotek_db?charset=utf8mb4`.

## 2. Backup otomatis (in-process)

Saat backend berjalan, thread daemon memeriksa setiap menit:

- Jika jam server sudah melewati `BACKUP_JAM` **dan** belum ada file backup hari ini
  → backup dijalankan otomatis dengan alasan `otomatis`.
- Jika server dijalankan dengan `--reload` atau restart berkali-kali, pengecekan
  "sudah ada backup hari ini" + lock internal mencegah file ganda.
- Matikan dengan `set BACKUP_OTOMATIS=0` sebelum menjalankan uvicorn.

## 3. Backup manual

- UI: menu **Manajemen User → Backup Database → Backup Sekarang**.
- API: `POST /backup-db` (Bearer token dengan izin `manajemen_user`).
- CLI: `python scripts/backup_db.py`.
- Daftar file: `GET /backup-info` atau `GET /backup-db/daftar`.
- Unduh file: `GET /backup-db/unduh/{nama_file}`.

## 4. Backup via Windows Task Scheduler

`scripts/backup_db.bat` sudah siap dipakai penjadwal Windows:

```powershell
schtasks /Create /SC DAILY /ST 23:00 /TN "Backup Apotek" /TR "C:\Ariel\Web\apotek\scripts\backup_db.bat"
schtasks /Query /TN "Backup Apotek"
schtasks /Run /TN "Backup Apotek"
schtasks /Delete /TN "Backup Apotek" /F
```

Catatan: jika Task Scheduler dipakai, sebaiknya matikan penjadwal in-process
(`set BACKUP_OTOMATIS=0`) agar tidak ada dua backup pada hari yang sama.

## 5. Restore

Latihan dulu ke database uji terpisah:

```powershell
# 1. Buat database uji
C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE IF NOT EXISTS apotek_db_uji"

# 2. Restore ke database uji
python scripts\restore_db.py apotek_db_20261226-1630.sql --database apotek_db_uji --konfirmasi

# 3. Periksa hasil
C:\xampp\mysql\bin\mysql.exe -u root apotek_db_uji -e "SHOW TABLES; SELECT COUNT(*) FROM medicines;"
```

Restore ke database produksi (menimpa data saat ini):

```powershell
python scripts\restore_db.py apotek_db_20261226-1630.sql --konfirmasi
```

Setelah restore ke database produksi: hentikan backend, jalankan restore, lalu
start ulang backend agar skema/migrasi ringan dicek ulang.

## 6. Verifikasi cepat file backup

```powershell
Select-String -Path backup\apotek_db_20261226-1630.sql -Pattern "CREATE TABLE" | Measure-Object
```

File `.sql` yang sehat berisi `CREATE TABLE` untuk seluruh tabel (`users`, `roles`,
`medicines`, `inventory_batches`, `sales`, `purchases`, `kartu_stok`, `audit_log`, dst).
