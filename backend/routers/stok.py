from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import String, func
from sqlalchemy.orm import Session, joinedload

from backend.audit import catat_log, keterangan_beraktor
from backend.database import SessionLocal
from backend.models import InventoryBatch, KartuStok, Medicine
from backend.routers.user import get_current_user, require_permission

router = APIRouter(prefix="/stok", tags=["Stok Opname & Kartu Stok"])


class OpnameRequest(BaseModel):
    batch_id: int
    stok_fisik_baru: int = Field(..., ge=0)
    keterangan: str


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.get("/riwayat/{medicine_id}")
def get_riwayat_stok(
    medicine_id: int,
    _user=Depends(require_permission("stok_opname", "kartu_stok")),
):
    db = SessionLocal()
    try:
        medicine = (
            db.query(Medicine)
            .filter(Medicine.id == medicine_id, Medicine.is_active.is_(True))
            .first()
        )
        if not medicine:
            raise HTTPException(
                status_code=404, detail="Obat tidak ditemukan atau sudah non-aktif"
            )

        return (
            db.query(KartuStok)
            .filter(KartuStok.obat_id == medicine_id)
            .order_by(KartuStok.tanggal.desc(), KartuStok.id.desc())
            .all()
        )
    finally:
        db.close()


@router.post("/opname", status_code=status.HTTP_200_OK)
def proses_stok_opname(
    data: OpnameRequest,
    current_user=Depends(require_permission("stok_opname")),
):
    db = SessionLocal()
    try:
        if data.stok_fisik_baru < 0:
            raise HTTPException(
                status_code=400, detail="Stok fisik baru tidak boleh negatif"
            )

        batch = (
            db.query(InventoryBatch)
            .options(joinedload(InventoryBatch.medicine))
            .filter(InventoryBatch.id == data.batch_id)
            .first()
        )
        if not batch or not batch.medicine or batch.medicine.is_active is False:
            raise HTTPException(
                status_code=404,
                detail="Batch obat tidak ditemukan atau obat sudah non-aktif",
            )

        stok_lama = batch.jumlah_stok
        selisih = data.stok_fisik_baru - stok_lama
        waktu_sekarang = datetime.now()

        batch.jumlah_stok = data.stok_fisik_baru

        catatan = KartuStok(
            obat_id=batch.medicine_id,
            tanggal=waktu_sekarang,
            jenis_transaksi="OPNAME/PENYESUAIAN",
            jumlah=selisih,
            stok_sisa=data.stok_fisik_baru,
            keterangan=keterangan_beraktor(
                f"Batch {batch.nomor_batch}: {data.keterangan}",
                current_user,
            ),
        )
        db.add(catatan)
        catat_log(
            db,
            current_user,
            "UBAH",
            "stok_opname",
            "inventory_batches",
            batch.id,
            f"Opname batch {batch.nomor_batch}: stok {stok_lama} -> {data.stok_fisik_baru} (selisih {selisih})",
        )
        db.commit()

        return {
            "message": "Stok opname berhasil disimpan",
            "batch_id": batch.id,
            "nomor_batch": batch.nomor_batch,
            "stok_lama": stok_lama,
            "stok_baru": data.stok_fisik_baru,
            "selisih": selisih,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.get("/kartu-stok/{obat_id}")
def get_kartu_stok(
    obat_id: int,
    tanggal: str | None = None,
    _user=Depends(require_permission("kartu_stok")),
):
    db = SessionLocal()
    try:
        medicine = (
            db.query(Medicine)
            .filter(Medicine.id == obat_id, Medicine.is_active.is_(True))
            .first()
        )
        if not medicine:
            raise HTTPException(
                status_code=404, detail="Obat tidak ditemukan atau sudah non-aktif"
            )

        query = (
            db.query(KartuStok)
            .options(joinedload(KartuStok.medicine))
            .filter(KartuStok.obat_id == obat_id)
        )

        if tanggal:
            try:
                tgl_parsed = date.fromisoformat(tanggal)
                start_dt = datetime.combine(tgl_parsed, datetime.min.time())
                end_dt = start_dt + timedelta(days=1)
                query = query.filter(
                    KartuStok.tanggal >= start_dt,
                    KartuStok.tanggal < end_dt,
                )
            except ValueError:
                query = query.filter(func.cast(KartuStok.tanggal, String).startswith(tanggal))

        riwayat = query.order_by(KartuStok.id.asc()).all()

        result = []
        stok_berjalan = 0

        for r in riwayat:
            nama_obat = r.medicine.nama if r.medicine else medicine.nama
            jenis = (r.jenis_transaksi or "").upper()
            jumlah_raw = int(r.jumlah or 0)

            is_masuk = (
                "PEMBELIAN" in jenis
                or "RETUR" in jenis
                or ("OPNAME" in jenis and jumlah_raw > 0)
            )

            jumlah_mutasi = abs(jumlah_raw)
            masuk = jumlah_mutasi if is_masuk else 0
            keluar = jumlah_mutasi if not is_masuk else 0

            stok_berjalan = stok_berjalan + masuk - keluar

            result.append({
                "id": r.id,
                "tanggal": r.tanggal.strftime("%Y-%m-%d %H:%M:%S")
                if isinstance(r.tanggal, datetime)
                else str(r.tanggal),
                "nama_obat": nama_obat,
                "jenis_transaksi": r.jenis_transaksi,
                "masuk": masuk,
                "keluar": keluar,
                "stok_sisa": stok_berjalan,
                "keterangan": r.keterangan,
            })

        return result
    finally:
        db.close()


@router.get("/peringatan/stok-expired")
def get_peringatan_stok_expired(_user=Depends(get_current_user)):
    db = SessionLocal()
    try:
        medicines = (
            db.query(Medicine)
            .options(joinedload(Medicine.batches))
            .filter(Medicine.is_active.is_(True))
            .all()
        )
        medicines = list({m.id: m for m in medicines}.values())

        stok_menipis = []
        for m in medicines:
            total_stok = sum(b.jumlah_stok for b in m.batches) if m.batches else 0
            if total_stok <= (m.stok_minimum or 0):
                stok_menipis.append({
                    "id": m.id,
                    "nama": m.nama,
                    "kategori": m.kategori,
                    "total_stok": total_stok,
                    "stok_minimum": m.stok_minimum,
                })

        batas_expired = date.today() + timedelta(days=90)
        batches_kritis = (
            db.query(InventoryBatch)
            .join(InventoryBatch.medicine)
            .options(joinedload(InventoryBatch.medicine))
            .filter(
                InventoryBatch.tanggal_kedaluwarsa <= batas_expired,
                InventoryBatch.jumlah_stok > 0,
                Medicine.is_active.is_(True),
            )
            .order_by(InventoryBatch.tanggal_kedaluwarsa.asc())
            .all()
        )

        list_batch_expired = [
            {
                "batch_id": b.id,
                "nomor_batch": b.nomor_batch,
                "nama_obat": b.medicine.nama if b.medicine else "-",
                "jumlah_stok": b.jumlah_stok,
                "tanggal_kedaluwarsa": str(b.tanggal_kedaluwarsa),
            }
            for b in batches_kritis
        ]

        return {
            "stok_menipis": stok_menipis,
            "batch_expired": list_batch_expired,
        }
    finally:
        db.close()