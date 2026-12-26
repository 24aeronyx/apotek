from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_

from backend.audit import catat_log
from backend.database import SessionLocal
from backend.models import Purchase, Supplier
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.routers.user import require_permission
from backend.schemas import SupplierCreate

router = APIRouter(tags=["Supplier"])


def _serialisasi_supplier(s: Supplier) -> dict:
    return {
        "id": s.id,
        "nama_supplier": s.nama_supplier,
        "kontak": getattr(s, "kontak", None),
        "telepon": getattr(s, "telepon", None),
        "alamat": getattr(s, "alamat", None),
    }


@router.get("/suppliers")
def get_suppliers(
    cari: str | None = Query(default=None, description="Cari nama supplier, kontak, atau telepon."),
    hal: Halaman = Depends(parameter_halaman),
    _user=Depends(require_permission("supplier", "pembelian", "daftar_faktur")),
):
    db = SessionLocal()
    try:
        query = db.query(Supplier)
        if cari and cari.strip():
            pola = f"%{cari.strip()}%"
            query = query.filter(
                or_(
                    Supplier.nama_supplier.like(pola),
                    Supplier.kontak.like(pola),
                    Supplier.telepon.like(pola),
                )
            )
        query = query.order_by(Supplier.nama_supplier.asc())

        if not hal.aktif:
            return query.all()

        total = query.count()
        suppliers = query.offset(hal.offset).limit(hal.ukuran).all()
        hasil = [_serialisasi_supplier(s) for s in suppliers]
        return bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)
    finally:
        db.close()


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(
    data: SupplierCreate,
    current_user=Depends(require_permission("supplier")),
):
    db = SessionLocal()
    try:
        payload = data.model_dump() if hasattr(data, "model_dump") else data.dict()
        sup = Supplier(**payload)
        db.add(sup)
        db.flush()
        catat_log(
            db,
            current_user,
            "BUAT",
            "supplier",
            "suppliers",
            sup.id,
            f"Tambah supplier '{sup.nama_supplier}'",
        )
        db.commit()
        db.refresh(sup)
        return {"message": "Supplier berhasil ditambahkan", "id": sup.id}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.put("/suppliers/{supplier_id}")
def update_supplier(
    supplier_id: int,
    data: SupplierCreate,
    current_user=Depends(require_permission("supplier")),
):
    db = SessionLocal()
    try:
        sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
        if not sup:
            raise HTTPException(status_code=404, detail="Supplier tidak ditemukan")

        nama_baru = (data.nama_supplier or "").strip()
        if not nama_baru:
            raise HTTPException(status_code=422, detail="Nama supplier wajib diisi.")

        kembar = (
            db.query(Supplier)
            .filter(Supplier.nama_supplier == nama_baru, Supplier.id != supplier_id)
            .first()
        )
        if kembar:
            raise HTTPException(status_code=400, detail="Nama supplier sudah digunakan.")

        sup.nama_supplier = nama_baru
        sup.kontak = data.kontak
        sup.telepon = data.telepon
        sup.alamat = data.alamat
        db.flush()
        catat_log(
            db,
            current_user,
            "UBAH",
            "supplier",
            "suppliers",
            sup.id,
            f"Ubah supplier '{sup.nama_supplier}'",
        )
        db.commit()
        db.refresh(sup)
        return {"message": "Supplier berhasil diperbarui", "id": sup.id}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.delete("/suppliers/{supplier_id}")
def delete_supplier(
    supplier_id: int,
    current_user=Depends(require_permission("supplier")),
):
    db = SessionLocal()
    try:
        sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
        if not sup:
            raise HTTPException(status_code=404, detail="Supplier tidak ditemukan")

        dipakai = (
            db.query(Purchase).filter(Purchase.supplier_id == supplier_id).first()
        )
        if dipakai:
            raise HTTPException(
                status_code=400,
                detail="Supplier tidak bisa dihapus karena memiliki riwayat pembelian",
            )

        db.delete(sup)
        catat_log(
            db,
            current_user,
            "HAPUS",
            "supplier",
            "suppliers",
            sup.id,
            f"Hapus supplier '{sup.nama_supplier}'",
        )
        db.commit()
        return {"message": "Supplier berhasil dihapus"}
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Supplier tidak dapat dihapus karena masih terikat dengan riwayat transaksi pembelian.",
        )
    finally:
        db.close()