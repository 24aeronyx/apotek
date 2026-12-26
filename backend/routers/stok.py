from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import String, and_, case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from backend.audit import catat_log, keterangan_beraktor
from backend.database import SessionLocal
from backend.models import AuditLog, InventoryBatch, KartuStok, Medicine
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.routers.user import get_current_user, require_permission

router = APIRouter(prefix="/stok", tags=["Stok Opname & Kartu Stok"])


def _ekspresi_mutasi():
    """Ekspresi SQL masuk/keluar yang identik dengan logika `is_masuk` di get_kartu_stok."""
    jenis = func.upper(func.coalesce(KartuStok.jenis_transaksi, ""))
    jumlah = func.coalesce(KartuStok.jumlah, 0)
    jumlah_abs = func.abs(jumlah)
    is_masuk = or_(
        jenis.like("%PEMBELIAN%"),
        jenis.like("%RETUR%"),
        and_(jenis.like("%OPNAME%"), jumlah > 0),
    )
    masuk = case((is_masuk, jumlah_abs), else_=0)
    keluar = case((is_masuk, 0), else_=jumlah_abs)
    return masuk, keluar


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
    hal: Halaman = Depends(parameter_halaman),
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

        query = (
            db.query(KartuStok)
            .filter(KartuStok.obat_id == medicine_id)
            .order_by(KartuStok.tanggal.desc(), KartuStok.id.desc())
        )

        if not hal.aktif:
            return query.all()

        total = (
            db.query(func.count(KartuStok.id))
            .filter(KartuStok.obat_id == medicine_id)
            .scalar()
            or 0
        )
        baris = query.offset(hal.offset).limit(hal.ukuran).all()
        hasil = [
            {
                "id": r.id,
                "obat_id": r.obat_id,
                "tanggal": r.tanggal.strftime("%Y-%m-%d %H:%M:%S")
                if isinstance(r.tanggal, datetime)
                else str(r.tanggal),
                "jenis_transaksi": r.jenis_transaksi,
                "jumlah": int(r.jumlah or 0),
                "stok_sisa": int(r.stok_sisa) if r.stok_sisa is not None else None,
                "keterangan": r.keterangan,
            }
            for r in baris
        ]
        return bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)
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
    hal: Halaman = Depends(parameter_halaman),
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

        kriteria = [KartuStok.obat_id == obat_id]
        if tanggal:
            try:
                tgl_parsed = date.fromisoformat(tanggal)
                start_dt = datetime.combine(tgl_parsed, datetime.min.time())
                end_dt = start_dt + timedelta(days=1)
                kriteria.extend([KartuStok.tanggal >= start_dt, KartuStok.tanggal < end_dt])
            except ValueError:
                kriteria.append(func.cast(KartuStok.tanggal, String).startswith(tanggal))

        query = (
            db.query(KartuStok)
            .options(joinedload(KartuStok.medicine))
            .filter(*kriteria)
            .order_by(KartuStok.id.asc())
        )

        if hal.aktif:
            total = db.query(func.count(KartuStok.id)).filter(*kriteria).scalar() or 0
            riwayat = query.offset(hal.offset).limit(hal.ukuran).all()
        else:
            total = 0
            riwayat = query.all()

        # Saldo awal halaman: jumlah mutasi baris sebelum halaman aktif (urutan id asc,
        # logika masuk/keluar sama dengan perhitungan stok_berjalan di bawah).
        result = []
        stok_berjalan = 0
        if hal.aktif and riwayat:
            masuk_sql, keluar_sql = _ekspresi_mutasi()
            saldo = (
                db.query(
                    func.coalesce(func.sum(masuk_sql), 0)
                    - func.coalesce(func.sum(keluar_sql), 0)
                )
                .filter(*kriteria, KartuStok.id < riwayat[0].id)
                .scalar()
            )
            stok_berjalan = int(saldo or 0)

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

        if hal.aktif:
            masuk_sql, keluar_sql = _ekspresi_mutasi()
            total_masuk, total_keluar = (
                db.query(
                    func.coalesce(func.sum(masuk_sql), 0),
                    func.coalesce(func.sum(keluar_sql), 0),
                )
                .filter(*kriteria)
                .one()
            )
            payload = bungkus_halaman(result, total, hal.nomor, hal.ukuran)
            payload["ringkasan"] = {
                "masuk": int(total_masuk or 0),
                "keluar": int(total_keluar or 0),
            }
            return payload
        return result
    finally:
        db.close()


