"""Бизнес-логика регистрации и сессий.

Здесь связываются модели, криптографические функции и транзакции SQLAlchemy; HTTP-маршруты вызывают этот слой.
"""

from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token, hash_password, hash_refresh_token, verify_password
from app.models.refresh_session import RefreshSession
from app.models.user import User
from app.models.organization import Organization
from app.schemas.auth import ChangePasswordRequest, LoginRequest, RegisterRequest


def register(db: Session, data: RegisterRequest) -> tuple[User, str, str]:
    """Создаёт аккаунт, переносит подходящие старые организации и открывает сессию."""
    user = User(full_name=data.full_name, email=str(data.email).lower(), password_hash=hash_password(data.password))
    db.add(user)
    try:
        # flush получает user.id внутри транзакции, чтобы привязать старые организации и сессию.
        db.flush()
        # Attach pre-auth workspaces that already recorded this exact owner email.
        db.execute(
            update(Organization)
            .where(Organization.owner_user_id.is_(None), Organization.owner_email == user.email)
            .values(owner_user_id=user.id)
        )
        access_token, refresh_token = create_session(db, user)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Аккаунт с такой почтой уже существует") from error
    db.refresh(user)
    return user, access_token, refresh_token


def login(db: Session, data: LoginRequest) -> tuple[User, str, str]:
    """Находит активный аккаунт, проверяет пароль и создаёт пару токенов."""
    user = db.scalar(select(User).where(User.email == str(data.email).lower()).with_for_update())
    if user is None or not user.is_active or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверная почта или пароль", headers={"WWW-Authenticate": "Bearer"})
    access_token, refresh_token = create_session(db, user)
    db.commit()
    return user, access_token, refresh_token


def create_session(db: Session, user: User) -> tuple[str, str]:
    """Создаёт access JWT и записывает в БД только хеш нового refresh token."""
    raw_refresh = create_refresh_token()
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)
    db.add(RefreshSession(user_id=user.id, token_hash=hash_refresh_token(raw_refresh), expires_at=expires_at))
    return create_access_token(user.id, user.auth_version), raw_refresh


def _utc(value: datetime) -> datetime:
    """Нормализует дату истечения сессии для сравнения с текущим временем UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def refresh(db: Session, raw_token: str | None) -> tuple[User, str, str]:
    """Проверяет refresh token, отзывает старую сессию и выпускает новую пару токенов."""
    if not raw_token:
        raise invalid_refresh()
    token_hash = hash_refresh_token(raw_token)
    user_id = db.scalar(select(RefreshSession.user_id).where(RefreshSession.token_hash == token_hash))
    if user_id is None:
        raise invalid_refresh()
    # Смена пароля и обновление сессии блокируют аккаунт до изменения сессий.
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    session = db.scalar(
        select(RefreshSession)
        .where(RefreshSession.token_hash == token_hash)
        .with_for_update()
    )
    now = datetime.now(timezone.utc)
    if session is None or session.revoked_at is not None or _utc(session.expires_at) <= now:
        raise invalid_refresh()
    if user is None or not user.is_active:
        session.revoked_at = now
        db.commit()
        raise invalid_refresh()
    # Refresh token одноразовый: ротация не позволяет повторно использовать прежнее значение.
    session.revoked_at = now
    new_access, new_refresh = create_session(db, user)
    db.commit()
    return user, new_access, new_refresh


def create_employee_account(db: Session, name: str, email: str) -> tuple[User, str]:
    password = token_urlsafe(18)
    user = User(full_name=name[:100], email=email, password_hash=hash_password(password), must_change_password=True)
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Аккаунт с этой почтой уже появился. Повторите сохранение карточки") from error
    return user, password


def change_password(db: Session, user: User, body: ChangePasswordRequest) -> tuple[User, str, str]:
    locked = db.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    if locked is None or not locked.is_active or not verify_password(body.current_password, locked.password_hash):
        raise HTTPException(422, "Текущий пароль введён неверно")
    if body.current_password == body.new_password or not body.new_password.strip():
        raise HTTPException(422, "Введите новый пароль, который отличается от текущего")
    locked.password_hash = hash_password(body.new_password)
    locked.must_change_password = False
    locked.auth_version += 1
    db.execute(update(RefreshSession)
               .where(RefreshSession.user_id == locked.id, RefreshSession.revoked_at.is_(None))
               .values(revoked_at=datetime.now(timezone.utc)))
    access, refresh = create_session(db, locked)
    db.commit()
    return locked, access, refresh


def revoke(db: Session, raw_token: str | None) -> None:
    """Отзывает сессию по хешу cookie; повторный вызов безопасен."""
    if not raw_token:
        return
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.token_hash == hash_refresh_token(raw_token), RefreshSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()


def invalid_refresh() -> HTTPException:
    """Единый HTTP-ответ для отсутствующего, истёкшего или отозванного refresh token."""
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Сессия истекла. Войдите снова.", headers={"WWW-Authenticate": "Bearer"})
