@echo off
setlocal
rem Backup database apotek - siap dipakai Windows Task Scheduler.
rem Contoh pendaftaran tugas harian jam 23:00:
rem   schtasks /Create /SC DAILY /ST 23:00 /TN "Backup Apotek" /TR "C:\Ariel\Web\apotek\scripts\backup_db.bat"

cd /d "%~dp0.."

if "%MYSQLDUMP_PATH%"=="" set "MYSQLDUMP_PATH=C:\xampp\mysql\bin\mysqldump.exe"
if "%MYSQL_PATH%"=="" set "MYSQL_PATH=C:\xampp\mysql\bin\mysql.exe"

python scripts\backup_db.py
if errorlevel 1 (
  echo Backup gagal, cek backup\riwayat_backup.log
  exit /b 1
)
exit /b 0
