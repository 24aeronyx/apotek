import json
from fastapi import APIRouter, Depends, HTTPException, status

from backend.database import SessionLocal
from backend.models import User
from backend.schemas import LoginRequest, RegisterRequest

router = APIRouter(tags=["User"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(db=Depends(get_db)):
    user = db.query(User).filter(User.id == 1).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User ID 1 tidak ditemukan. Silakan jalankan init-admin terlebih dahulu.",
        )
    return user


def require_permission(required_perm: str):
    def permission_checker(current_user: User = Depends(get_current_user)):
        perms = current_user.permissions
        if isinstance(perms, str):
            try:
                perms = json.loads(perms)
            except Exception:
                perms = {}
        if not isinstance(perms, dict) or not perms.get(required_perm, False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Akses ditolak: Anda tidak memiliki izin untuk '{required_perm}'",
            )
        return current_user

    return permission_checker


@router.post("/login")
def login_user(data: LoginRequest, db=Depends(get_db)):
    user = db.query(User).filter(User.username == data.username).first()
    if not user or user.password_hash != data.password:
        raise HTTPException(status_code=400, detail="Username atau password salah.")

    return {
        "message": "Login berhasil",
        "username": user.username,
        "permissions": user.permissions,
    }


@router.post("/register-user", status_code=status.HTTP_201_CREATED)
def buat_user_baru(data: RegisterRequest, db=Depends(get_db)):
    try:
        user_ada = db.query(User).filter(User.username == data.username).first()
        if user_ada:
            raise HTTPException(
                status_code=400,
                detail="Username sudah digunakan, pilih nama lain.",
            )

        user_baru = User(
            username=data.username,
            password_hash=data.password,
            permissions=data.permissions,
        )
        db.add(user_baru)
        db.commit()
        db.refresh(user_baru)

        return {
            "message": f"Sukses! User '{data.username}' berhasil dibuat.",
            "id": user_baru.id,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))