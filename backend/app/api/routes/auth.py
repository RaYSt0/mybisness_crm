from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import CurrentUser
from app.core.config import settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserRead
from app.services import auth as service

router = APIRouter(prefix="/auth", tags=["authentication"])
DbSession = Annotated[Session, Depends(get_db)]


def _set_refresh_cookie(response: Response, token: str) -> None:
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
    return TokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_minutes * 60,
        user=UserRead.model_validate(user),
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED, summary="Создать аккаунт")
def register(data: RegisterRequest, response: Response, db: DbSession) -> TokenResponse:
    user, access_token, refresh_token = service.register(db, data)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.post("/login", response_model=TokenResponse, summary="Войти в аккаунт")
def login(data: LoginRequest, response: Response, db: DbSession) -> TokenResponse:
    user, access_token, refresh_token = service.login(db, data)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.post("/refresh", response_model=TokenResponse, summary="Обновить access token")
def refresh(request: Request, response: Response, db: DbSession) -> TokenResponse:
    raw_token = request.cookies.get(settings.refresh_cookie_name)
    user, access_token, refresh_token = service.refresh(db, raw_token)
    _set_refresh_cookie(response, refresh_token)
    return _token_response(user, access_token)


@router.get("/me", response_model=UserRead, summary="Получить текущего пользователя")
def current_user(user: CurrentUser) -> UserRead:
    return UserRead.model_validate(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Выйти и отозвать refresh token")
def logout(request: Request, response: Response, db: DbSession) -> Response:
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
