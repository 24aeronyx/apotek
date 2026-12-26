import os
import re

from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from sqlalchemy import inspect, text

from backend.audit import catat_log
from backend.database import SessionLocal, engine
from backend.layanan_backup import mulai_penjadwal_backup
from backend.models import Base, Role, User
from backend.permissions import DESKRIPSI_ROLE_BAWAAN, ROLE_BAWAAN
from backend.routers import (
    backup,
    excel_obat,
    laporan,
    obat,
    pembelian,
    retur,
    stok,
    supplier,
    transaksi,
    user,
)
from backend.routers.user import require_permission

Base.metadata.create_all(bind=engine)


def pastikan_skema_role() -> None:
    # Migrasi ringan idempotent: kolom users.role_id + seed role bawaan.
    inspector = inspect(engine)
    kolom_users = {kolom["name"] for kolom in inspector.get_columns("users")}
    if "role_id" not in kolom_users:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN role_id INT NULL"))

    db = SessionLocal()
    try:
        for nama_role, permissions in ROLE_BAWAAN.items():
            if not db.query(Role).filter(Role.nama_role == nama_role).first():
                db.add(
                    Role(
                        nama_role=nama_role,
                        deskripsi=DESKRIPSI_ROLE_BAWAAN.get(nama_role),
                        permissions=permissions,
                    )
                )
        db.commit()

        admin = db.query(Role).filter(Role.nama_role == "Admin").first()
        if admin:
            akun_lama = (
                db.query(User)
                .filter(User.role_id.is_(None))
                .order_by(User.id.asc())
                .first()
            )
            if akun_lama:
                akun_lama.role_id = admin.id
                db.commit()
    finally:
        db.close()


def pastikan_skema_identitas() -> None:
    """Migrasi ringan idempotent: kolom nama/nik pengguna + pelebaran kolom pelaku transaksi."""
    inspector = inspect(engine)
    kolom_users = {kolom["name"] for kolom in inspector.get_columns("users")}

    with engine.begin() as conn:
        if "nama" not in kolom_users:
            conn.execute(text("ALTER TABLE users ADD COLUMN nama VARCHAR(100) NULL"))
        if "nik" not in kolom_users:
            conn.execute(text("ALTER TABLE users ADD COLUMN nik VARCHAR(30) NULL"))

        # Kolom pelaku transaksi dilebarkan agar muat format "Nama (NIK)".
        conn.execute(text("ALTER TABLE sales MODIFY kasir VARCHAR(120) NULL"))
        conn.execute(text("ALTER TABLE purchases MODIFY user_pembuat VARCHAR(120) NULL"))

    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE UNIQUE INDEX uq_users_nik ON users (nik)"))
    except Exception:
        # Index sudah ada (atau NIK ganda pada data lama) -> lewati
        pass

    db = SessionLocal()
    try:
        # Backfill nama akun lama dengan username-nya agar header & log tidak kosong.
        for akun in db.query(User).filter((User.nama.is_(None)) | (User.nama == "")).all():
            akun.nama = akun.username
        db.commit()
    finally:
        db.close()


pastikan_skema_identitas()
pastikan_skema_role()
EKSTENSI_GAMBAR_DIIZINKAN = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
UKURAN_MAKS_GAMBAR = 5 * 1024 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI):
    event_berhenti = mulai_penjadwal_backup()
    try:
        yield
    finally:
        event_berhenti.set()


app = FastAPI(lifespan=lifespan)

# 1. Pastikan folder gambar backend tersedia
os.makedirs("backend/static/images", exist_ok=True)

# --- MIDDLEWARE ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- STATIC & PAGE MOUNTS (SPESIFIK DULU, BARU UMUM) ---
# Khusus untuk gambar yang di-upload ke backend
app.mount(
    "/backend-static",
    StaticFiles(directory="backend/static"),
    name="backend_static",
)

# Fix path gambar lama jika diperlukan
app.mount(
    "/static/images",
    StaticFiles(directory="backend/static/images"),
    name="old_images_fix",
)

