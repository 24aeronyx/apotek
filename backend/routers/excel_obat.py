"""Import/Export master obat via Excel (openpyxl). Import bersifat insert-only."""

import io
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from backend.audit import catat_log
from backend.database import SessionLocal
from backend.models import Medicine
from backend.routers.user import require_permission

router = APIRouter(tags=["Master Obat - Excel"])

KOLOM_TEMPLATE = ["nama", "kategori", "harga_jual", "stok_minimum"]
UKURAN_MAKS_EXCEL = 5 * 1024 * 1024
TIPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _buat_workbook(judul_sheet: str, baris: list[list], header: list[str]) -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = judul_sheet
    ws.append(header)
    for sel in ws[1]:
        sel.font = Font(bold=True, color="FFFFFF")
        sel.fill = PatternFill("solid", fgColor="2E7D32")
    for baris_data in baris:
        ws.append(baris_data)
    for idx, nama_kolom in enumerate(header, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = max(14, len(nama_kolom) + 12)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    return stream


def _ke_angka(nilai):
    """Konversi sel Excel/teks ('15.000', '12000,50', 'Rp 5.000') menjadi float."""
    if nilai is None or isinstance(nilai, bool):
        return None
    if isinstance(nilai, (int, float)):
        return float(nilai)
    teks = str(nilai).replace("Rp", "").replace("rp", "").strip()
    if not teks:
        return None
    teks = teks.replace(".", "").replace(",", ".")
    try:
        return float(teks)
    except ValueError:
        return None


def _baca_excel(isi: bytes) -> list[dict]:
    try:
        wb = load_workbook(io.BytesIO(isi), data_only=True, read_only=True)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"File Excel tidak dapat dibaca: {e}")

    ws = wb.active
    mentah = [list(baris) for baris in ws.iter_rows(values_only=True)]
    wb.close()

    if not mentah:
        raise HTTPException(status_code=400, detail="File Excel kosong.")

    header = [
        str(sel).strip().lower().replace(" ", "_") if sel is not None else ""
        for sel in mentah[0]
    ]
    for kolom in ("nama", "harga_jual"):
        if kolom not in header:
            raise HTTPException(
                status_code=400,
                detail=f"Kolom wajib '{kolom}' tidak ditemukan. Gunakan template yang disediakan.",
            )

    hasil = []
    for nomor, baris in enumerate(mentah[1:], start=2):
        if baris is None or all(sel is None or str(sel).strip() == "" for sel in baris):
            continue
        data = {"baris": nomor}
        for idx, nama_kolom in enumerate(header):
            data[nama_kolom] = baris[idx] if idx < len(baris) else None
        hasil.append(data)
    return hasil



def _validasi_baris(data: dict) -> tuple[dict | None, str | None]:
    nama = str(data.get("nama") or "").strip()
    if not nama:
        return None, "Nama obat wajib diisi."
    if len(nama) > 100:
        return None, "Nama obat maksimal 100 karakter."

    kategori = str(data.get("kategori") or "Umum").strip() or "Umum"
    if len(kategori) > 50:
        return None, "Kategori maksimal 50 karakter."

    harga = _ke_angka(data.get("harga_jual"))
    if harga is None:
        return None, "Harga jual harus berupa angka."
    if harga < 0:
        return None, "Harga jual tidak boleh negatif."

    stok_mentah = data.get("stok_minimum")
    if stok_mentah is None or str(stok_mentah).strip() == "":
        stok_minimum = 5
    else:
        stok_angka = _ke_angka(stok_mentah)
        if stok_angka is None:
            return None, "Stok minimum harus berupa angka."
        stok_minimum = int(stok_angka)
        if stok_minimum < 0:
            return None, "Stok minimum tidak boleh negatif."

    return {
        "nama": nama,
        "kategori": kategori,
        "harga_jual": int(round(harga)),
        "stok_minimum": stok_minimum,
    }, None


def _analisa_import(isi: bytes) -> dict:
    baris_data = _baca_excel(isi)
    db = SessionLocal()
    try:
        existing = {m.nama.strip().lower() for m in db.query(Medicine).all()}
        jumlah_obat = len(existing)
    finally:
        db.close()

    siap = []
    terlewat = []
    error = []
    nama_file_terpakai = set()

    for data in baris_data:
        valid, pesan = _validasi_baris(data)
        if pesan:
            error.append({"baris": data["baris"], "nama": str(data.get("nama") or "-"), "pesan": pesan})
            continue
        kunci = valid["nama"].lower()
        if kunci in existing:
            terlewat.append({"baris": data["baris"], "nama": valid["nama"], "alasan": "Nama sudah ada di master"})
            continue
        if kunci in nama_file_terpakai:
            terlewat.append({"baris": data["baris"], "nama": valid["nama"], "alasan": "Nama ganda di dalam file"})
            continue
        nama_file_terpakai.add(kunci)
        siap.append(valid)

    return {
        "total_baris": len(baris_data),
        "jumlah_obat_awal": jumlah_obat,
        "siap_diimpor": siap,
        "terlewat": terlewat,
        "error": error,
    }


