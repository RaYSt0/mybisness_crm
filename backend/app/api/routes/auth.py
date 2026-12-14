"""HTTP-маршруты авторизации.

Маршрут принимает/возвращает HTTP-данные, а правила регистрации и токенов делегирует сервису auth.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import AuthenticatedUser
from app.core.config import settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import ChangePasswordRequest, LoginRequest, RegisterRequest, TokenResponse, UserRead
from app.services import auth as service

# Все URL этого роутера получают общий префикс /api/v1 в main.py.
router = APIRouter(prefix="/auth", tags=["authentication"])
DbSession = Annotated[Session, Depends(get_db)]


def _set_refresh_cookie(response: Response, token: str) -> None:
    """Устанавливает refresh token в HttpOnly cookie с ограниченным сроком и путём."""
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=settings.refresh_token_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite="lax",
        path=f"{settings.api_v1_prefix}/auth",
    )


def _token_response(user: User, access_token: str) -> TokenResponse:
    """Собирает безопасный JSON-ответ; refresh token остаётся только в cookie."""
    return TokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_minutes * 60,
        user=UserRead.model_validate(user),
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED, summary="Создать аккаунт")
def register(data: RegisterRequest, response: Response, db: DbSession) -> TokenResponse:
    """POST /register: валидирует DTO через схему, создаёт аккаунт и возвращает токены."""
    user, access_token, refresh_token = service.register(db, data)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.post("/login", response_model=TokenResponse, summary="Войти в аккаунт")
def login(data: LoginRequest, response: Response, db: DbSession) -> TokenResponse:
    """POST /login: проверяет учётные данные и устанавливает cookie сессии."""
    user, access_token, refresh_token = service.login(db, data)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.post("/refresh", response_model=TokenResponse, summary="Обновить access token")
def refresh(request: Request, response: Response, db: DbSession) -> TokenResponse:
    """POST /refresh: берёт cookie, ротирует сессию и выдаёт новый access token."""
    raw_token = request.cookies.get(settings.refresh_cookie_name)
    user, access_token, refresh_token = service.refresh(db, raw_token)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.get("/me", response_model=UserRead, summary="Получить текущего пользователя")
def current_user(user: AuthenticatedUser) -> UserRead:
    """GET /me: dependency уже проверила Bearer JWT и загрузила активного пользователя."""
    return UserRead.model_validate(user)


@router.post("/password", response_model=TokenResponse, summary="Изменить пароль")
def change_password(data: ChangePasswordRequest, user: AuthenticatedUser, response: Response, db: DbSession) -> TokenResponse:
    changed, access, refresh_token = service.change_password(db, user, data)
    _set_refresh_cookie(response, refresh_token)
    response.headers["Cache-Control"] = "no-store"
    return _token_response(changed, access)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Выйти и отозвать refresh token")
def logout(request: Request, response: Response, db: DbSession) -> Response:
    """POST /logout: отзывает refresh-сессию и удаляет cookie из браузера."""
    service.revoke(db, request.cookies.get(settings.refresh_cookie_name))
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_v1_prefix}/auth",
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite="lax",
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
