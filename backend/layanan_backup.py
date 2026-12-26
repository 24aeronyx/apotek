"""Layanan backup & restore database MySQL (membungkus mysqldump/mysql)."""

import os
import shutil
import subprocess
import threading
from datetime import datetime
from pathlib import Path

from sqlalchemy.engine import make_url

from backend.database import DATABASE_URL

AKAR_PROYEK = Path(__file__).resolve().parent.parent
FOLDER_BACKUP = Path(os.getenv("BACKUP_DIR", str(AKAR_PROYEK / "backup")))
JUMLAH_SIMPAN = int(os.getenv("BACKUP_SIMPAN", "14"))
KUNCI_BACKUP = threading.Lock()
CATATAN_TERAKHIR: dict = {"waktu": None, "berkas": None, "pesan": None}


def _url_db():
    return make_url(DATABASE_URL)


def _cari_biner(nama: str) -> str:
    """Cari executable mysql/mysqldump di env, PATH, lalu lokasi XAMPP umum."""
    kandidat = [
        os.getenv(f"{nama.upper()}_PATH"),
        shutil.which(nama),
        rf"C:\xampp\mysql\bin\{nama}.exe",
        rf"C:\laragon\bin\mysql\mysql\bin\{nama}.exe",
        f"/usr/bin/{nama}",
        f"/usr/local/bin/{nama}",
    ]
    for jalur in kandidat:
        if jalur and Path(jalur).exists():
            return str(jalur)
    raise FileNotFoundError(
        f"'{nama}' tidak ditemukan. Set environment variable {nama.upper()}_PATH ke lokasi executable."
    )


def _argumen_koneksi(url) -> list[str]:
    argumen = [
        f"--host={url.host or 'localhost'}",
        f"--port={url.port or 3306}",
        f"--user={url.username or 'root'}",
    ]
    if url.password:
        argumen.append(f"--password={url.password}")
    return argumen


def _tulis_log(pesan: str) -> None:
    try:
        FOLDER_BACKUP.mkdir(parents=True, exist_ok=True)
        with open(FOLDER_BACKUP / "riwayat_backup.log", "a", encoding="utf-8") as log:
            log.write(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] {pesan}\n")
    except OSError:
        pass


def _rotasi_backup() -> int:
    berkas = sorted(
        FOLDER_BACKUP.glob("*.sql"), key=lambda p: p.stat().st_mtime, reverse=True
    )
    terhapus = 0
    for lama in berkas[JUMLAH_SIMPAN:]:
        try:
            lama.unlink()
            terhapus += 1
        except OSError:
            pass
    return terhapus


def jalankan_backup(alasan: str = "manual") -> dict:
    """Buat file .sql di folder backup. Mengembalikan info berkas hasil backup."""
    with KUNCI_BACKUP:
        url = _url_db()
        nama_db = url.database or "apotek_db"
        FOLDER_BACKUP.mkdir(parents=True, exist_ok=True)

        biner = _cari_biner("mysqldump")
        stempel = datetime.now().strftime("%Y%m%d-%H%M%S")
        berkas = FOLDER_BACKUP / f"{nama_db}_{stempel}.sql"
        perintah = [
            biner,
            *_argumen_koneksi(url),
            "--single-transaction",
            "--skip-lock-tables",
            "--routines",
            "--events",
            f"--result-file={berkas}",
            nama_db,
        ]

        try:
            proses = subprocess.run(
                perintah, capture_output=True, text=True, timeout=600
            )
        except (OSError, subprocess.SubprocessError) as e:
            CATATAN_TERAKHIR.update(
                {"waktu": datetime.now(), "berkas": None, "pesan": f"Gagal: {e}"}
            )
            _tulis_log(f"Backup {alasan} GAGAL: {e}")
            raise RuntimeError(f"Backup gagal dijalankan: {e}")

        galat = (proses.stderr or "").strip()
        if proses.returncode != 0 or not berkas.exists():
            CATATAN_TERAKHIR.update(
                {"waktu": datetime.now(), "berkas": None, "pesan": f"Gagal: {galat}"}
            )
            _tulis_log(f"Backup {alasan} GAGAL: {galat}")
            raise RuntimeError(f"mysqldump gagal (kode {proses.returncode}): {galat}")

        terhapus = _rotasi_backup()
        info = {
            "berkas": berkas.name,
            "jalur": str(berkas),
            "ukuran": berkas.stat().st_size,
            "waktu": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "alasan": alasan,
            "rotasi_terhapus": terhapus,
            "peringatan": galat if galat else None,
        }
        CATATAN_TERAKHIR.update(
            {"waktu": datetime.now(), "berkas": berkas.name, "pesan": "Sukses"}
        )
        _tulis_log(
            f"Backup {alasan} sukses: {berkas.name} ({info['ukuran']} byte), rotasi hapus {terhapus}"
        )
        return info


