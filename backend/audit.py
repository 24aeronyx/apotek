"""Helper identitas pelaku & pencatatan log aktivitas (audit trail)."""

from typing import Optional

from backend.models import AuditLog, User


def label_aktor(user: Optional[User]) -> str:
    """Identitas pelaku: 'Nama (NIK)' bila NIK terisi, selain itu cukup nama/username."""
    if not user:
        return "Sistem"
    nama = (getattr(user, "nama", None) or getattr(user, "username", None) or "Sistem").strip()
    nik = (getattr(user, "nik", None) or "").strip()
    return f"{nama} ({nik})" if nik else nama


def potong_teks(teks: Optional[str], batas: int) -> Optional[str]:
    """Pangkas teks agar aman terhadap batas panjang kolom MySQL."""
    if teks is None:
        return None
    teks = str(teks)
    if len(teks) <= batas:
        return teks
    return teks[: max(0, batas - 1)] + "…"


def keterangan_beraktor(teks: Optional[str], user: Optional[User], batas: int = 255) -> str:
    """Tempelkan identitas pelaku di akhir keterangan kartu stok (aman dari Data too long)."""
    dasar = (teks or "").strip()
    aktor = label_aktor(user)
    gabungan = f"{dasar} - oleh {aktor}" if dasar else f"oleh {aktor}"
    return potong_teks(gabungan, batas) or ""


def catat_log(
    db,
    user: Optional[User],
    aksi: str,
    menu: str,
    entitas: Optional[str] = None,
    entitas_id: Optional[int] = None,
    detail: Optional[str] = None,
) -> None:
    """Tambahkan baris audit_log ke sesi db; commit mengikuti transaksi pemanggil."""
    db.add(
        AuditLog(
            user_id=getattr(user, "id", None),
            username=getattr(user, "username", None),
            nama=getattr(user, "nama", None) or getattr(user, "username", None),
            nik=getattr(user, "nik", None),
            aksi=potong_teks(aksi, 40),
            menu=potong_teks(menu, 40),
            entitas=potong_teks(entitas, 60),
            entitas_id=entitas_id,
            detail=potong_teks(detail, 500),
        )
    )
