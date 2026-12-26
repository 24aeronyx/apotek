from fastapi import APIRouter, Depends, status, HTTPException
from sqlalchemy.orm import joinedload

from backend.database import SessionLocal
from backend.models import Medicine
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


@router.get("/obat")
def get_all_medicines(_user=Depends(require_permission("master_obat", "kasir", "retur", "pembelian", "stok_opname", "kartu_stok"))):
    db = SessionLocal()
    try:
        medicines = (
            db.query(Medicine)
            .options(joinedload(Medicine.batches))
            .order_by(Medicine.nama.asc())
            .all()
        )
        medicines = list({m.id: m for m in medicines}.values())

        hasil = []
        for m in medicines:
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

            hasil.append({
                "id": m.id,
                "nama": m.nama,
                "kategori": m.kategori,
                "harga_jual": m.harga_jual,
                "total_stok": total_stok,
                "gambar": m.gambar or "",
                "is_active": m.is_active,
                "batches": list_batch,
            })
        return hasil
    finally:
        db.close()


@router.post("/obat", status_code=status.HTTP_201_CREATED)
def create_medicine(
    data: MedicineCreate,
    _user=Depends(require_permission("master_obat")),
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
    _user=Depends(require_permission("master_obat")),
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
    _user=Depends(require_permission("master_obat")),
):
    db = SessionLocal()
    try:
        medicine = db.query(Medicine).filter(Medicine.id == obat_id).first()
        if not medicine:
            raise HTTPException(status_code=404, detail="Obat tidak ditemukan di master")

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