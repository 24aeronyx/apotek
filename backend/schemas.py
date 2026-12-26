from datetime import date
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class ItemKeranjang(BaseModel):
    id_obat: int
    jumlah: int = Field(..., gt=0)


class TransaksiKasir(BaseModel):
    kasir: str
    keranjang: List[ItemKeranjang]


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    password: str
    permissions: Dict[str, bool] = Field(
        default_factory=lambda: {
            "akses_kasir": True,
            "akses_stok": False,
            "akses_laporan": False,
        }
    )


class MedicineCreate(BaseModel):
    nama: str
    kategori: str = "Umum"
    harga_jual: float = Field(..., ge=0)
    gambar: Optional[str] = None
    stok_minimum: int = Field(default=5, ge=0)
    is_active: bool = True


class MedicineUpdate(BaseModel):
    nama: Optional[str] = None
    kategori: Optional[str] = None
    harga_jual: Optional[float] = Field(default=None, ge=0)
    gambar: Optional[str] = None
    stok_minimum: Optional[int] = Field(default=None, ge=0)
    is_active: Optional[bool] = None


class PembelianCreate(BaseModel):
    medicine_id: int
    nomor_batch: str
    jumlah_stok: int = Field(..., gt=0)
    harga_beli: float = Field(..., ge=0)
    tanggal_kedaluwarsa: date


class ItemBeliSchema(BaseModel):
    medicine_id: int
    nomor_batch: str
    jumlah: int = Field(..., gt=0)
    harga_beli_satuan: int = Field(..., ge=0)
    tanggal_kedaluwarsa: date  # Format JSON: "YYYY-MM-DD"


class PembelianRequest(BaseModel):
    supplier_id: int
    nomor_faktur: str
    tanggal_faktur: date
    tanggal_jatuh_tempo: Optional[date] = None
    diskon_nominal: Optional[float] = Field(default=0.0, ge=0)
    termasuk_ppn: Optional[bool] = False
    user_pembuat: Optional[str] = None
    items: List[ItemBeliSchema]


class SupplierCreate(BaseModel):
    nama_supplier: str
    kontak: Optional[str] = None
    telepon: Optional[str] = None
    alamat: Optional[str] = None


class ItemReturSchema(BaseModel):
    medicine_id: int
    jumlah: int = Field(..., gt=0)
    kondisi: str  # "layak" atau "rusak"
    nomor_batch: Optional[str] = None


class ReturPenjualanCreate(BaseModel):
    nomor_faktur_penjualan: str
    alasan: str
    user_penerima: str
    items: List[ItemReturSchema]


class RoleCreate(BaseModel):
    nama_role: str
    deskripsi: Optional[str] = None
    permissions: Dict[str, bool] = Field(default_factory=dict)


class RoleUpdate(BaseModel):
    nama_role: Optional[str] = None
    deskripsi: Optional[str] = None
    permissions: Optional[Dict[str, bool]] = None


class UserCreate(BaseModel):
    username: str
    nama: str
    nik: str
    password: str = Field(..., min_length=3)
    role_id: Optional[int] = None
    permissions: Dict[str, bool] = Field(default_factory=dict)


class UserUpdate(BaseModel):
    username: Optional[str] = None
    nama: Optional[str] = None
    nik: Optional[str] = None
    password: Optional[str] = Field(default=None, min_length=3)
    role_id: Optional[int] = None
    permissions: Optional[Dict[str, bool]] = None
