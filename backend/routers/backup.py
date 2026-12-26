"""Endpoint backup database (hanya untuk pengguna dengan akses manajemen user)."""

import os

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from backend.audit import catat_log
from backend.database import SessionLocal
from backend.layanan_backup import (
    FOLDER_BACKUP,
    daftar_backup,
    info_backup,
    jalankan_backup,
)
from backend.routers.user import require_permission

router = APIRouter(tags=["Backup Database"])


@router.get("/backup-info")
def get_backup_info(_user=Depends(require_permission("manajemen_user"))):
    return info_backup()


@router.post("/backup-db")
def buat_backup_db(current_user=Depends(require_permission("manajemen_user"))):
    try:
        hasil = jalankan_backup("manual")
    except (RuntimeError, FileNotFoundError) as e:
        raise HTTPException(status_code=500, detail=str(e))

    db = SessionLocal()
    try:
        catat_log(
            db,
            current_user,
            "BACKUP",
            "manajemen_user",
            "backup_db",
            None,
            f"Backup manual dibuat: {hasil['berkas']} ({hasil['ukuran']} byte)",
        )
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    return {"message": "Backup database berhasil dibuat.", "backup": hasil}


@router.get("/backup-db/daftar")
def get_daftar_backup(_user=Depends(require_permission("manajemen_user"))):
    return daftar_backup()


@router.get("/backup-db/unduh/{nama_berkas}")
def unduh_backup(nama_berkas: str, _user=Depends(require_permission("manajemen_user"))):
    nama_aman = os.path.basename(nama_berkas)
    if not nama_aman.lower().endswith(".sql"):
        raise HTTPException(status_code=400, detail="Nama file backup harus berakhiran .sql")
    berkas = FOLDER_BACKUP / nama_aman
    if not berkas.exists():
        raise HTTPException(status_code=404, detail="File backup tidak ditemukan")
    return FileResponse(berkas, media_type="application/sql", filename=nama_aman)
