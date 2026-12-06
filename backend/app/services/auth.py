from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token, hash_password, hash_refresh_token, verify_password
from app.models.refresh_session import RefreshSession
from app.models.user import User
from app.models.organization import Organization
from app.schemas.auth import LoginRequest, RegisterRequest


def register(db: Session, data: RegisterRequest) -> tuple[User, str, str]:
    user = User(full_name=data.full_name, email=str(data.email).lower(), password_hash=hash_password(data.password))
    db.add(user)
    try:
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
    user = db.scalar(select(User).where(User.email == str(data.email).lower()))
    if user is None or not user.is_active or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверная почта или пароль", headers={"WWW-Authenticate": "Bearer"})
    access_token, refresh_token = create_session(db, user)
    db.commit()
    return user, access_token, refresh_token


def create_session(db: Session, user: User) -> tuple[str, str]:
    raw_refresh = create_refresh_token()
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)
    db.add(RefreshSession(user_id=user.id, token_hash=hash_refresh_token(raw_refresh), expires_at=expires_at))
    return create_access_token(user.id), raw_refresh


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def refresh(db: Session, raw_token: str | None) -> tuple[User, str, str]:
    if not raw_token:
        raise invalid_refresh()
    session = db.scalar(
        select(RefreshSession)
        .where(RefreshSession.token_hash == hash_refresh_token(raw_token))
        .with_for_update()
    )
    now = datetime.now(timezone.utc)
    if session is None or session.revoked_at is not None or _utc(session.expires_at) <= now:
        raise invalid_refresh()
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        session.revoked_at = now
        db.commit()
        raise invalid_refresh()
    session.revoked_at = now
    new_access, new_refresh = create_session(db, user)
    db.commit()
    return user, new_access, new_refresh


def revoke(db: Session, raw_token: str | None) -> None:
    if not raw_token:
        return
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.token_hash == hash_refresh_token(raw_token), RefreshSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()


def invalid_refresh() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Сессия истекла. Войдите снова.", headers={"WWW-Authenticate": "Bearer"})
