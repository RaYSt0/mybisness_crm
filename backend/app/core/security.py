"""Криптографические функции auth: хеширование паролей и работа с access/refresh токенами.

Этот модуль не обращается к БД и не знает о HTTP; он только создаёт и проверяет значения безопасности.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time

from app.core.config import settings

# Параметры криптографических форматов, используемых в этом модуле.
# Итерации PBKDF2 повышают стоимость перебора пароля; алгоритм и число итераций также записываются в строку хеша.
PASSWORD_ITERATIONS = 600_000
JWT_ALGORITHM = "HS256"
JWT_ISSUER = "flowbiz-api"


def _encode(value: bytes) -> str:
    """Кодирует байты в URL-безопасный Base64 без символов заполнения."""
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _decode(value: str) -> bytes:
    """Восстанавливает байты из URL-безопасного Base64."""
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def hash_password(password: str) -> str:
    """Создаёт уникальную соль и возвращает алгоритм, параметры и хеш для хранения в БД."""
    # У каждого пароля своя случайная соль: одинаковые пароли не дают одинаковые хеши.
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PASSWORD_ITERATIONS)
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${_encode(salt)}${_encode(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    """Проверяет пароль безопасным сравнением, не раскрывая данные по времени сравнения."""
    try:
        algorithm, iterations, salt, expected = encoded.split("$", maxsplit=3)
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), _decode(salt), int(iterations))
        return hmac.compare_digest(actual, _decode(expected))
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: int, auth_version: int = 0) -> str:
    """Формирует подписанный JWT с ID пользователя и временем истечения."""
    now = int(time.time())
    header = {"alg": JWT_ALGORITHM, "typ": "JWT"}
    payload = {
        "sub": str(user_id),
        "ver": auth_version,
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + settings.access_token_minutes * 60,
    }
    message = f"{_encode(json.dumps(header, separators=(',', ':')).encode())}.{_encode(json.dumps(payload, separators=(',', ':')).encode())}"
    # Подпись позволяет серверу обнаружить изменение заголовка или payload токена.
    signature = hmac.new(settings.auth_jwt_secret.encode(), message.encode(), hashlib.sha256).digest()
    return f"{message}.{_encode(signature)}"


def read_access_token(token: str) -> tuple[int, int] | None:
    """Проверяет подпись, issuer и срок JWT; возвращает ID пользователя и версию входа либо None."""
    try:
        encoded_header, encoded_payload, encoded_signature = token.split(".")
        message = f"{encoded_header}.{encoded_payload}"
        expected = hmac.new(settings.auth_jwt_secret.encode(), message.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _decode(encoded_signature)):
            return None
        header = json.loads(_decode(encoded_header))
        payload = json.loads(_decode(encoded_payload))
        if header.get("alg") != JWT_ALGORITHM or payload.get("iss") != JWT_ISSUER:
            return None
        if not isinstance(payload.get("exp"), int) or payload["exp"] <= int(time.time()):
            return None
        user_id = int(payload["sub"])
        version = payload.get("ver", 0)
        return (user_id, version) if user_id > 0 and type(version) is int and version >= 0 else None
    except (ValueError, TypeError, KeyError, json.JSONDecodeError):
        return None


def create_refresh_token() -> str:
    """Создаёт длинный непредсказуемый токен для продления сессии."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    """Хеширует refresh token перед сохранением в таблицу сессий."""
    return hashlib.sha256(token.encode()).hexdigest()
