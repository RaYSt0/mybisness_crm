"""Authenticated CRUD for the operational sections of a workspace."""
import base64
import binascii
from datetime import date, datetime, time, timedelta
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, ValidationError, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies.auth import CurrentUser
from app.db.session import get_db
from app.models.client import Client
from app.models.operation import Operation
from app.models.payment_checkout import PaymentCheckout
from app.models.member import WorkspaceMember
from app.models.organization import Organization
from app.models.user import User
from app.schemas.client import CustomFields
from app.services import yookassa
from app.services.auth import create_employee_account
from app.services.organizations import ensure_workspace_access, require_section, role_sections, workspace_permissions

router = APIRouter(prefix="/organizations/{organization_id}/operations", tags=["operations"])
Db = Annotated[Session, Depends(get_db)]
Section = Literal["schedule", "groups", "team", "payments", "documents", "tasks"]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid")
    clientId: str | None = Field(default=None, pattern=r"^[1-9][0-9]{0,9}$")
    customFields: CustomFields = Field(default_factory=dict)


class Schedule(Record):
    assigneeId: int | None = Field(default=None, gt=0)
    participantIds: list[int] = Field(default_factory=list, max_length=100)
    attendance: dict[str, Literal["present", "absent", "excused"]] = Field(default_factory=dict, max_length=100)

    @model_validator(mode="after")
    def check_attendance(self):
        if len(set(self.participantIds)) != len(self.participantIds):
            raise ValueError("Клиент уже добавлен в занятие")
        if not set(self.attendance).issubset({str(value) for value in self.participantIds}):
            raise ValueError("Можно отметить только участников занятия")
        return self

    title: Text
    client: OptionalText = ""
    specialist: OptionalText = ""
    date: date
    time: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    duration: int = Field(ge=1, le=1440)
    status: Literal["confirmed", "waiting", "done", "cancelled"] = "waiting"
    color: Literal["purple"] = "purple"
    seriesId: str | None = Field(default=None, max_length=36)


class LessonSeries(BaseModel):
    lesson: Schedule
    weeks: int = Field(ge=2, le=26)


class Group(Record):
    participantIds: list[int] = Field(default_factory=list, max_length=100)
    name: Text
    lead: OptionalText = ""
    members: int = Field(ge=0, le=100000)
    schedule: OptionalText = ""
    status: Literal["active", "recruiting"] = "recruiting"


class TeamMember(Record):
    name: Text
    role: Text
    email: EmailStr
    status: Literal["active", "away"] = "active"
    initials: OptionalText = ""
    accessRole: Literal["admin", "teacher"] | None = None
    visibleSections: list[str] | None = Field(default=None, max_length=9)
    accessUserId: int | None = None


class Payment(Record):
    client: Text
    purpose: Text
    paidAt: str | None = None
    amount: float = Field(ge=0, le=1000000000, allow_inf_nan=False)
    date: date
    status: Literal["paid", "pending", "overdue"] = "pending"


class Document(Record):
    name: Text
    owner: Text
    type: Text
    uploadedAt: date
    expiresAt: date | None = None
    status: Literal["valid", "expiring", "review"] = "review"
    attachmentName: OptionalText = ""
    attachment: str | None = Field(default=None, max_length=2800000)


class Task(Record):
    assigneeId: int | None = Field(default=None, gt=0)
    title: Text
    detail: OptionalText = ""
    due: date
    priority: Literal["high", "normal", "low"] = "normal"
    done: bool = False
    client: OptionalText = ""


SCHEMAS = {
    "schedule": Schedule, "groups": Group, "team": TeamMember,
    "payments": Payment, "documents": Document, "tasks": Task,
}


def validate(section: Section, body: dict) -> dict:
    try:
        values = SCHEMAS[section].model_validate(body).model_dump(mode="json")
    except ValidationError as error:
        raise RequestValidationError([
            {**item, "loc": ("body", *item["loc"])}
            for item in error.errors(include_context=False)
        ]) from error
    if values.get("attachment"):
        try:
            content = base64.b64decode(values["attachment"], validate=True)
        except (ValueError, binascii.Error) as error:
            raise HTTPException(422, "Не удалось прочитать файл") from error
        if not content or len(content) > 2 * 1024 * 1024:
            raise HTTPException(422, "Допустимый размер файла — до 2 МБ")
    return values


def check_client(db: Session, organization_id: int, data: dict) -> None:
    client_id = data.get("clientId")
    if client_id is not None and not db.scalar(select(Client.id).where(
        Client.id == int(client_id), Client.organization_id == organization_id,
    )):
        raise HTTPException(422, "Выберите клиента из этого рабочего пространства")


