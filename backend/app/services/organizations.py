"""Правила работы с организациями и проверка владения tenant-данными.

Роуты вызывают этот слой после аутентификации; здесь решается, можно ли работать с конкретной организацией.
"""

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.member import WorkspaceMember
from app.models.organization import Organization
from app.models.user import User
from app.repositories import organizations as repository
from app.schemas.organization import OrganizationCreate, OrganizationUpdate


def create(db: Session, data: OrganizationCreate, owner: User) -> Organization:
    """Создаёт организацию и связывает её с владельцем из проверенного access token."""
    try:
        owned_data = data.model_copy(update={"owner_name": owner.full_name, "owner_email": owner.email})
        return repository.create(db, owned_data, owner.id)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Не удалось сохранить организацию",
        ) from error


def get_or_404(db: Session, organization_id: int) -> Organization:
    """Ищет организацию по ID; используется там, где проверка владельца выполнена отдельно."""
    organization = repository.get(db, organization_id)
    if organization is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")
    return organization


def get_owned_or_404(db: Session, organization_id: int, user: User) -> Organization:
    """Возвращает только организацию этого пользователя, иначе скрывает её ответом 404."""
    organization = repository.get(db, organization_id)
    if organization is None or organization.owner_user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")
    return organization


def ensure_workspace_access(db: Session, organization_id: int, user: User) -> Organization:
    organization = repository.get(db, organization_id)
    if organization is not None and (
        organization.owner_user_id == user.id
        or db.get(WorkspaceMember, (organization_id, user.id)) is not None
    ):
        return organization
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")


BUSINESS_SECTIONS = frozenset({
    "clients", "schedule", "groups", "team", "payments", "documents", "tasks", "automations", "reports",
})
TEACHER_SECTIONS = frozenset({"schedule", "tasks"})


def role_sections(role: str) -> frozenset[str]:
    return TEACHER_SECTIONS if role == "teacher" else BUSINESS_SECTIONS


def workspace_permissions(db: Session, organization_id: int, user: User) -> tuple[str, frozenset[str]]:
    organization = ensure_workspace_access(db, organization_id, user)
    if organization.owner_user_id == user.id:
        return "owner", BUSINESS_SECTIONS
    membership = db.get(WorkspaceMember, (organization_id, user.id))
    if membership is None:
        raise HTTPException(404, "Организация не найдена")
    role = "admin" if membership.role == "admin" else "teacher"
    allowed = role_sections(role)
    if membership.visible_sections is not None:
        allowed = allowed.intersection(membership.visible_sections)
    return role, allowed


def require_section(db: Session, organization_id: int, user: User, section: str) -> str:
    role, allowed = workspace_permissions(db, organization_id, user)
    if section not in allowed:
        raise HTTPException(403, "Владелец не предоставил доступ к этому разделу")
    return role


def ensure_owned_organization(db: Session, organization_id: int, user: User) -> None:
    """Проверяет право владельца перед запросом связанных данных организации."""
    get_owned_or_404(db, organization_id, user)


def ensure_organization(db: Session, organization_id: int) -> None:
    """Проверяет существование организации; применяется внутри сервиса после проверки доступа."""
    if repository.get(db, organization_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")


def update(db: Session, organization: Organization, data: OrganizationUpdate) -> Organization:
    """Проверяет, что пришло хотя бы одно поле, и делегирует обновление репозиторию."""
    if not data.model_fields_set:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Не переданы поля для обновления")
    try:
        return repository.update(db, organization, data)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Не удалось изменить организацию",
        ) from error


def delete(db: Session, organization: Organization) -> None:
    """Удаляет организацию через репозиторий вместе с зависимыми данными по cascade."""
    repository.delete(db, organization)
