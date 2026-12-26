import re
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import or_

from backend.audit import catat_log, label_aktor
from backend.database import SessionLocal
from backend.models import AuditLog, AuthSession, Role, User
from backend.pagination import Halaman, bungkus_halaman, parameter_halaman
from backend.permissions import (
    MENU_PERMISSIONS,
    normalisasi_permissions,
    permissions_efektif,
)
from backend.schemas import (
    LoginRequest,
    RegisterRequest,
    RoleCreate,
    RoleUpdate,
    UserCreate,
    UserUpdate,
)

router = APIRouter(tags=["User"])



def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ambil_token(authorization: str = Header(default="")) -> str:
    """Ambil token Bearer dari header Authorization."""
    if not authorization.lower().startswith("bearer "):
        return ""
    return authorization[7:].strip()


def get_current_user(token: str = Depends(ambil_token), db=Depends(get_db)) -> User:
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesi tidak ditemukan. Silakan login kembali.",
        )
    sesi = db.query(AuthSession).filter(AuthSession.token == token).first()
    if not sesi:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesi sudah berakhir. Silakan login kembali.",
        )
    user = db.query(User).filter(User.id == sesi.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Akun sesi tidak ditemukan. Silakan login kembali.",
        )
    return user


def require_permission(*required_perms: str):
    """Guard endpoint: lolos bila pengguna punya salah satu permission yang diminta."""

    def permission_checker(current_user: User = Depends(get_current_user)):
        perms = permissions_efektif(current_user)
        if not any(perms.get(key, False) for key in required_perms):
            daftar = ", ".join(required_perms)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Akses ditolak: Anda tidak memiliki izin untuk '{daftar}'",
            )
        return current_user

    return permission_checker


@router.post("/login")
def login_user(data: LoginRequest, db=Depends(get_db)):
    user = db.query(User).filter(User.username == data.username).first()
    if not user or user.password_hash != data.password:
        raise HTTPException(status_code=400, detail="Username atau password salah.")

    token = secrets.token_urlsafe(32)
    try:
        db.add(AuthSession(token=token, user_id=user.id))
        catat_log(db, user, "LOGIN", "manajemen_user", "users", user.id, f"Login berhasil: {label_aktor(user)}")
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))

    return {
        "message": "Login berhasil",
        "username": user.username,
        "nama": user.nama or user.username,
        "nik": user.nik,
        "role": user.role.nama_role if user.role else None,
        "permissions": permissions_efektif(user),
        "token": token,
    }


@router.post("/logout")
def logout_user(token: str = Depends(ambil_token), db=Depends(get_db)):
    if token:
        db.query(AuthSession).filter(AuthSession.token == token).delete()
        db.commit()
    return {"message": "Logout berhasil"}


@router.get("/me")
def profil_saya(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "username": current_user.username,
        "nama": current_user.nama or current_user.username,
        "nik": current_user.nik,
        "aktor": label_aktor(current_user),
        "role": current_user.role.nama_role if current_user.role else None,
        "role_id": current_user.role_id,
        "permissions": permissions_efektif(current_user),
    }


@router.get("/menu-akses")
def katalog_menu(_user: User = Depends(require_permission("manajemen_user"))):
    return {"menu": MENU_PERMISSIONS}

def _role_ke_dict(role: Role) -> dict:
    return {
        "id": role.id,
        "nama_role": role.nama_role,
        "deskripsi": role.deskripsi,
        "permissions": normalisasi_permissions(role.permissions),
        "jumlah_pengguna": len(role.pengguna),
    }


def _user_ke_dict(user: User) -> dict:
    perms = permissions_efektif(user)
    return {
        "id": user.id,
        "username": user.username,
        "nama": user.nama or user.username,
        "nik": user.nik,
        "aktor": label_aktor(user),
        "role_id": user.role_id,
        "role": user.role.nama_role if user.role else None,
        "permissions": perms,
        "sumber_akses": "role" if user.role else "langsung",
        "jumlah_akses": sum(1 for nilai in perms.values() if nilai),
    }


