from fastapi import APIRouter, Depends, Query, status, HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload

from backend.audit import catat_log
from backend.database import SessionLocal
from backend.models import InventoryBatch, Medicine
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.routers.user import require_permission
from backend.schemas import MedicineCreate, MedicineUpdate

router = APIRouter(tags=["Obat"])


@router.get("/obat/cari")
def cari_obat(_user=Depends(require_permission("master_obat", "kasir", "retur", "pembelian", "stok_opname", "kartu_stok"))):
    db = SessionLocal()
    try:
        medicines = (
            db.query(Medicine)
            .options(joinedload(Medicine.batches))
            .filter(Medicine.is_active.is_(True))
            .order_by(Medicine.nama.asc())
            .all()
        )
        medicines = list({m.id: m for m in medicines}.values())

        hasil = []
        for m in medicines:
            total_stok = sum(batch.jumlah_stok for batch in m.batches) if m.batches else 0
            hasil.append({
                "id": m.id,
                "nama": m.nama,
                "kategori": m.kategori,
                "harga": m.harga_jual,
                "stok": total_stok,
                "gambar": m.gambar or "",
                "is_active": m.is_active,
            })
        return hasil
    finally:
        db.close()


def _serialisasi_obat(m: Medicine) -> dict:
    total_stok = sum(batch.jumlah_stok for batch in m.batches) if m.batches else 0

    list_batch = []
    if m.batches:
        for b in m.batches:
            list_batch.append({
                "id": b.id,
                "nomor_batch": getattr(b, "nomor_batch", "-"),
                "jumlah_stok": b.jumlah_stok,
                "harga_beli": getattr(b, "harga_beli", 0),
                "tanggal_kedaluwarsa": str(b.tanggal_kedaluwarsa),
            })

    return {
        "id": m.id,
        "nama": m.nama,
        "kategori": m.kategori,
        "harga_jual": m.harga_jual,
        "total_stok": total_stok,
        "stok_minimum": getattr(m, "stok_minimum", 5) or 5,
        "gambar": m.gambar or "",
        "is_active": m.is_active,
        "batches": list_batch,
    }


@router.get("/obat/kategori")
def daftar_kategori_obat(
    _user=Depends(require_permission("master_obat", "kasir", "retur", "pembelian", "stok_opname", "kartu_stok")),
):
    db = SessionLocal()
    try:
        baris = (
            db.query(Medicine.kategori)
            .filter(Medicine.kategori.isnot(None), Medicine.kategori != "")
            .distinct()
            .order_by(Medicine.kategori.asc())
            .all()
        )
        return [b[0] for b in baris]
    finally:
        db.close()


@router.get("/obat")
def get_all_medicines(
    cari: str | None = Query(default=None, description="Cari nama obat atau kategori."),
    kategori: str | None = Query(default=None, description="Filter kategori obat."),
    stok: str | None = Query(default=None, description="Filter stok: 'habis' atau 'menipis'."),
    hal: Halaman = Depends(parameter_halaman),
    _user=Depends(require_permission("master_obat", "kasir", "retur", "pembelian", "stok_opname", "kartu_stok")),
):
    db = SessionLocal()
    try:
        query = db.query(Medicine)

        if cari and cari.strip():
            pola = f"%{cari.strip()}%"
            query = query.filter(or_(Medicine.nama.like(pola), Medicine.kategori.like(pola)))
        if kategori and kategori.strip():
            query = query.filter(Medicine.kategori == kategori.strip())

        status_stok = (stok or "").strip().lower()
        if status_stok in ("habis", "menipis"):
            agg = (
                db.query(
                    InventoryBatch.medicine_id.label("medicine_id"),
                    func.coalesce(func.sum(InventoryBatch.jumlah_stok), 0).label("total_stok"),
                )
                .group_by(InventoryBatch.medicine_id)
                .subquery()
            )
            query = query.outerjoin(agg, agg.c.medicine_id == Medicine.id)
            stok_obat = func.coalesce(agg.c.total_stok, 0)
            if status_stok == "habis":
                query = query.filter(stok_obat <= 0)
            else:
                query = query.filter(
                    stok_obat > 0,
                    stok_obat <= func.coalesce(Medicine.stok_minimum, 5),
                )

        query = query.order_by(Medicine.nama.asc())

        if not hal.aktif:
            medicines = query.options(joinedload(Medicine.batches)).all()
            medicines = list({m.id: m for m in medicines}.values())
            return [_serialisasi_obat(m) for m in medicines]

        total = query.count()
        medicines = (
            query.options(joinedload(Medicine.batches))
            .offset(hal.offset)
            .limit(hal.ukuran)
            .all()
        )
        hasil = [_serialisasi_obat(m) for m in medicines]
        return bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)
    finally:
        db.close()