def daftar_backup() -> list[dict]:
    if not FOLDER_BACKUP.exists():
        return []
    berkas = sorted(
        FOLDER_BACKUP.glob("*.sql"), key=lambda p: p.stat().st_mtime, reverse=True
    )
    return [
        {
            "nama": p.name,
            "ukuran": p.stat().st_size,
            "waktu": datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
        }
        for p in berkas
    ]


def pulihkan_backup(nama_berkas: str, nama_db_target: str | None = None) -> dict:
    """Restore file .sql ke database (default database aplikasi)."""
    nama_aman = os.path.basename(nama_berkas or "")
    if not nama_aman.lower().endswith(".sql"):
        raise ValueError("Nama file backup harus berakhiran .sql")
    berkas = FOLDER_BACKUP / nama_aman
    if not berkas.exists():
        raise FileNotFoundError(f"File backup '{nama_aman}' tidak ditemukan")

    with KUNCI_BACKUP:
        url = _url_db()
        nama_db = nama_db_target or url.database or "apotek_db"
        biner = _cari_biner("mysql")
        perintah = [
            biner,
            *_argumen_koneksi(url),
            "--default-character-set=utf8mb4",
            nama_db,
        ]
        with open(berkas, "rb") as sumber:
            proses = subprocess.run(
                perintah, stdin=sumber, capture_output=True, timeout=900
            )
        galat = (proses.stderr or b"").decode("utf-8", errors="replace").strip()
        if proses.returncode != 0:
            _tulis_log(f"Restore {nama_aman} GAGAL: {galat}")
            raise RuntimeError(f"Restore gagal (kode {proses.returncode}): {galat}")

        _tulis_log(f"Restore {nama_aman} ke database '{nama_db}' sukses")
        return {"berkas": nama_aman, "database": nama_db, "pesan": "Restore sukses"}


def backup_otomatis_aktif() -> bool:
    return os.getenv("BACKUP_OTOMATIS", "1").strip().lower() not in (
        "0",
        "off",
        "false",
        "no",
    )


def jam_backup_harian() -> int:
    try:
        return max(0, min(23, int(os.getenv("BACKUP_JAM", "23"))))
    except ValueError:
        return 23


def backup_hari_ini_sudah_ada() -> bool:
    berkas = sorted(
        FOLDER_BACKUP.glob("*.sql"), key=lambda p: p.stat().st_mtime, reverse=True
    )
    if not berkas:
        return False
    return (
        datetime.fromtimestamp(berkas[0].stat().st_mtime).date() == datetime.now().date()
    )


def info_backup() -> dict:
    daftar = daftar_backup()
    terakhir = daftar[0] if daftar else None
    return {
        "folder": str(FOLDER_BACKUP),
        "jumlah_file": len(daftar),
        "simpan_maks": JUMLAH_SIMPAN,
        "otomatis_aktif": backup_otomatis_aktif(),
        "jam_otomatis": f"{jam_backup_harian():02d}:00",
        "terakhir": terakhir,
        "catatan_terakhir": {
            "waktu": CATATAN_TERAKHIR["waktu"].strftime("%Y-%m-%d %H:%M:%S")
            if CATATAN_TERAKHIR["waktu"]
            else None,
            "berkas": CATATAN_TERAKHIR["berkas"],
            "pesan": CATATAN_TERAKHIR["pesan"],
        },
        "daftar": daftar[:10],
    }


def mulai_penjadwal_backup() -> threading.Event:
    """Thread daemon yang mengecek setiap menit dan backup 1x per hari setelah jam BACKUP_JAM."""
    event_berhenti = threading.Event()
    if not backup_otomatis_aktif():
        return event_berhenti

    def _putaran() -> None:
        while not event_berhenti.wait(60):
            if datetime.now().hour < jam_backup_harian():
                continue
            if backup_hari_ini_sudah_ada():
                continue
            try:
                jalankan_backup("otomatis")
            except Exception as e:  # jangan pernah matikan thread penjadwal
                _tulis_log(f"Backup otomatis gagal: {e}")

    threading.Thread(target=_putaran, name="penjadwal-backup", daemon=True).start()
    return event_berhenti
