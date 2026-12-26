import os
import shutil

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.database import engine
from backend.models import Base
from backend.routers import (
    laporan,
    obat,
    pembelian,
    retur,
    stok,
    supplier,
    transaksi,
    user,
)

Base.metadata.create_all(bind=engine)
app = FastAPI()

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


# --- ROUTER BACKEND ---
app.include_router(obat.router)
app.include_router(laporan.router)
app.include_router(transaksi.router)
app.include_router(user.router)
app.include_router(pembelian.router)
app.include_router(stok.router)
app.include_router(supplier.router)
app.include_router(retur.router)


@app.post("/upload-gambar")
def upload_gambar(file: UploadFile = File(...)):
    try:
        safe_name = os.path.basename(file.filename or "upload.bin")
        file_path = os.path.join("backend", "static", "images", safe_name)

        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        return {
            "url_gambar": f"http://127.0.0.1:8000/backend-static/images/{safe_name}"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))