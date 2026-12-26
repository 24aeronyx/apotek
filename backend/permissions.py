"""Katalog menu sidebar & helper resolusi hak akses pengguna."""

import json
from typing import Any, Dict

# key permission -> metadata menu (dipakai backend & frontend)
MENU_PERMISSIONS: Dict[str, Dict[str, str]] = {
    "kasir": {
        "label": "Kasir Utama",
        "grup": "Transaksi",
        "path": "/pages/kasir.html",
    },
    "retur": {
        "label": "Return Penjualan",
        "grup": "Transaksi",
        "path": "/pages/retur.html",
    },
    "master_obat": {
        "label": "Master Obat",
        "grup": "Persediaan",
        "path": "/pages/master_obat.html",
    },
    "stok_opname": {
        "label": "Stok Opname & ED",
        "grup": "Persediaan",
        "path": "/pages/stok_opname.html",
    },
    "pembelian": {
        "label": "Input Stok (Faktur)",
        "grup": "Persediaan",
        "path": "/pages/pembelian.html",
    },
    "daftar_faktur": {
        "label": "Daftar Faktur Masuk",
        "grup": "Persediaan",
        "path": "/pages/daftar_faktur.html",
    },
    "supplier": {
        "label": "Data Supplier",
        "grup": "Mitra",
        "path": "/pages/supplier.html",
    },
    "dashboard": {
        "label": "Dashboard & Keuangan",
        "grup": "Analitik & Laporan",
        "path": "/pages/dashboard.html",
    },
    "kartu_stok": {
        "label": "Kartu Stok Harian",
        "grup": "Analitik & Laporan",
        "path": "/pages/kartu_stok.html",
    },
    "manajemen_user": {
        "label": "Manajemen User",
        "grup": "Pengaturan",
        "path": "/pages/manajemen_user.html",
    },
}

# Kompatibilitas key lama (sebelum sistem role) -> key menu baru
ALIAS_PERMISSION: Dict[str, str] = {
    "akses_kasir": "kasir",
    "akses_stok": "master_obat",
    "akses_laporan": "dashboard",
}


def _preset(*diizinkan: str) -> Dict[str, bool]:
    return {key: key in diizinkan for key in MENU_PERMISSIONS}


ROLE_BAWAAN: Dict[str, Dict[str, bool]] = {
    "Admin": _preset(*MENU_PERMISSIONS.keys()),
    "Apoteker": _preset(
        "retur",
        "master_obat",
        "stok_opname",
        "pembelian",
        "daftar_faktur",
        "supplier",
        "dashboard",
        "kartu_stok",
    ),
    "Kasir": _preset("kasir", "retur"),
}

DESKRIPSI_ROLE_BAWAAN: Dict[str, str] = {
    "Admin": "Akses penuh ke seluruh menu termasuk manajemen user.",
    "Apoteker": "Mengelola persediaan, pembelian, supplier, dan laporan.",
    "Kasir": "Hanya melayani transaksi penjualan dan retur.",
}


def normalisasi_permissions(raw: Any) -> Dict[str, bool]:
    """Ubah dict permission (boleh key lama) menjadi lengkap sesuai katalog menu."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (ValueError, TypeError):
            raw = {}
    if not isinstance(raw, dict):
        raw = {}

    data = dict(raw)
    for key_lama, key_baru in ALIAS_PERMISSION.items():
        if key_lama in data and key_baru not in data:
            data[key_baru] = data[key_lama]

    return {key: bool(data.get(key, False)) for key in MENU_PERMISSIONS}


def permissions_efektif(user: Any) -> Dict[str, bool]:
    """Permission efektif: dari role bila ada, fallback ke kolom permissions lama."""
    role = getattr(user, "role", None)
    if role is not None:
        return normalisasi_permissions(role.permissions)
    return normalisasi_permissions(getattr(user, "permissions", None))