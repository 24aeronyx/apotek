from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from backend.database import SessionLocal
from backend.models import User, Sale, SaleItem, Medicine
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.routers.user import require_permission

router = APIRouter(tags=["Laporan"])


def _serialisasi_penjualan(s: Sale, total_item) -> dict:
    return {
        "id_nota": s.id,
        "kasir": s.kasir,
        "waktu": s.waktu_transaksi.strftime("%Y-%m-%d %H:%M:%S") if s.waktu_transaksi else "",
        "total_item": int(total_item or 0),
        "grand_total": int(s.grand_total or 0),
        "total_laba": int(s.total_laba or 0),
    }


def _rentang_periode(bulan: int | None, tahun: int | None) -> tuple[datetime | None, datetime | None]:
    """Hitung rentang [mulai, akhir) dari filter bulan/tahun."""
    if not tahun:
        return None, None
    if bulan:
        mulai = datetime(tahun, bulan, 1)
        akhir = datetime(tahun + 1, 1, 1) if bulan == 12 else datetime(tahun, bulan + 1, 1)
        return mulai, akhir
    return datetime(tahun, 1, 1), datetime(tahun + 1, 1, 1)


@router.get("/laporan/harian")
def lihat_laporan(
    bulan: int | None = Query(default=None, ge=1, le=12, description="Filter bulan (1-12), butuh tahun."),
    tahun: int | None = Query(default=None, ge=2000, le=2100, description="Filter tahun."),
    hal: Halaman = Depends(parameter_halaman),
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

        base = db.query(Sale, agg_items.c.total_item).outerjoin(
            agg_items, Sale.id == agg_items.c.sale_id
        )
        mulai, akhir = _rentang_periode(bulan, tahun)
        if mulai and akhir:
            base = base.filter(Sale.waktu_transaksi >= mulai, Sale.waktu_transaksi < akhir)

        if not hal.aktif:
            rows = base.order_by(Sale.waktu_transaksi.desc()).all()
            return [_serialisasi_penjualan(s, total_item) for s, total_item in rows]

        total = base.with_entities(func.count(Sale.id)).scalar() or 0
        jumlah, total_item, omzet, laba = base.with_entities(
            func.count(Sale.id),
            func.coalesce(func.sum(agg_items.c.total_item), 0),
            func.coalesce(func.sum(Sale.grand_total), 0),
            func.coalesce(func.sum(Sale.total_laba), 0),
        ).one()
        grafik = (
            base.with_entities(
                func.date(Sale.waktu_transaksi),
                func.coalesce(func.sum(Sale.grand_total), 0),
            )
            .group_by(func.date(Sale.waktu_transaksi))
            .order_by(func.date(Sale.waktu_transaksi))
            .all()
        )

        rows = (
            base.order_by(Sale.waktu_transaksi.desc(), Sale.id.desc())
            .offset(hal.offset)
            .limit(hal.ukuran)
            .all()
        )

        hasil = [_serialisasi_penjualan(s, jumlah_item) for s, jumlah_item in rows]
        payload = bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)
        payload["ringkasan"] = {
            "total_transaksi": int(jumlah or 0),
            "total_item": int(total_item or 0),
            "total_omzet": int(omzet or 0),
            "total_laba": int(laba or 0),
        }
        payload["grafik_harian"] = [
            {"tanggal": str(tanggal), "omzet": int(nilai or 0)} for tanggal, nilai in grafik
        ]
        return payload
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