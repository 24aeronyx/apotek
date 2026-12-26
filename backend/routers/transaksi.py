from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func

from backend.audit import catat_log, keterangan_beraktor, label_aktor
from backend.database import SessionLocal
from backend.models import InventoryBatch, KartuStok, Medicine, Sale, SaleItem
from backend.routers.user import require_permission
from backend.schemas import TransaksiKasir

router = APIRouter(tags=["Transaksi"])


@router.post("/transaksi", status_code=status.HTTP_201_CREATED)
def proses_transaksi(
    data: TransaksiKasir,
    current_user=Depends(require_permission("kasir")),
):
    db = SessionLocal()

    try:
        if not data.keranjang:
            raise HTTPException(status_code=400, detail="Keranjang belanja kosong.")

        # 1. Buat nota transaksi baru
        aktor = label_aktor(current_user)
        nota_baru = Sale(
            kasir=aktor,
            waktu_transaksi=datetime.now(),
            total_item=0,
            grand_total=0,
            total_laba=0,
        )
        db.add(nota_baru)
        db.flush()

        total_item_dibeli = 0
        grand_total_transaksi = 0
        total_laba_transaksi = 0

        # 2. Proses setiap obat di keranjang belanja
        for item in data.keranjang:
            jumlah_dibutuhkan = int(item.jumlah or 0)
            if jumlah_dibutuhkan <= 0:
                raise HTTPException(status_code=400, detail="Jumlah item harus lebih dari 0.")

            obat = db.query(Medicine).filter(Medicine.id == item.id_obat).first()
            if not obat:
                raise HTTPException(
                    status_code=404,
                    detail=f"Data obat dengan ID {item.id_obat} tidak ditemukan.",
                )
            if obat.is_active is False:
                raise HTTPException(
                    status_code=400,
                    detail=f"Obat {obat.nama} sedang non-aktif dan tidak dapat dijual.",
                )

            harga_jual_satuan = obat.harga_jual or 0

            # Cari stok berdasarkan FEFO (kedaluwarsa terdekat)
            batches = (
                db.query(InventoryBatch)
                .filter(
                    InventoryBatch.medicine_id == item.id_obat,
                    InventoryBatch.jumlah_stok > 0,
                )
                .order_by(InventoryBatch.tanggal_kedaluwarsa.asc(), InventoryBatch.id.asc())
                .all()
            )

            total_stok_tersedia = sum(b.jumlah_stok for b in batches)
            if total_stok_tersedia < jumlah_dibutuhkan:
                raise HTTPException(
                    status_code=400,
                    detail=f"Stok tidak cukup untuk obat {obat.nama}. Tersedia: {total_stok_tersedia}",
                )

            # 3. Logika pemotongan FEFO
            jumlah_sisa_dibutuhkan = jumlah_dibutuhkan
            subtotal_jual_item = 0
            subtotal_modal_item = 0
            sisa_global_estimasi = total_stok_tersedia

            for batch in batches:
                if jumlah_sisa_dibutuhkan == 0:
                    break

                harga_beli_satuan = batch.harga_beli or 0

                if batch.jumlah_stok >= jumlah_sisa_dibutuhkan:
                    qty_diambil = jumlah_sisa_dibutuhkan
                    batch.jumlah_stok -= qty_diambil
                    jumlah_sisa_dibutuhkan = 0
                else:
                    qty_diambil = batch.jumlah_stok
                    jumlah_sisa_dibutuhkan -= qty_diambil
                    batch.jumlah_stok = 0

                subtotal_jual_item += qty_diambil * harga_jual_satuan
                subtotal_modal_item += qty_diambil * harga_beli_satuan
                sisa_global_estimasi -= qty_diambil

                db.flush()
                stok_global_sisa = (
                    db.query(func.coalesce(func.sum(InventoryBatch.jumlah_stok), 0))
                    .filter(InventoryBatch.medicine_id == item.id_obat)
                    .scalar()
                )

                catatan_kartu = KartuStok(
                    obat_id=item.id_obat,
                    tanggal=datetime.now(),
                    jenis_transaksi="PENJUALAN",
                    jumlah=-qty_diambil,
                    stok_sisa=int(stok_global_sisa if stok_global_sisa is not None else sisa_global_estimasi),
                    keterangan=keterangan_beraktor(
                        f"Penjualan Nota #{nota_baru.id} (Batch: {batch.nomor_batch or batch.id})",
                        current_user,
                    ),
                )
                db.add(catatan_kartu)

            laba_item = subtotal_jual_item - subtotal_modal_item
            grand_total_transaksi += subtotal_jual_item
            total_laba_transaksi += laba_item

            rincian = SaleItem(
                sale_id=nota_baru.id,
                medicine_id=item.id_obat,
                jumlah=jumlah_dibutuhkan,
                harga_jual=harga_jual_satuan,
                harga_beli=(subtotal_modal_item / jumlah_dibutuhkan) if jumlah_dibutuhkan > 0 else 0,
                subtotal=subtotal_jual_item,
            )
            db.add(rincian)
            total_item_dibeli += jumlah_dibutuhkan

        # 4. Selesaikan transaksi
        nota_baru.total_item = total_item_dibeli
        nota_baru.grand_total = grand_total_transaksi
        nota_baru.total_laba = total_laba_transaksi

        catat_log(
            db,
            current_user,
            "BUAT",
            "kasir",
            "sales",
            nota_baru.id,
            f"Transaksi nota #{nota_baru.id}: {total_item_dibeli} item, total Rp{grand_total_transaksi:,.0f}",
        )
        db.commit()

        return {
            "message": "Transaksi berhasil",
            "id_nota": nota_baru.id,
            "kasir": aktor,
            "grand_total": grand_total_transaksi,
            "total_laba": total_laba_transaksi,
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()