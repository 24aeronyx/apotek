# Apotek Context & Efficiency
- Stack: Python 3.15.2 | FastAPI 0.166.0 | Pydantic 2.14.4 (v2) | Uvicorn 0.56.0 | SQLAlchemy 2.1.10 (v2) | Vanilla HTML/CSS/JS.
- DB: MySQL (`pymysql`, `apotek_db`).
- Run command: dijalankan dari folder `backend/` (`python -m uvicorn main:app --reload`) — jangan ubah pola import relative tanpa diminta.
- Roadmap sudah ada di rules ini; jangan buka ulang file roadmap/docs atau scan `backend/static`, `__pycache__`, `.venv`, atau folder lain yang tidak disebut.
- Jawab singkat dalam Bahasa Indonesia. Edit hanya fungsi/baris target; jangan tulis ulang seluruh file besar.

# Environment Rules (Anti-Warning)
- Pydantic v2 ONLY: pakai `model_config = ConfigDict(from_attributes=True)` (bukan `class Config: orm_mode = True`), `.model_dump()` (bukan `.dict()`), dan `.model_validate()` (bukan `.from_orm()`).
- SQLAlchemy v2 style: hindari API deprecated v1, pastikan tidak ada import atau variabel tak terpakai.
- FastAPI: gunakan `lifespan` (bukan `@app.on_event`), type hints bersih, dan `HTTPException` untuk error eksplisit.
- Frontend (`frontend/app.js` & `js/`): pertahankan gaya penamaan fungsi yang ada (seperti `bukaRiwayat`), cek `response.ok` sebelum `.json()`, guard elemen DOM null, hindari `innerHTML` dengan input mentah yang belum di-escape.