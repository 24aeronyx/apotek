from fastapi import APIRouter, Depends, HTTPException, status

from backend.audit import catat_log
from backend.database import SessionLocal
from backend.models import Purchase, Supplier
from backend.routers.user import require_permission
from backend.schemas import SupplierCreate

router = APIRouter(tags=["Supplier"])


@router.get("/suppliers")
def get_suppliers(
    _user=Depends(require_permission("supplier", "pembelian", "daftar_faktur")),
):
    db = SessionLocal()
    try:
        return db.query(Supplier).order_by(Supplier.nama_supplier.asc()).all()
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