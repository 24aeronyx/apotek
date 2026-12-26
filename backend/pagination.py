"""Helper pagination server-side yang kompatibel dengan respons array lama.

Kontrak:
- Tanpa query `halaman`  -> endpoint mengembalikan array penuh seperti sebelumnya.
- Dengan query `halaman` -> endpoint mengembalikan envelope
  `{items, total, halaman, ukuran, total_halaman}`.
"""

from dataclasses import dataclass
from math import ceil
from typing import Any

from fastapi import Query

UKURAN_BAWAAN = 10
UKURAN_MAKS = 200
# Ukuran per halaman wajib kelipatan 10 (pilihan UI: 10/20/50/100).
KELIPATAN_UKURAN = 10
UKURAN_PILIHAN = (10, 20, 50, 100)


@dataclass(frozen=True)
class Halaman:
    """Parameter pagination hasil dependency `parameter_halaman`."""

    halaman: int | None
    ukuran: int

    @property
    def aktif(self) -> bool:
        return self.halaman is not None

    @property
    def nomor(self) -> int:
        return self.halaman or 1

    @property
    def offset(self) -> int:
        return (self.nomor - 1) * self.ukuran


def parameter_halaman(
    halaman: int | None = Query(
        default=None,
        ge=1,
        description="Nomor halaman (mulai 1). Kosongkan untuk respons array lama.",
    ),
    ukuran: int = Query(
        default=UKURAN_BAWAAN,
        ge=UKURAN_BAWAAN,
        multiple_of=KELIPATAN_UKURAN,
        le=UKURAN_MAKS,
        description="Jumlah baris per halaman (kelipatan 10: 10/20/50/100).",
    ),
) -> Halaman:
    return Halaman(halaman=halaman, ukuran=ukuran)


def bungkus_halaman(items: list[Any], total: int, halaman: int, ukuran: int) -> dict[str, Any]:
    total_data = int(total or 0)
    jumlah_halaman = max(1, ceil(total_data / ukuran)) if ukuran else 1
    return {
        "items": items,
        "total": total_data,
        "halaman": int(halaman),
        "ukuran": int(ukuran),
        "total_halaman": jumlah_halaman,
    }
