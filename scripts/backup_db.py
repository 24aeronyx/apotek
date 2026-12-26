"""CLI backup database manual (bisa dipanggil Task Scheduler / .bat).

Contoh:
    python scripts/backup_db.py
"""

import json
import sys
from pathlib import Path

AKAR_PROYEK = Path(__file__).resolve().parent.parent
if str(AKAR_PROYEK) not in sys.path:
    sys.path.insert(0, str(AKAR_PROYEK))

from backend.layanan_backup import jalankan_backup  # noqa: E402


def main() -> int:
    try:
        hasil = jalankan_backup("cli")
    except Exception as e:
        print(f"BACKUP GAGAL: {e}", file=sys.stderr)
        return 1
    print(json.dumps(hasil, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
