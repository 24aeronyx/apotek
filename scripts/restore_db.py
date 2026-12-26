"""CLI restore database dari file .sql di folder backup.

Contoh:
    python scripts/restore_db.py apotek_db_20261226-1630.sql
    python scripts/restore_db.py apotek_db_20261226-1630.sql --database apotek_db_uji --konfirmasi
"""

import argparse
import json
import sys
from pathlib import Path

AKAR_PROYEK = Path(__file__).resolve().parent.parent
if str(AKAR_PROYEK) not in sys.path:
    sys.path.insert(0, str(AKAR_PROYEK))

from backend.layanan_backup import pulihkan_backup  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Restore database apotek dari file backup .sql")
    parser.add_argument("berkas", help="Nama file backup (contoh: apotek_db_20261226-1630.sql)")
    parser.add_argument(
        "--database",
        default=None,
        help="Nama database tujuan (default: database aplikasi). Gunakan DB uji untuk latihan.",
    )
    parser.add_argument(
        "--konfirmasi",
        action="store_true",
        help="Wajib disertakan agar restore benar-benar dijalankan (mencegah salah tekan).",
    )
    args = parser.parse_args()

    if not args.konfirmasi:
        print(
            "Restore dibatalkan. Tambahkan --konfirmasi bila memang yakin ingin menimpa isi database.",
            file=sys.stderr,
        )
        return 1

    try:
        hasil = pulihkan_backup(args.berkas, args.database)
    except Exception as e:
        print(f"RESTORE GAGAL: {e}", file=sys.stderr)
        return 1

    print(json.dumps(hasil, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