def staff(db: Session, organization_id: int, owner_id: int | None) -> list[dict]:
    members = db.execute(select(User, WorkspaceMember.role).join(
        WorkspaceMember, WorkspaceMember.user_id == User.id,
    ).where(WorkspaceMember.organization_id == organization_id, User.is_active.is_(True))).all()
    owner = db.get(User, owner_id) if owner_id else None
    if owner:
        members.insert(0, (owner, "owner"))
    return [{"id": user.id, "name": user.full_name, "email": user.email, "role": role} for user, role in members]


def check_assignments(db: Session, organization_id: int, owner_id: int | None, values: dict, previous: dict) -> None:
    assignee = values.get("assigneeId")
    if assignee and assignee != previous.get("assigneeId"):
        if not any(item["id"] == assignee for item in staff(db, organization_id, owner_id)):
            raise HTTPException(422, "Выберите сотрудника с доступом к этой организации")
    participants = values.get("participantIds", [])
    if len(set(participants)) != len(participants):
        raise HTTPException(422, "Клиент уже добавлен")
    added = set(participants) - set(previous.get("participantIds", []))
    if added:
        existing = set(db.scalars(select(Client.id).where(Client.id.in_(added), Client.organization_id == organization_id)))
        if added != existing:
            raise HTTPException(422, "Выберите клиентов из этой организации")


def apply_team_access(db: Session, organization_id: int, owner_id: int | None, values: dict, previous: dict) -> str | None:
    temporary_password = None
    role = values.get("accessRole")
    previous_id = previous.get("accessUserId")
    values["accessUserId"] = None
    if role:
        visible_sections = values["visibleSections"]
        if visible_sections is not None and not set(visible_sections).issubset(role_sections(role)):
            raise HTTPException(422, "Выбранный раздел недоступен для этой роли")
        if visible_sections is not None:
            values["visibleSections"] = visible_sections = list(dict.fromkeys(visible_sections))
        email = values["email"].lower()
        account = db.scalar(select(User).where(User.email == email))
        if account is None:
            account, temporary_password = create_employee_account(db, values["name"], email)
        elif not account.is_active:
            raise HTTPException(422, "Этот аккаунт отключён")
        if account.id == owner_id:
            raise HTTPException(422, "У владельца уже есть доступ")
        if previous_id != account.id:
            cards = db.scalars(select(Operation).where(
                Operation.organization_id == organization_id, Operation.section == "team",
            ))
            if any(card.data.get("accessUserId") == account.id for card in cards):
                raise HTTPException(409, "Аккаунт уже связан с другой карточкой сотрудника")
        membership = db.get(WorkspaceMember, (organization_id, account.id))
        if membership:
            membership.role = role
            membership.visible_sections = visible_sections
        else:
            db.add(WorkspaceMember(organization_id=organization_id, user_id=account.id, role=role, visible_sections=visible_sections))
        values["accessUserId"] = account.id
    if previous_id and previous_id != values["accessUserId"]:
        membership = db.get(WorkspaceMember, (organization_id, previous_id))
        if membership:
            db.delete(membership)
    return temporary_password


def restrict(role: str, section: Section, user_id: int, record: Operation | None = None, patch: dict | None = None) -> None:
    if section == "team" and role != "owner":
        raise HTTPException(403, "Доступом сотрудников управляет владелец")
    if role != "teacher":
        return
    allowed = {"schedule": {"attendance", "status"}, "tasks": {"done"}}.get(section, set())
    if not record or record.data.get("assigneeId") != user_id or patch is None or not set(patch).issubset(allowed):
        raise HTTPException(403, "Действие недоступно для вашей роли")


def public(record: Operation, checkout: PaymentCheckout | None = None) -> dict:
    fields = {key: value for key, value in record.data.items() if key != "attachment"}
    if record.section == "documents":
        fields["hasAttachment"] = bool(record.data.get("attachment"))
    if checkout is not None:
        fields["checkout"] = {"status": checkout.status, "url": checkout.redirect_url if checkout.status == "pending" else None,
                              "test": checkout.test_mode}
    return {"id": str(record.id), **fields}


def lock_workspace_writes(db: Session, organization_id: int) -> None:
    db.execute(select(Organization.id).where(Organization.id == organization_id).with_for_update())


def lesson_period(data: dict) -> tuple[datetime, datetime]:
    start = datetime.combine(date.fromisoformat(data["date"]), time.fromisoformat(data["time"]))
    return start, start + timedelta(minutes=data["duration"])


