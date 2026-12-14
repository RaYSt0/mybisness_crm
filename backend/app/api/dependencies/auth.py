"""Общая FastAPI-зависимость для защищённых маршрутов.

Она превращает bearer-токен из заголовка запроса в объект User или отвечает 401.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import read_access_token
from app.db.session import get_db
from app.models.user import User

# auto_error=False позволяет вернуть своё русскоязычное сообщение при отсутствии/ошибке токена.
bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Проверяет Bearer JWT и загружает активного пользователя для защищённого endpoint."""
    claims = read_access_token(credentials.credentials) if credentials else None
    user = db.get(User, claims[0]) if claims else None
    if user is None or not user.is_active or user.auth_version != claims[1]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Требуется войти в аккаунт",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


# Краткая аннотация зависимости: добавление CurrentUser к аргументу endpoint включает эту проверку.
AuthenticatedUser = Annotated[User, Depends(get_current_user)]


def require_personal_password(user: AuthenticatedUser) -> User:
    if user.must_change_password:
        raise HTTPException(403, "Задайте собственный пароль, чтобы открыть рабочее пространство")
    return user


CurrentUser = Annotated[User, Depends(require_personal_password)]