# Script JS frontend
app.mount(
    "/static/js",
    StaticFiles(directory="frontend/js"),
    name="js_static",
)

# Halaman HTML frontend untuk fetch dinamis
app.mount(
    "/pages",
    StaticFiles(directory="frontend/pages"),
    name="pages_static",
)

# Aset frontend utama (mis. /static/app.css -> frontend/app.css, /static/style.css -> frontend/style.css)
app.mount(
    "/static",
    StaticFiles(directory="frontend"),
    name="frontend_static",
)

# --- ROUTE HALAMAN ---
@app.get("/")
def baca_index():
    return FileResponse("frontend/index.html")


@app.get("/index.html")
def halaman_index():
    return FileResponse("frontend/index.html")


@app.get("/pages/kasir.html")
def halaman_kasir():
    return FileResponse("frontend/pages/kasir.html")


@app.get("/pages/dashboard.html")
def halaman_dashboard():
    return FileResponse("frontend/pages/dashboard.html")


@app.get("/pages/master_obat.html")
def halaman_master():
    return FileResponse("frontend/pages/master_obat.html")


@app.get("/pages/pembelian.html")
def halaman_pembelian():
    return FileResponse("frontend/pages/pembelian.html")


@app.get("/pages/supplier.html")
def halaman_supplier():
    return FileResponse("frontend/pages/supplier.html")


@app.get("/pages/login.html")
def halaman_login():
    return FileResponse("frontend/pages/login.html")


@app.get("/pages/stok_opname.html")
def halaman_stok_opname():
    return FileResponse("frontend/pages/stok_opname.html")


@app.get("/pages/retur.html")
def halaman_retur():
    return FileResponse("frontend/pages/retur.html")


@app.get("/pages/manajemen_user.html")
def halaman_manajemen_user():
    return FileResponse("frontend/pages/manajemen_user.html")


# --- ROUTER BACKEND ---
app.include_router(obat.router)
app.include_router(laporan.router)
app.include_router(transaksi.router)
app.include_router(user.router)
app.include_router(pembelian.router)
app.include_router(stok.router)
app.include_router(supplier.router)
app.include_router(retur.router)
app.include_router(excel_obat.router)
app.include_router(backup.router)


@app.post("/upload-gambar")
def upload_gambar(
    file: UploadFile = File(...),
    current_user=Depends(require_permission("master_obat")),
):
    try:
        nama_asli = os.path.basename(file.filename or "")
        ekstensi = os.path.splitext(nama_asli)[1].lower()

        if ekstensi not in EKSTENSI_GAMBAR_DIIZINKAN:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Format gambar tidak didukung. Gunakan salah satu: "
                    + ", ".join(sorted(EKSTENSI_GAMBAR_DIIZINKAN))
                ),
            )

        isi = file.file.read()
        if len(isi) > UKURAN_MAKS_GAMBAR:
            raise HTTPException(
                status_code=413,
                detail="Ukuran gambar maksimal 5 MB.",
            )

        # Nama file selalu dibuat unik (slug + uuid) agar tidak menimpa file lain.
        slug = re.sub(r"[^a-z0-9]+", "-", os.path.splitext(nama_asli)[0].lower())
        slug = slug.strip("-")[:60] or "gambar"
        nama_aman = f"{slug}-{uuid4().hex[:12]}{ekstensi}"
        file_path = os.path.join("backend", "static", "images", nama_aman)

        with open(file_path, "wb") as buffer:
            buffer.write(isi)

        db = SessionLocal()
        try:
            catat_log(
                db,
                current_user,
                "UPLOAD",
                "master_obat",
                "gambar_obat",
                None,
                f"Upload gambar '{nama_asli}' -> {nama_aman} ({len(isi)} byte)",
            )
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()

        return {
            "url_gambar": f"http://127.0.0.1:8000/backend-static/images/{nama_aman}"
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))