def check_schedule_conflicts(db: Session, organization_id: int, candidates: list[dict], excluded: int | None = None) -> None:
    active = [item for item in candidates if item["status"] != "cancelled"]
    if not active:
        return
    existing = db.scalars(select(Operation).where(
        Operation.organization_id == organization_id, Operation.section == "schedule",
    ))
    windows = [
        (*lesson_period(record.data), record.data)
        for record in existing
        if record.id != excluded and record.data.get("status") != "cancelled"
    ]
    for item in active:
        start, end = lesson_period(item)
        participants = set(item.get("participantIds", []))
        if item.get("clientId"):
            participants.add(int(item["clientId"]))
        for other_start, other_end, other in windows:
            if start >= other_end or other_start >= end:
                continue
            other_participants = set(other.get("participantIds", []))
            if other.get("clientId"):
                other_participants.add(int(other["clientId"]))
            employee_busy = item.get("assigneeId") and item["assigneeId"] == other.get("assigneeId")
            if employee_busy or participants.intersection(other_participants):
                reason = "Ответственный занят" if employee_busy else "Участник занят"
                raise HTTPException(409, f"{reason} {start:%d.%m.%Y} в {other_start:%H:%M}: «{other['title']}». Выберите другое время.")
        windows.append((start, end, item))


def commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Запись уже изменена или связанный аккаунт недоступен") from error


def get_record(db: Session, organization_id: int, section: Section, record_id: int, *, for_update: bool = False) -> Operation:
    statement = select(Operation).where(
        Operation.id == record_id,
        Operation.organization_id == organization_id,
        Operation.section == section,
    )
    record = db.scalar(statement.with_for_update() if for_update else statement)
    if record is None:
        raise HTTPException(404, "Запись не найдена")
    return record


@router.get("")
def list_records(organization_id: int, user: CurrentUser, db: Db) -> dict:
    organization = ensure_workspace_access(db, organization_id, user)
    role, allowed = workspace_permissions(db, organization_id, user)
    sections: dict[str, list] = {section: [] for section in SCHEMAS}
    checkouts = {} if "payments" not in allowed else {
        item.operation_id: item for item in db.scalars(select(PaymentCheckout).join(Operation).where(
            Operation.organization_id == organization_id,
        ))
    }
    for record in db.scalars(select(Operation).where(
        Operation.organization_id == organization_id, Operation.section.in_(allowed),
    ).order_by(Operation.id.desc())):
        if role == "teacher" and (
            record.section not in ("schedule", "tasks") or record.data.get("assigneeId") != user.id
        ):
            continue
        sections[record.section].append(public(record, checkouts.get(record.id)))
    if "clients" not in allowed and "schedule" in allowed:
        participant_ids = {value for row in sections["schedule"] for value in row.get("participantIds", [])}
        people = db.execute(select(Client.id, Client.name).where(
            Client.organization_id == organization_id, Client.id.in_(participant_ids),
        ))
        sections["participants"] = [{"id": str(id), "name": name} for id, name in people]
    if role != "teacher" and allowed.intersection({"team", "schedule", "tasks"}):
        accounts = staff(db, organization_id, organization.owner_user_id)
        sections["staff"] = accounts if "team" in allowed else [
            {"id": account["id"], "name": account["name"], "role": account["role"]} for account in accounts
        ]
    return {**sections, "checkoutAvailable": "payments" in allowed and yookassa.configured(organization_id)}


@router.post("/{section}", status_code=201)
def create_record(organization_id: int, section: Section, user: CurrentUser, db: Db, response: Response, body: dict = Body()) -> dict:
    organization = ensure_workspace_access(db, organization_id, user)
    restrict(require_section(db, organization_id, user, section), section, user.id)
    values = validate(section, body)
    check_assignments(db, organization_id, organization.owner_user_id, values, {})
    temporary_password = None
    if section == "team":
        lock_workspace_writes(db, organization_id)
        temporary_password = apply_team_access(db, organization_id, organization.owner_user_id, values, {})
    check_client(db, organization_id, values)
    if section == "groups" and "participantIds" in body:
        values["members"] = len(values["participantIds"])
    if section == "schedule":
        lock_workspace_writes(db, organization_id)
        check_schedule_conflicts(db, organization_id, [values])
    record = Operation(organization_id=organization_id, section=section, data=values)
    db.add(record)
    commit(db)
    db.refresh(record)
    result = public(record)
    if temporary_password:
        response.headers["Cache-Control"] = "no-store"
        result["temporaryPassword"] = temporary_password
    return result


