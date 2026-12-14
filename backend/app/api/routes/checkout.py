"""Issue a hosted payment link and reconcile it against the provider."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from app.api.dependencies.auth import CurrentUser
from app.api.routes.operations import Db, commit, get_record, public
from app.core.config import settings
from app.models.operation import Operation
from app.models.payment_checkout import PaymentCheckout
from app.services import yookassa
from app.services.organizations import require_section

router = APIRouter(tags=["checkout"])
record_path = "/organizations/{organization_id}/payments/{record_id}/checkout"


class PaymentNotice(BaseModel):
    id: UUID
    metadata: dict[str, str] = Field(default_factory=dict)


class Webhook(BaseModel):
    event: Literal["payment.succeeded", "payment.canceled"]
    object: PaymentNotice


def require_store(organization_id: int) -> None:
    if not yookassa.configured(organization_id):
        raise HTTPException(503, "Магазин ЮKassa для этого рабочего пространства ещё не подключён")


def amount(record: Operation) -> str:
    value = Decimal(str(record.data["amount"]))
    formatted = value.quantize(Decimal("0.01"))
    if value <= 0 or value != formatted:
        raise HTTPException(422, "Для онлайн-оплаты укажите положительную сумму с точностью до копейки")
    return f"{formatted:.2f}"


def apply_result(record: Operation, checkout: PaymentCheckout, result: dict, expected_id: str | None = None) -> None:
    metadata = result.get("metadata") or {}
    provider_amount = result.get("amount") or {}
    recipient = result.get("recipient") or {}
    status = result.get("status")
    try:
        provider_id = str(UUID(result.get("id", "")))
    except (ValueError, TypeError, AttributeError) as error:
        raise HTTPException(502, "ЮKassa вернула неизвестный идентификатор платежа") from error
    if ((expected_id and provider_id != expected_id)
            or metadata.get("flowbiz_attempt") != checkout.key
            or metadata.get("flowbiz_payment") != str(record.id)
            or recipient.get("account_id") != checkout.shop_id
            or result.get("test") is not checkout.test_mode
            or provider_amount != {"value": amount(record), "currency": "RUB"}
            or status not in {"pending", "waiting_for_capture", "succeeded", "canceled"}):
        raise HTTPException(502, "ЮKassa вернула данные, которые не совпадают со счётом")
    if status == "succeeded" and result.get("paid") is not True:
        raise HTTPException(502, "ЮKassa не подтвердила оплату")
    checkout.provider_id = provider_id
    if checkout.status == "succeeded":
        return
    checkout.status = status
    checkout.redirect_url = yookassa.confirmation_url(result) or checkout.redirect_url
    if status == "succeeded":
        record.data = {**record.data, "status": "paid", "paidAt": datetime.now(timezone.utc).isoformat()}


def same_store(checkout: PaymentCheckout) -> None:
    if checkout.shop_id != settings.yookassa_shop_id or checkout.test_mode != settings.yookassa_test_mode:
        raise HTTPException(409, "Этот счёт создан в другом магазине или режиме ЮKassa")


@router.post(record_path)
def issue_link(organization_id: int, record_id: int, user: CurrentUser, db: Db) -> dict:
    require_section(db, organization_id, user, "payments")
    require_store(organization_id)
    record = get_record(db, organization_id, "payments", record_id, for_update=True)
    value = amount(record)
    if record.data["status"] == "paid":
        raise HTTPException(409, "Счёт уже оплачен")
    checkout = db.get(PaymentCheckout, record.id)
    if checkout:
        same_store(checkout)
    if checkout is None or checkout.status == "canceled":
        if checkout is None:
            checkout = PaymentCheckout(operation_id=record.id)
            db.add(checkout)
        checkout.key = str(uuid4())
        checkout.provider_id = None
        checkout.redirect_url = None
        checkout.return_url = settings.yookassa_return_url
        checkout.shop_id = settings.yookassa_shop_id
        checkout.test_mode = settings.yookassa_test_mode
        checkout.started_at = datetime.now(timezone.utc)
        checkout.status = "creating"
        # Persist the key before touching the provider. Retrying after a timeout uses the same key.
        commit(db)

    record = get_record(db, organization_id, "payments", record_id, for_update=True)
    checkout = db.get(PaymentCheckout, record_id, populate_existing=True)
    if checkout.provider_id:
        return public(record, checkout)
    started = checkout.started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - started >= timedelta(hours=23):
        raise HTTPException(409, "Сначала проверьте незавершённый запрос в кабинете ЮKassa")
    result = yookassa.request("POST", "/payments", key=checkout.key, payload={
        "amount": {"value": value, "currency": "RUB"},
        "capture": True,
        "save_payment_method": False,
        "confirmation": {"type": "redirect", "return_url": checkout.return_url},
        "description": f"Счёт FlowBiz №{record.id}: {record.data['purpose']}"[:128],
        "metadata": {"flowbiz_attempt": checkout.key, "flowbiz_payment": str(record.id)},
    })
    apply_result(record, checkout, result)
    commit(db)
    return public(record, checkout)


@router.post(record_path + "/sync")
def sync_payment(organization_id: int, record_id: int, user: CurrentUser, db: Db) -> dict:
    require_section(db, organization_id, user, "payments")
    require_store(organization_id)
    record = get_record(db, organization_id, "payments", record_id, for_update=True)
    checkout = db.get(PaymentCheckout, record_id)
    if checkout is None or not checkout.provider_id:
        raise HTTPException(404, "Ссылка на оплату ещё не создана")
    same_store(checkout)
    payment = yookassa.request("GET", f"/payments/{checkout.provider_id}")
    apply_result(record, checkout, payment, checkout.provider_id)
    commit(db)
    return public(record, checkout)


@router.post("/payments/yookassa/webhook", status_code=200)
def webhook(body: Webhook, db: Db) -> Response:
    organization_id = settings.yookassa_organization_id
    if not organization_id or not yookassa.configured(organization_id):
        raise HTTPException(503, "Магазин не настроен")
    raw_id = body.object.metadata.get("flowbiz_payment", "")
    if not raw_id.isascii() or not raw_id.isdigit() or len(raw_id) > 10:
        return Response(status_code=200)
    record = db.get(Operation, int(raw_id))
    if record is None or record.organization_id != organization_id or record.section != "payments":
        return Response(status_code=200)
    record = get_record(db, organization_id, "payments", record.id, for_update=True)
    checkout = db.get(PaymentCheckout, record.id)
    if checkout is None or checkout.key != body.object.metadata.get("flowbiz_attempt"):
        return Response(status_code=200)
    provider_id = str(body.object.id)
    if checkout.provider_id and checkout.provider_id != provider_id:
        return Response(status_code=200)
    same_store(checkout)
    payment = yookassa.request("GET", f"/payments/{provider_id}")
    apply_result(record, checkout, payment, provider_id)
    commit(db)
    return Response(status_code=200)
