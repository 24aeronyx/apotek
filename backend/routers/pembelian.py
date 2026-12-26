from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from backend.audit import catat_log, keterangan_beraktor, label_aktor
from backend.database import SessionLocal
from backend.models import InventoryBatch, KartuStok, Medicine, Purchase, PurchaseItem, Supplier
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.routers.user import require_permission
from backend.schemas import PembelianRequest

router = APIRouter(tags=["Pembelian"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.post("/pembelian", status_code=status.HTTP_201_CREATED)
def tambah_pembelian_stok(
    data: PembelianRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("pembelian")),
):
    try:
        subtotal_keseluruhan = 0
        waktu_sekarang = datetime.now()
        aktor = label_aktor(current_user)

        purchase_baru = Purchase(
            supplier_id=data.supplier_id,
            nomor_faktur=data.nomor_faktur,
            tanggal_faktur=data.tanggal_faktur,
            tanggal_jatuh_tempo=data.tanggal_jatuh_tempo,
            tanggal_pembelian=waktu_sekarang,
            diskon_nominal=data.diskon_nominal or 0,
            termasuk_ppn=data.termasuk_ppn or False,
            user_pembuat=aktor,
        )
        db.add(purchase_baru)
        db.flush()

        for item in data.items:
            medicine = db.query(Medicine).filter(Medicine.id == item.medicine_id).first()
            if not medicine:
                raise HTTPException(
                    status_code=404,
                    detail=f"Obat dengan ID {item.medicine_id} tidak ditemukan di master data",
                )

            subtotal_item = item.jumlah * item.harga_beli_satuan
            subtotal_keseluruhan += subtotal_item

            p_item = PurchaseItem(
                purchase_id=purchase_baru.id,
                medicine_id=item.medicine_id,
                nomor_batch=item.nomor_batch,
                jumlah=item.jumlah,
                harga_beli_satuan=item.harga_beli_satuan,
                tanggal_kedaluwarsa=item.tanggal_kedaluwarsa,
                subtotal=subtotal_item,
            )
            db.add(p_item)

            batch_existing = (
                db.query(InventoryBatch)
                .filter(
                    InventoryBatch.medicine_id == item.medicine_id,
                    InventoryBatch.nomor_batch == item.nomor_batch,
                )
                .first()
            )

            if batch_existing:
                batch_existing.jumlah_stok += item.jumlah
                batch_existing.harga_beli = item.harga_beli_satuan
                stok_terkini = batch_existing.jumlah_stok
            else:
                new_batch = InventoryBatch(
                    medicine_id=item.medicine_id,
                    nomor_batch=item.nomor_batch,
                    jumlah_stok=item.jumlah,
                    harga_beli=item.harga_beli_satuan,
                    tanggal_kedaluwarsa=item.tanggal_kedaluwarsa,
                )
                db.add(new_batch)
                # flush agar item berikutnya dengan nomor_batch sama menemukan batch ini
                db.flush()
                stok_terkini = item.jumlah

            kartu = KartuStok(
                obat_id=item.medicine_id,
                tanggal=waktu_sekarang,
                jenis_transaksi="PEMBELIAN/FAKTUR",
                jumlah=item.jumlah,
                stok_sisa=stok_terkini,
                keterangan=keterangan_beraktor(
                    f"Faktur Masuk #{data.nomor_faktur} (Batch: {item.nomor_batch})",
                    current_user,
                ),
            )
            db.add(kartu)

        setelah_diskon = max(0, subtotal_keseluruhan - (data.diskon_nominal or 0))
        grand_total = setelah_diskon if data.termasuk_ppn else setelah_diskon * 1.11

        purchase_baru.total_pembayaran = round(grand_total)
        catat_log(
            db,
            current_user,
            "BUAT",
            "pembelian",
            "purchases",
            purchase_baru.id,
            f"Faktur #{data.nomor_faktur}: {len(data.items)} item, total Rp{purchase_baru.total_pembayaran:,.0f}",
        )
        db.commit()

        return {
            "message": "Pembelian berhasil disimpan dan stok batch otomatis bertambah!",
            "purchase_id": purchase_baru.id,
            "total_pembayaran": purchase_baru.total_pembayaran,
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


def _serialisasi_pembelian(p: Purchase) -> dict:
    nama_sup = p.supplier.nama_supplier if p.supplier else "Supplier Tidak Diketahui"
    return {
        "id": p.id,
        "nomor_faktur": p.nomor_faktur,
        "nama_supplier": nama_sup,
        "tanggal_faktur": str(p.tanggal_faktur) if p.tanggal_faktur else "-",
        "tanggal_jatuh_tempo": str(p.tanggal_jatuh_tempo) if p.tanggal_jatuh_tempo else "-",
        "total_pembayaran": p.total_pembayaran or 0,
    }


@router.get("/pembelian")
def get_daftar_pembelian(
    cari: str | None = Query(default=None, description="Cari nomor faktur atau nama supplier."),
    hal: Halaman = Depends(parameter_halaman),
    db: Session = Depends(get_db),
    _user=Depends(require_permission("pembelian", "daftar_faktur")),
):
    query = db.query(Purchase).options(joinedload(Purchase.supplier))
    if cari and cari.strip():
        pola = f"%{cari.strip()}%"
        query = query.join(
            Supplier, Purchase.supplier_id == Supplier.id, isouter=True
        ).filter(
            or_(Purchase.nomor_faktur.like(pola), Supplier.nama_supplier.like(pola))
        )
    query = query.order_by(Purchase.id.desc())

    if not hal.aktif:
        return [_serialisasi_pembelian(p) for p in query.all()]

    total = query.count()
    purchases = query.offset(hal.offset).limit(hal.ukuran).all()
    result = [_serialisasi_pembelian(p) for p in purchases]
    return bungkus_halaman(result, total, hal.nomor, hal.ukuran)


@router.get("/pembelian/{pembelian_id}")
def get_detail_pembelian(
    pembelian_id: int,
    db: Session = Depends(get_db),
    _user=Depends(require_permission("pembelian", "daftar_faktur")),
):
    purchase = (
        db.query(Purchase)
        .options(
            joinedload(Purchase.supplier),
            joinedload(Purchase.items).joinedload(PurchaseItem.medicine),
        )
        .filter(Purchase.id == pembelian_id)
        .first()
    )
    if not purchase:
        raise HTTPException(status_code=404, detail="Faktur pembelian tidak ditemukan")

    items_result = []
    for item in purchase.items:
        nama_obat = item.medicine.nama if item.medicine else "Obat Tidak Dikenal"
        items_result.append({
            "id": item.id,
            "nama_obat": nama_obat,
            "nomor_batch": item.nomor_batch,
            "jumlah": item.jumlah,
            "harga_beli_satuan": item.harga_beli_satuan,
            "tanggal_kedaluwarsa": str(item.tanggal_kedaluwarsa) if item.tanggal_kedaluwarsa else "-",
            "subtotal": item.subtotal,
        })

    return {
        "id": purchase.id,
        "nomor_faktur": purchase.nomor_faktur,
        "nama_supplier": purchase.supplier.nama_supplier if purchase.supplier else "-",
        "tanggal_faktur": str(purchase.tanggal_faktur) if purchase.tanggal_faktur else "-",
        "tanggal_jatuh_tempo": str(purchase.tanggal_jatuh_tempo) if purchase.tanggal_jatuh_tempo else "-",
        "tanggal_pembelian": str(purchase.tanggal_pembelian) if purchase.tanggal_pembelian else "-",
        "diskon_nominal": purchase.diskon_nominal or 0,
        "termasuk_ppn": purchase.termasuk_ppn or False,
        "total_pembayaran": purchase.total_pembayaran or 0,
        "items": items_result,
    }