def _validasi_nama(nilai: str) -> str:
    nama = (nilai or "").strip()
    if not nama:
        raise HTTPException(status_code=422, detail="Nama lengkap wajib diisi.")
    if len(nama) > 100:
        raise HTTPException(status_code=422, detail="Nama maksimal 100 karakter.")
    return nama


def _validasi_nik(nilai: str, db, user_id: int | None = None) -> str:
    nik = re.sub(r"[\s.-]", "", nilai or "")
    if not re.fullmatch(r"\d{8,20}", nik):
        raise HTTPException(
            status_code=422,
            detail="NIK wajib berupa angka 8 sampai 20 digit.",
        )
    duplikat = db.query(User).filter(User.nik == nik).first()
    if duplikat and duplikat.id != user_id:
        raise HTTPException(
            status_code=400,
            detail=f"NIK '{nik}' sudah dipakai pengguna lain ({duplikat.username}).",
        )
    return nik


def _pastikan_admin_tersisa(db, user_id: int) -> None:
    """Cegah sistem kehilangan seluruh pengguna ber-role Admin."""
    admin = db.query(Role).filter(Role.nama_role == "Admin").first()
    if not admin:
        return
    admin_lain = db.query(User).filter(User.role_id == admin.id, User.id != user_id).count()
    if admin_lain == 0:
        raise HTTPException(
            status_code=400,
            detail="Harus tersisa minimal satu pengguna dengan role Admin.",
        )


@router.get("/roles")
def get_roles(db=Depends(get_db), _user: User = Depends(require_permission("manajemen_user"))):
    roles = db.query(Role).order_by(Role.id.asc()).all()
    return [_role_ke_dict(role) for role in roles]


