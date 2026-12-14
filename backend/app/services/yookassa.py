"""Small adapter for the YooKassa authorization and checkout API."""
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException

from app.core.config import settings

API = "https://api.yookassa.ru/v3"


def configured(organization_id: int) -> bool:
    return bool(settings.yookassa_shop_id and settings.yookassa_secret_key
                and settings.yookassa_return_url.startswith("https://")
                and settings.yookassa_organization_id == organization_id)


def request(method: str, path: str, *, payload: dict | None = None, key: str | None = None) -> dict:
    try:
        response = httpx.request(method, f"{API}{path}", json=payload,
                                 auth=(settings.yookassa_shop_id, settings.yookassa_secret_key),
                                 headers={"Idempotence-Key": key} if key else None, timeout=8)
        response.raise_for_status()
        result = response.json()
        if not isinstance(result, dict):
            raise ValueError("Invalid payment response")
        return result
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(502, "ЮKassa не подтвердила запрос. Проверьте подключение магазина и повторите.") from error


def confirmation_url(payment: dict) -> str | None:
    url = (payment.get("confirmation") or {}).get("confirmation_url")
    if not isinstance(url, str):
        return None
    address = urlsplit(url)
    domain = address.hostname or ""
    if address.scheme == "https" and any(domain == allowed or domain.endswith("." + allowed)
                                        for allowed in ("yoomoney.ru", "yookassa.ru")):
        return url
    return None
