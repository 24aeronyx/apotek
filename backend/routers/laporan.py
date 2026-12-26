from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from backend.database import SessionLocal
from backend.models import User, Sale, SaleItem, Medicine
from backend.routers.user import require_permission

router = APIRouter(tags=["Laporan"])


@router.get("/laporan/harian")
def lihat_laporan(
    user: User = Depends(require_permission("dashboard", "kasir")),
):
    db = SessionLocal()
    try:
        agg_items = (
            db.query(
                SaleItem.sale_id.label("sale_id"),
                func.coalesce(func.sum(SaleItem.jumlah), 0).label("total_item"),
            )
            .group_by(SaleItem.sale_id)
            .subquery()
        )

        rows = (
            db.query(Sale, agg_items.c.total_item)
            .outerjoin(agg_items, Sale.id == agg_items.c.sale_id)
            .order_by(Sale.waktu_transaksi.desc())
            .all()
        )

        hasil = []
        for s, total_item in rows:
            hasil.append({
                "id_nota": s.id,
                "kasir": s.kasir,
                "waktu": s.waktu_transaksi.strftime("%Y-%m-%d %H:%M:%S") if s.waktu_transaksi else "",
                "total_item": int(total_item or 0),
                "grand_total": int(s.grand_total or 0),
                "total_laba": int(s.total_laba or 0),
            })

        return hasil
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()


@router.get("/laporan/detail/{sale_id}")
def detail_transaksi(
    sale_id: int,
    user: User = Depends(require_permission("dashboard", "kasir")),
):
    db = SessionLocal()
    try:
        sale = db.query(Sale).filter(Sale.id == sale_id).first()
        if not sale:
            raise HTTPException(status_code=404, detail="Transaksi tidak ditemukan.")

        items = (
            db.query(SaleItem, Medicine)
            .join(Medicine, SaleItem.medicine_id == Medicine.id)
            .filter(SaleItem.sale_id == sale_id)
            .all()
        )

        detail_keranjang = []
        grand_total = 0

        for sale_item, medicine in items:
            harga_satuan = getattr(sale_item, "harga_jual", None)
            if harga_satuan is None:
                harga_satuan = medicine.harga_jual

            subtotal = int(harga_satuan or 0) * int(sale_item.jumlah or 0)
            grand_total += subtotal
            detail_keranjang.append({
                "nama": medicine.nama,
                "harga": int(harga_satuan or 0),
                "jumlah": int(sale_item.jumlah or 0),
            })

        return {
            "id_nota": sale.id,
            "kasir": sale.kasir,
            "waktu": sale.waktu_transaksi.strftime("%Y-%m-%d %H:%M:%S") if sale.waktu_transaksi else "",
            "keranjang": detail_keranjang,
            "grand_total": int(sale.grand_total if getattr(sale, "grand_total", None) is not None else grand_total),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()