from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status

from backend.audit import catat_log, keterangan_beraktor, label_aktor
from backend.database import SessionLocal
from backend.models import InventoryBatch, ItemReturPenjualan, KartuStok, ReturPenjualan
from backend.routers.user import require_permission
from backend.schemas import ReturPenjualanCreate

router = APIRouter(tags=["Retur"])


@router.post("/retur-penjualan", status_code=status.HTTP_201_CREATED)
def buat_retur_penjualan(
    data: ReturPenjualanCreate,
    current_user=Depends(require_permission("retur")),
):
    db = SessionLocal()
    try:
        waktu_sekarang = datetime.now()
        aktor = label_aktor(current_user)

        # 1. Buat header retur
        retur_baru = ReturPenjualan(
            nomor_faktur_penjualan=data.nomor_faktur_penjualan,
            tanggal_retur=waktu_sekarang,
            alasan=data.alasan,
            user_penerima=aktor,
        )
        db.add(retur_baru)
        db.flush()

        for item in data.items:
            if item.jumlah <= 0:
                raise HTTPException(status_code=400, detail="Jumlah item retur harus lebih dari 0.")

            kondisi = (item.kondisi or "").strip().lower()
            if kondisi not in ("layak", "rusak"):
                raise HTTPException(
                    status_code=422,
                    detail="Kondisi obat harus 'layak' atau 'rusak'.",
                )
            if kondisi == "layak" and not item.nomor_batch:
                raise HTTPException(
                    status_code=422,
                    detail="Nomor batch wajib diisi untuk obat dengan kondisi layak.",
                )

            # 2. Simpan rincian item retur
            r_item = ItemReturPenjualan(
                retur_id=retur_baru.id,
                medicine_id=item.medicine_id,
                jumlah=item.jumlah,
                kondisi=kondisi,
            )
            db.add(r_item)

            # 3. Jika kondisi obat masih layak jual, kembalikan stok ke batch/inventaris
            if kondisi == "layak" and item.nomor_batch:
                batch = (
                    db.query(InventoryBatch)
                    .filter(
                        InventoryBatch.medicine_id == item.medicine_id,
                        InventoryBatch.nomor_batch == item.nomor_batch,
                    )
                    .first()
                )

                if batch:
                    batch.jumlah_stok += item.jumlah
                    stok_sisa_terkini = batch.jumlah_stok
                else:
                    # Buat batch baru penampung retur jika batch aslinya tidak ditemukan
                    new_batch = InventoryBatch(
                        medicine_id=item.medicine_id,
                        nomor_batch=f"RETUR-{data.nomor_faktur_penjualan}",
                        jumlah_stok=item.jumlah,
                        harga_beli=0,
                        tanggal_kedaluwarsa=waktu_sekarang.date(),
                    )
                    db.add(new_batch)
                    stok_sisa_terkini = item.jumlah

                # 4. Catat ke kartu stok
                kartu = KartuStok(
                    obat_id=item.medicine_id,
                    tanggal=waktu_sekarang,
                    jenis_transaksi="RETUR PENJUALAN",
                    jumlah=item.jumlah,
                    stok_sisa=stok_sisa_terkini,
                    keterangan=keterangan_beraktor(
                        f"Retur dari Faktur {data.nomor_faktur_penjualan} ({data.alasan})",
                        current_user,
                    ),
                )
                db.add(kartu)

        catat_log(
            db,
            current_user,
            "BUAT",
            "retur",
            "retur_penjualan",
            retur_baru.id,
            f"Retur faktur {data.nomor_faktur_penjualan}: {len(data.items)} item, alasan {data.alasan}",
        )
        db.commit()
        return {
            "message": "Retur penjualan berhasil diproses dan stok dikembalikan ke sistem.",
            "retur_id": retur_baru.id,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.get("/obat/{medicine_id}/batches")
def get_batches_by_obat(
    medicine_id: int,
    _user=Depends(require_permission("retur")),
):
    db = SessionLocal()
    try:
        batches = (
            db.query(InventoryBatch)
            .filter(
                InventoryBatch.medicine_id == medicine_id,
                InventoryBatch.jumlah_stok > 0,
            )
            .order_by(InventoryBatch.tanggal_kedaluwarsa.asc())
            .all()
        )
        return [
            {
                "nomor_batch": b.nomor_batch,
                "jumlah_stok": b.jumlah_stok,
                "tanggal_kedaluwarsa": str(b.tanggal_kedaluwarsa),
            }
            for b in batches
        ]
    finally:
        db.close()