@router.post("/schedule/series", status_code=201)
def create_lesson_series(organization_id: int, body: LessonSeries, user: CurrentUser, db: Db) -> list[dict]:
    organization = ensure_workspace_access(db, organization_id, user)
    restrict(require_section(db, organization_id, user, "schedule"), "schedule", user.id)
    first = body.lesson.model_dump(mode="json")
    check_assignments(db, organization_id, organization.owner_user_id, first, {})
    check_client(db, organization_id, first)
    series = str(uuid4())
    try:
        candidates = [
            {**first, "date": (body.lesson.date + timedelta(weeks=index)).isoformat(),
             "attendance": {}, "seriesId": series}
            for index in range(body.weeks)
        ]
    except OverflowError as error:
        raise HTTPException(422, "Дата последнего занятия выходит за допустимые пределы") from error
    lock_workspace_writes(db, organization_id)
    check_schedule_conflicts(db, organization_id, candidates)
    records = [Operation(organization_id=organization_id, section="schedule", data=value) for value in candidates]
    db.add_all(records)
    commit(db)
    return [public(record) for record in records]


@router.patch("/{section}/{record_id}")
def update_record(organization_id: int, section: Section, record_id: int, user: CurrentUser, db: Db, response: Response, body: dict = Body()) -> dict:
    organization = ensure_workspace_access(db, organization_id, user)
    role = require_section(db, organization_id, user, section)
    if section == "schedule" or (section == "team" and role == "owner"):
        lock_workspace_writes(db, organization_id)
    record = get_record(db, organization_id, section, record_id, for_update=True)
    restrict(role, section, user.id, record, body)
    if section == "payments" and db.get(PaymentCheckout, record.id):
        raise HTTPException(409, "Счёт привязан к ЮKassa. Статус обновится после подтверждения провайдера")
    if role == "teacher" and section == "schedule":
        if record.data.get("status") == "cancelled" or body.get("status") == "cancelled":
            raise HTTPException(403, "Отменой занятий управляет администратор")
    if section == "team" and "accessRole" in body and body["accessRole"] != record.data.get("accessRole") and "visibleSections" not in body:
        body = {**body, "visibleSections": None}
    values = validate(section, {**record.data, **body})
    check_assignments(db, organization_id, organization.owner_user_id, values, record.data)
    temporary_password = None
    if section == "team":
        temporary_password = apply_team_access(db, organization_id, organization.owner_user_id, values, record.data)
    if "clientId" in body and body["clientId"] != record.data.get("clientId"):
        check_client(db, organization_id, values)
    if section == "groups" and "participantIds" in body:
        values["members"] = len(values["participantIds"])
    schedule_keys = ("date", "time", "duration", "assigneeId", "participantIds", "clientId")
    rescheduled = any(values.get(key) != record.data.get(key) for key in schedule_keys)
    restored = record.data.get("status") == "cancelled" and values["status"] != "cancelled" if section == "schedule" else False
    if section == "schedule" and (rescheduled or restored):
        check_schedule_conflicts(db, organization_id, [values], record.id)
    record.data = values
    commit(db)
    db.refresh(record)
    result = public(record)
    if temporary_password:
        response.headers["Cache-Control"] = "no-store"
        result["temporaryPassword"] = temporary_password
    return result


@router.delete("/{section}/{record_id}", status_code=204)
def delete_record(organization_id: int, section: Section, record_id: int, user: CurrentUser, db: Db) -> Response:
    restrict(require_section(db, organization_id, user, section), section, user.id)
    if section in ("team", "schedule"):
        lock_workspace_writes(db, organization_id)
    record = get_record(db, organization_id, section, record_id, for_update=True)
    if section == "team" and (account_id := record.data.get("accessUserId")):
        membership = db.get(WorkspaceMember, (organization_id, account_id))
        if membership:
            db.delete(membership)
    if section == "payments" and db.get(PaymentCheckout, record.id):
        raise HTTPException(409, "Счёт связан с платежом ЮKassa и остаётся в истории")
    db.delete(record)
    commit(db)
    return Response(status_code=204)


@router.get("/documents/{record_id}/attachment")
def download(organization_id: int, record_id: int, user: CurrentUser, db: Db) -> dict:
    require_section(db, organization_id, user, "documents")
    record = get_record(db, organization_id, "documents", record_id)
    attachment = record.data.get("attachment")
    if not attachment:
        raise HTTPException(404, "Файл не прикреплён")
    return {"attachment": attachment, "name": record.data.get("attachmentName") or "document"}