def _baca_file_upload(file: UploadFile) -> bytes:
    nama_file = (file.filename or "").lower()
    if not nama_file.endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Format file harus .xlsx")
    isi = file.file.read()
    if not isi:
        raise HTTPException(status_code=400, detail="File kosong.")
    if len(isi) > UKURAN_MAKS_EXCEL:
        raise HTTPException(status_code=413, detail="Ukuran file maksimal 5 MB.")
    return isi


@router.get("/obat/template-excel")
def unduh_template_obat(_user=Depends(require_permission("master_obat"))):
    contoh = [
        ["Paracetamol 500mg", "Analgesik", 5000, 10],
        ["Amoxicillin 500mg", "Antibiotik", 12000, 10],
    ]
    stream = _buat_workbook("Master Obat", contoh, KOLOM_TEMPLATE)
    nama_file = f"template_master_obat_{datetime.now():%Y%m%d}.xlsx"
    return StreamingResponse(
        stream,
        media_type=TIPE_XLSX,
        headers={"Content-Disposition": f'attachment; filename="{nama_file}"'},
    )


@router.get("/obat/export-excel")
def export_obat_excel(_user=Depends(require_permission("master_obat"))):
    db = SessionLocal()
    try:
        daftar = db.query(Medicine).order_by(Medicine.nama.asc()).all()
        baris = [
            [m.nama, m.kategori or "Umum", m.harga_jual or 0, m.stok_minimum or 0]
            for m in daftar
        ]
    finally:
        db.close()

    stream = _buat_workbook("Master Obat", baris, KOLOM_TEMPLATE)
    nama_file = f"master_obat_{datetime.now():%Y%m%d-%H%M}.xlsx"
    return StreamingResponse(
        stream,
        media_type=TIPE_XLSX,
        headers={"Content-Disposition": f'attachment; filename="{nama_file}"'},
    )


@router.post("/obat/import-excel/pratinjau")
def pratinjau_import_obat(
    file: UploadFile = File(...),
    _user=Depends(require_permission("master_obat")),
):
    hasil = _analisa_import(_baca_file_upload(file))
    return {
        "mode": "pratinjau",
        "total_baris": hasil["total_baris"],
        "jumlah_obat_awal": hasil["jumlah_obat_awal"],
        "jumlah_siap": len(hasil["siap_diimpor"]),
        "jumlah_terlewat": len(hasil["terlewat"]),
        "jumlah_error": len(hasil["error"]),
        "contoh_siap": hasil["siap_diimpor"][:20],
        "terlewat": hasil["terlewat"][:20],
        "error": hasil["error"][:20],
        "pesan": "Pratinjau selesai. Belum ada data yang ditulis ke database.",
    }


@router.post("/obat/import-excel", status_code=status.HTTP_201_CREATED)
def import_obat_excel(
    file: UploadFile = File(...),
    tambah_baru: bool = False,
    current_user=Depends(require_permission("master_obat")),
):
    hasil = _analisa_import(_baca_file_upload(file))

    if hasil["jumlah_obat_awal"] > 0 and not tambah_baru:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Master obat sudah berisi {hasil['jumlah_obat_awal']} data. "
                "Import hanya untuk data awal; kirim ulang dengan tambah_baru=true bila memang ingin menambah."
            ),
        )
    if hasil["error"]:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Ada baris yang tidak valid, import dibatalkan seluruhnya.",
                "error": hasil["error"][:20],
            },
        )
    if not hasil["siap_diimpor"]:
        raise HTTPException(
            status_code=422,
            detail="Tidak ada baris baru yang bisa diimpor (semua nama sudah ada di master atau file kosong).",
        )

    db = SessionLocal()
    try:
        for baris in hasil["siap_diimpor"]:
            db.add(
                Medicine(
                    nama=baris["nama"],
                    kategori=baris["kategori"],
                    harga_jual=baris["harga_jual"],
                    stok_minimum=baris["stok_minimum"],
                    is_active=True,
                )
            )
        daftar_nama = ", ".join(b["nama"] for b in hasil["siap_diimpor"][:10])
        catat_log(
            db,
            current_user,
            "IMPORT",
            "master_obat",
            "medicines",
            None,
            f"Import Excel: {len(hasil['siap_diimpor'])} obat baru, {len(hasil['terlewat'])} dilewati ({daftar_nama})",
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()

    return {
        "message": f"{len(hasil['siap_diimpor'])} master obat berhasil diimpor (insert-only).",
        "jumlah_diimpor": len(hasil["siap_diimpor"]),
        "jumlah_terlewat": len(hasil["terlewat"]),
        "terlewat": hasil["terlewat"][:20],
    }
