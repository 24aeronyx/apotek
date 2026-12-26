import json
from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    TypeDecorator,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


# Kelas kustom untuk menyimpan dict permission sebagai JSON di MySQL lama
class JSONEncodedDict(TypeDecorator):
    impl = Text

    def process_bind_param(self, value, dialect):
        if value is not None:
            return json.dumps(value)
        return "{}"

    def process_result_value(self, value, dialect):
        if value:
            try:
                parsed = json.loads(value)
                return parsed if isinstance(parsed, dict) else {}
            except (ValueError, TypeError):
                return {}
        return {}


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    nama_role = Column(String(50), unique=True, index=True)
    deskripsi = Column(String(255), nullable=True)
    permissions = Column(JSONEncodedDict, default=lambda: {})
    dibuat_pada = Column(DateTime, default=datetime.now)

    pengguna = relationship("User", back_populates="role")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True)
    nama = Column(String(100), nullable=True)
    nik = Column(String(30), unique=True, nullable=True)
    password_hash = Column(String(255))
    permissions = Column(JSONEncodedDict, default=lambda: {})
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    role = relationship("Role", back_populates="pengguna")


class AuthSession(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(128), unique=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True)
    dibuat_pada = Column(DateTime, default=datetime.now)


class AuditLog(Base):
    """Jejak aktivitas pengguna: siapa (nama + NIK) melakukan apa di menu mana."""

    __tablename__ = "audit_log"

    id = Column(Integer, primary_key=True, index=True)
    waktu = Column(DateTime, default=datetime.now, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    username = Column(String(50), nullable=True)
    nama = Column(String(100), nullable=True)
    nik = Column(String(30), nullable=True)
    aksi = Column(String(40), nullable=True)
    menu = Column(String(40), nullable=True)
    entitas = Column(String(60), nullable=True)
    entitas_id = Column(Integer, nullable=True)
    detail = Column(Text, nullable=True)


class Medicine(Base):
    __tablename__ = "medicines"

    id = Column(Integer, primary_key=True, index=True)
    nama = Column(String(100), unique=True, index=True)
    kategori = Column(String(50), default="Umum")
    harga_jual = Column(Integer, default=0)
    gambar = Column(String(255), nullable=True)
    stok_minimum = Column(Integer, default=5)
    is_active = Column(Boolean, default=True)

    batches = relationship("InventoryBatch", back_populates="medicine")


class InventoryBatch(Base):
    __tablename__ = "inventory_batches"

    id = Column(Integer, primary_key=True, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id"))
    nomor_batch = Column(String(100), nullable=True)
    jumlah_stok = Column(Integer, default=0)
    harga_beli = Column(Integer, default=0)
    tanggal_kedaluwarsa = Column(Date)

    medicine = relationship("Medicine", back_populates="batches")


class Sale(Base):
    __tablename__ = "sales"

    id = Column(Integer, primary_key=True, index=True)
    kasir = Column(String(120))
    total_item = Column(Integer)
    grand_total = Column(Integer, default=0)
    total_laba = Column(Integer, default=0)
    waktu_transaksi = Column(DateTime, default=datetime.now)

    items = relationship("SaleItem", back_populates="sale")


class SaleItem(Base):
    __tablename__ = "sale_items"

    id = Column(Integer, primary_key=True, index=True)
    sale_id = Column(Integer, ForeignKey("sales.id"))
    medicine_id = Column(Integer, ForeignKey("medicines.id"))
    jumlah = Column(Integer)
    harga_jual = Column(Integer, default=0)
    harga_beli = Column(Integer, default=0)
    subtotal = Column(Integer, default=0)

    sale = relationship("Sale", back_populates="items")
    medicine = relationship("Medicine")


class KartuStok(Base):
    __tablename__ = "kartu_stok"

    id = Column(Integer, primary_key=True, index=True)
    obat_id = Column(Integer, ForeignKey("medicines.id"))
    tanggal = Column(DateTime, default=datetime.now)
    jenis_transaksi = Column(String(255))
    jumlah = Column(Integer)
    stok_sisa = Column(Integer)
    keterangan = Column(String(255), nullable=True)

    medicine = relationship("Medicine")


# --- SUPPLIER & PEMBELIAN (FAKTUR MASUK) ---

class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    nama_supplier = Column(String(100), unique=True, index=True)
    kontak = Column(String(50), nullable=True)
    telepon = Column(String(20), nullable=True)
    alamat = Column(Text, nullable=True)

    purchases = relationship("Purchase", back_populates="supplier")


class Purchase(Base):
    __tablename__ = "purchases"

    id = Column(Integer, primary_key=True, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"))
    nomor_faktur = Column(String(100), unique=True)

    tanggal_faktur = Column(Date, nullable=True)
    tanggal_jatuh_tempo = Column(Date, nullable=True)
    tanggal_pembelian = Column(DateTime, default=datetime.now)
    diskon_persen = Column(Integer, default=0)
    diskon_nominal = Column(Integer, default=0)
    termasuk_ppn = Column(Boolean, default=False)

    total_pembayaran = Column(Integer, default=0)
    user_pembuat = Column(String(120), nullable=True)

    supplier = relationship("Supplier", back_populates="purchases")
    items = relationship(
        "PurchaseItem", back_populates="purchase", cascade="all, delete-orphan"
    )


class PurchaseItem(Base):
    __tablename__ = "purchase_items"

    id = Column(Integer, primary_key=True, index=True)
    purchase_id = Column(Integer, ForeignKey("purchases.id"))
    medicine_id = Column(Integer, ForeignKey("medicines.id"))
    nomor_batch = Column(String(100))
    jumlah = Column(Integer)
    harga_beli_satuan = Column(Integer)
    tanggal_kedaluwarsa = Column(Date)
    subtotal = Column(Integer)

    purchase = relationship("Purchase", back_populates="items")
    medicine = relationship("Medicine")


# --- RETUR PENJUALAN ---

class ReturPenjualan(Base):
    __tablename__ = "retur_penjualan"

    id = Column(Integer, primary_key=True, index=True)
    nomor_faktur_penjualan = Column(String(255), index=True)
    tanggal_retur = Column(DateTime, default=datetime.now)
    alasan = Column(String(255))
    user_penerima = Column(String(255))

    items = relationship(
        "ItemReturPenjualan", back_populates="retur", cascade="all, delete-orphan"
    )


class ItemReturPenjualan(Base):
    __tablename__ = "item_retur_penjualan"

    id = Column(Integer, primary_key=True, index=True)
    retur_id = Column(Integer, ForeignKey("retur_penjualan.id"))
    medicine_id = Column(Integer, ForeignKey("medicines.id"))
    jumlah = Column(Integer)
    kondisi = Column(String(255))

    retur = relationship("ReturPenjualan", back_populates="items")
    medicine = relationship("Medicine")