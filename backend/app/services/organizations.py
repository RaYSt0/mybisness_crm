from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.organization import Organization
from app.models.user import User
from app.repositories import organizations as repository
from app.schemas.organization import OrganizationCreate, OrganizationUpdate


def create(db: Session, data: OrganizationCreate, owner: User) -> Organization:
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
    organization = repository.get(db, organization_id)
    if organization is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")
    return organization


def get_owned_or_404(db: Session, organization_id: int, user: User) -> Organization:
    organization = repository.get(db, organization_id)
    if organization is None or organization.owner_user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")
    return organization


def ensure_owned_organization(db: Session, organization_id: int, user: User) -> None:
    get_owned_or_404(db, organization_id, user)


def ensure_organization(db: Session, organization_id: int) -> None:
    if repository.get(db, organization_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена")


def update(db: Session, organization: Organization, data: OrganizationUpdate) -> Organization:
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
    repository.delete(db, organization)