@router.post("/obat", status_code=status.HTTP_201_CREATED)
def create_medicine(
    data: MedicineCreate,
    current_user=Depends(require_permission("master_obat")),
):
    db = SessionLocal()
    try:
        new_medicine = Medicine(
            nama=data.nama,
            kategori=data.kategori,
            harga_jual=data.harga_jual,
            gambar=getattr(data, "gambar", None),
            stok_minimum=(
                data.stok_minimum if getattr(data, "stok_minimum", None) is not None else 5
            ),
            is_active=getattr(data, "is_active", True),
        )
        db.add(new_medicine)
        db.flush()
        catat_log(
            db,
            current_user,
            "BUAT",
            "master_obat",
            "medicines",
            new_medicine.id,
            f"Tambah obat '{new_medicine.nama}' (kategori {new_medicine.kategori}, harga jual {new_medicine.harga_jual})",
        )
        db.commit()
        db.refresh(new_medicine)
        return {"message": "Master obat berhasil ditambahkan", "id": new_medicine.id}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.put("/obat/{obat_id}")
def update_medicine(
    obat_id: int,
    data: MedicineUpdate,
    current_user=Depends(require_permission("master_obat")),
):
    db = SessionLocal()
    try:
        medicine = db.query(Medicine).filter(Medicine.id == obat_id).first()
        if not medicine:
            raise HTTPException(status_code=404, detail="Obat tidak ditemukan di master")

        if data.nama is not None:
            medicine.nama = data.nama
        if data.kategori is not None:
            medicine.kategori = data.kategori
        if data.harga_jual is not None:
            medicine.harga_jual = data.harga_jual
        if getattr(data, "stok_minimum", None) is not None:
            medicine.stok_minimum = data.stok_minimum
        if data.gambar is not None:
            medicine.gambar = data.gambar
        if getattr(data, "is_active", None) is not None:
            medicine.is_active = data.is_active

        catat_log(
            db,
            current_user,
            "UBAH",
            "master_obat",
            "medicines",
            medicine.id,
            f"Ubah obat '{medicine.nama}' (kategori {medicine.kategori}, harga jual {medicine.harga_jual}, aktif {medicine.is_active})",
        )
        db.commit()
        return {"message": "Master obat berhasil diperbarui"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.delete("/obat/{obat_id}")
def delete_medicine(
    obat_id: int,
    current_user=Depends(require_permission("master_obat")),
):
    db = SessionLocal()
    try:
        medicine = db.query(Medicine).filter(Medicine.id == obat_id).first()
        if not medicine:
            raise HTTPException(status_code=404, detail="Obat tidak ditemukan di master")

        catat_log(
            db,
            current_user,
            "HAPUS",
            "master_obat",
            "medicines",
            medicine.id,
            f"Hapus obat '{medicine.nama}' (kategori {medicine.kategori})",
        )
        db.delete(medicine)
        db.commit()
        return {"message": "Master obat berhasil dihapus"}
    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Gagal menghapus obat (kemungkinan masih terikat dengan data batch/transaksi).",
        )
    finally:
        db.close()