@router.post("/roles", status_code=status.HTTP_201_CREATED)
def buat_role(
    data: RoleCreate,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        nama_role = (data.nama_role or "").strip()
        if not nama_role:
            raise HTTPException(status_code=422, detail="Nama role wajib diisi.")
        if db.query(Role).filter(Role.nama_role == nama_role).first():
            raise HTTPException(status_code=400, detail="Nama role sudah digunakan.")

        role = Role(
            nama_role=nama_role,
            deskripsi=data.deskripsi,
            permissions=normalisasi_permissions(data.permissions),
        )
        db.add(role)
        db.flush()
        catat_log(
            db,
            current_user,
            "BUAT",
            "manajemen_user",
            "roles",
            role.id,
            f"Membuat role '{nama_role}'",
        )
        db.commit()
        db.refresh(role)
        return {"message": f"Role '{nama_role}' berhasil dibuat.", "id": role.id}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/roles/{role_id}")
def perbarui_role(
    role_id: int,
    data: RoleUpdate,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        role = db.query(Role).filter(Role.id == role_id).first()
        if not role:
            raise HTTPException(status_code=404, detail="Role tidak ditemukan.")

        if data.nama_role is not None:
            nama_role = data.nama_role.strip()
            if not nama_role:
                raise HTTPException(status_code=422, detail="Nama role wajib diisi.")
            if role.nama_role == "Admin" and nama_role != "Admin":
                raise HTTPException(status_code=400, detail="Role Admin tidak dapat diganti namanya.")
            if nama_role != role.nama_role and db.query(Role).filter(Role.nama_role == nama_role).first():
                raise HTTPException(status_code=400, detail="Nama role sudah digunakan.")
            role.nama_role = nama_role

        if data.deskripsi is not None:
            role.deskripsi = data.deskripsi

        if data.permissions is not None:
            perms = normalisasi_permissions(data.permissions)
            if role.nama_role == "Admin":
                # Admin wajib tetap bisa mengelola user agar tidak terkunci dari sistem.
                perms["manajemen_user"] = True
            role.permissions = perms

        menu_aktif = [
            key for key, nilai in normalisasi_permissions(role.permissions).items() if nilai
        ]
        catat_log(
            db,
            current_user,
            "UBAH",
            "manajemen_user",
            "roles",
            role.id,
            f"Memperbarui role '{role.nama_role}' (menu: {', '.join(menu_aktif) or '-'})",
        )
        db.commit()
        db.refresh(role)
        return {"message": f"Role '{role.nama_role}' berhasil diperbarui."}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/roles/{role_id}")
def hapus_role(
    role_id: int,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        role = db.query(Role).filter(Role.id == role_id).first()
        if not role:
            raise HTTPException(status_code=404, detail="Role tidak ditemukan.")
        if role.nama_role == "Admin":
            raise HTTPException(status_code=400, detail="Role Admin tidak dapat dihapus.")
        if db.query(User).filter(User.role_id == role_id).first():
            raise HTTPException(
                status_code=400,
                detail="Role masih dipakai pengguna, pindahkan pengguna ke role lain terlebih dahulu.",
            )
        nama_role = role.nama_role
        catat_log(
            db,
            current_user,
            "HAPUS",
            "manajemen_user",
            "roles",
            role.id,
            f"Menghapus role '{nama_role}'",
        )
        db.delete(role)
        db.commit()
        return {"message": f"Role '{nama_role}' berhasil dihapus."}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/users")
def get_users(
    cari: str | None = Query(default=None, description="Cari nama, username, atau NIK."),
    hal: Halaman = Depends(parameter_halaman),
    db=Depends(get_db),
    _user: User = Depends(require_permission("manajemen_user")),
):
    query = db.query(User)
    if cari and cari.strip():
        pola = f"%{cari.strip()}%"
        query = query.filter(
            or_(User.nama.like(pola), User.username.like(pola), User.nik.like(pola))
        )
    query = query.order_by(User.id.asc())

    if not hal.aktif:
        return [_user_ke_dict(user) for user in query.all()]

    total = query.count()
    users = query.offset(hal.offset).limit(hal.ukuran).all()
    hasil = [_user_ke_dict(user) for user in users]
    return bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)


@router.post("/users", status_code=status.HTTP_201_CREATED)
def buat_pengguna(
    data: UserCreate,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        username = (data.username or "").strip()
        if not username:
            raise HTTPException(status_code=422, detail="Username wajib diisi.")
        if db.query(User).filter(User.username == username).first():
            raise HTTPException(status_code=400, detail="Username sudah digunakan, pilih nama lain.")

        nama = _validasi_nama(data.nama)
        nik = _validasi_nik(data.nik, db)

        role_id = data.role_id
        if role_id is not None:
            role = db.query(Role).filter(Role.id == role_id).first()
            if not role:
                raise HTTPException(status_code=404, detail="Role tidak ditemukan.")
            role_id = role.id

        user_baru = User(
            username=username,
            nama=nama,
            nik=nik,
            password_hash=data.password,
            permissions=normalisasi_permissions(data.permissions),
            role_id=role_id,
        )
        db.add(user_baru)
        db.flush()
        catat_log(
            db,
            current_user,
            "BUAT",
            "manajemen_user",
            "users",
            user_baru.id,
            f"Membuat pengguna '{username}' - {nama} (NIK {nik})",
        )
        db.commit()
        db.refresh(user_baru)
        return {"message": f"Sukses! User '{username}' berhasil dibuat.", "id": user_baru.id}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/users/{user_id}")
def perbarui_pengguna(
    user_id: int,
    data: UserUpdate,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")

        if data.username is not None:
            username = data.username.strip()
            if not username:
                raise HTTPException(status_code=422, detail="Username wajib diisi.")
            if username != user.username and db.query(User).filter(User.username == username).first():
                raise HTTPException(status_code=400, detail="Username sudah digunakan, pilih nama lain.")
            user.username = username

        if data.nama is not None:
            user.nama = _validasi_nama(data.nama)

        if data.nik is not None and data.nik.strip() != (user.nik or ""):
            user.nik = _validasi_nik(data.nik, db, user.id)

        if data.password:
            user.password_hash = data.password

        if "role_id" in data.model_fields_set:
            if data.role_id is None:
                _pastikan_admin_tersisa(db, user.id)
                user.role_id = None
            else:
                role = db.query(Role).filter(Role.id == data.role_id).first()
                if not role:
                    raise HTTPException(status_code=404, detail="Role tidak ditemukan.")
                if role.nama_role != "Admin":
                    _pastikan_admin_tersisa(db, user.id)
                user.role_id = role.id

        if data.permissions is not None:
            user.permissions = normalisasi_permissions(data.permissions)

        catat_log(
            db,
            current_user,
            "UBAH",
            "manajemen_user",
            "users",
            user.id,
            f"Memperbarui pengguna '{user.username}' - {user.nama or user.username}"
            + (f" (NIK {user.nik})" if user.nik else ""),
        )
        db.commit()
        db.refresh(user)
        return {"message": f"Data pengguna '{user.username}' berhasil diperbarui."}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/users/{user_id}")
def hapus_pengguna(
    user_id: int,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")
        if user.id == current_user.id:
            raise HTTPException(status_code=400, detail="Tidak dapat menghapus akun yang sedang digunakan.")
        if user.id == 1:
            raise HTTPException(status_code=400, detail="Akun admin utama tidak dapat dihapus.")
        _pastikan_admin_tersisa(db, user.id)

        nama_user = user.username
        catat_log(
            db,
            current_user,
            "HAPUS",
            "manajemen_user",
            "users",
            user.id,
            f"Menghapus pengguna '{nama_user}' - {label_aktor(user)}",
        )
        db.query(AuthSession).filter(AuthSession.user_id == user.id).delete()
        db.delete(user)
        db.commit()
        return {"message": f"User '{nama_user}' berhasil dihapus."}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


def _log_ke_dict(item: AuditLog) -> dict:
    return {
        "id": item.id,
        "waktu": item.waktu.strftime("%Y-%m-%d %H:%M:%S") if item.waktu else None,
        "user_id": item.user_id,
        "username": item.username,
        "nama": item.nama,
        "nik": item.nik,
        "aktor": f"{item.nama} ({item.nik})" if item.nama and item.nik else (item.nama or item.username or "-"),
        "aksi": item.aksi,
        "menu": item.menu,
        "entitas": item.entitas,
        "entitas_id": item.entitas_id,
        "detail": item.detail,
    }


@router.get("/audit-log")
def get_audit_log(
    menu: str | None = None,
    aksi: str | None = None,
    cari: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    hal: Halaman = Depends(parameter_halaman),
    db=Depends(get_db),
    _user: User = Depends(require_permission("manajemen_user")),
):
    query = db.query(AuditLog)
    if menu:
        query = query.filter(AuditLog.menu == menu.strip())
    if aksi:
        query = query.filter(AuditLog.aksi == aksi.strip())
    if cari:
        pola = f"%{cari.strip()}%"
        query = query.filter(
            (AuditLog.nama.like(pola))
            | (AuditLog.username.like(pola))
            | (AuditLog.nik.like(pola))
            | (AuditLog.detail.like(pola))
        )
    query = query.order_by(AuditLog.waktu.desc(), AuditLog.id.desc())

    if not hal.aktif:
        return [_log_ke_dict(item) for item in query.limit(limit).all()]

    total = query.count()
    baris = query.offset(hal.offset).limit(hal.ukuran).all()
    hasil = [_log_ke_dict(item) for item in baris]
    return bungkus_halaman(hasil, total, hal.nomor, hal.ukuran)


@router.post("/register-user", status_code=status.HTTP_201_CREATED)
def buat_user_baru(
    data: RegisterRequest,
    db=Depends(get_db),
    current_user: User = Depends(require_permission("manajemen_user")),
):
    """Endpoint lama, dipertahankan agar kompatibel dengan pemanggil sebelumnya."""
    try:
        user_ada = db.query(User).filter(User.username == data.username).first()
        if user_ada:
            raise HTTPException(status_code=400, detail="Username sudah digunakan, pilih nama lain.")

        user_baru = User(
            username=data.username,
            nama=data.username,
            password_hash=data.password,
            permissions=normalisasi_permissions(data.permissions),
        )
        db.add(user_baru)
        db.flush()
        catat_log(
            db,
            current_user,
            "BUAT",
            "manajemen_user",
            "users",
            user_baru.id,
            f"Membuat pengguna '{data.username}' via endpoint lama",
        )
        db.commit()
        db.refresh(user_baru)
        return {"message": f"Sukses! User '{data.username}' berhasil dibuat.", "id": user_baru.id}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))