@router.get("/daftar-batch")
def get_daftar_batch(
    cari: str | None = Query(default=None, description="Cari nama obat atau nomor batch."),
    status_ed: str | None = Query(default=None, description="Filter kedaluwarsa: 'expired' atau 'near'."),
    status_opname: str | None = Query(default=None, description="Filter status opname: 'sudah' atau 'belum'."),
    hal: Halaman = Depends(parameter_halaman),
    _user=Depends(require_permission("stok_opname")),
):
    db = SessionLocal()
    try:
        hari_ini = date.today()
        batas_near = hari_ini + timedelta(days=90)
        awal_bulan = datetime(hari_ini.year, hari_ini.month, 1)

        # Status "sudah di-opname" bulan ini diambil dari audit log (sumber yang sama dengan
        # catat_log pada proses_stok_opname) supaya tidak perlu mengirim daftar id via URL.
        sub_sudah = (
            db.query(AuditLog.entitas_id)
            .filter(
                AuditLog.menu == "stok_opname",
                AuditLog.aksi == "UBAH",
                AuditLog.entitas == "inventory_batches",
                AuditLog.waktu >= awal_bulan,
                AuditLog.entitas_id.isnot(None),
            )
            .subquery()
        )
        sumber_sudah = select(sub_sudah.c.entitas_id)
        id_sudah = [
            int(baris[0])
            for baris in db.query(sub_sudah.c.entitas_id).distinct().all()
            if baris[0] is not None
        ]
        set_sudah = set(id_sudah)

        query = db.query(InventoryBatch, Medicine).join(
            Medicine, InventoryBatch.medicine_id == Medicine.id
        )
        if cari and cari.strip():
            pola = f"%{cari.strip()}%"
            query = query.filter(
                or_(Medicine.nama.like(pola), InventoryBatch.nomor_batch.like(pola))
            )

        status_kadaluarsa = (status_ed or "").strip().lower()
        if status_kadaluarsa == "expired":
            query = query.filter(
                InventoryBatch.tanggal_kedaluwarsa.isnot(None),
                InventoryBatch.tanggal_kedaluwarsa < hari_ini,
            )
        elif status_kadaluarsa == "near":
            query = query.filter(
                InventoryBatch.tanggal_kedaluwarsa.isnot(None),
                InventoryBatch.tanggal_kedaluwarsa >= hari_ini,
                InventoryBatch.tanggal_kedaluwarsa <= batas_near,
            )

        status_opname_bersih = (status_opname or "").strip().lower()
        if status_opname_bersih == "sudah":
            query = query.filter(InventoryBatch.id.in_(sumber_sudah))
        elif status_opname_bersih == "belum":
            query = query.filter(InventoryBatch.id.not_in(sumber_sudah))

        query = query.order_by(
            Medicine.nama.asc(),
            InventoryBatch.tanggal_kedaluwarsa.asc(),
            InventoryBatch.id.asc(),
        )
        total = query.with_entities(func.count(InventoryBatch.id)).scalar() or 0
        baris = query.offset(hal.offset).limit(hal.ukuran).all()

        hasil = [
            {
                "id": batch.id,
                "medicine_id": medicine.id,
                "nama_obat": medicine.nama,
                "medicine": {"nama": medicine.nama},
                "nomor_batch": batch.nomor_batch,
                "jumlah_stok": int(batch.jumlah_stok or 0),
                "harga_beli": int(batch.harga_beli or 0),
                "tanggal_kedaluwarsa": str(batch.tanggal_kedaluwarsa)
                if batch.tanggal_kedaluwarsa
                else None,
                "stok_minimum": int(medicine.stok_minimum or 5),
                "sudah_opname": batch.id in set_sudah,
            }
            for batch, medicine in baris
        ]

        total_batch = db.query(func.count(InventoryBatch.id)).scalar() or 0
        total_kritis = (
            db.query(func.count(InventoryBatch.id))
            .filter(
                InventoryBatch.tanggal_kedaluwarsa.isnot(None),
                InventoryBatch.tanggal_kedaluwarsa <= batas_near,
            )
            .scalar()
            or 0
        )
        sudah_dihitung = (
            db.query(func.count(InventoryBatch.id))
            .filter(InventoryBatch.id.in_(sumber_sudah))
            .scalar()
            or 0
        )

        payload = bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)
        payload["ringkasan"] = {
            "total": int(total_batch),
            "kritis": int(total_kritis),
            "sudah": int(sudah_dihitung),
            "belum": max(0, int(total_batch) - int(sudah_dihitung)),
        }
        payload["id_sudah_opname"] = id_sudah
        return payload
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