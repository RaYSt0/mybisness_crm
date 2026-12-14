from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.member import WorkspaceMember
from app.models.organization import Organization
from app.models.user import User
from app.schemas.organization import OrganizationCreate, OrganizationUpdate


def create(db: Session, data: OrganizationCreate, owner_user_id: int) -> Organization:
    organization = Organization(
        **data.model_dump(exclude_none=True),
        owner_user_id=owner_user_id,
    )
    db.add(organization)
    db.commit()
    db.refresh(organization)
    return organization


def get(db: Session, organization_id: int) -> Organization | None:
    statement = select(Organization).where(Organization.id == organization_id)
    return db.scalar(statement)


def list_page(db: Session, user: User, skip: int, limit: int) -> tuple[list[Organization], int]:
    owner_filter = or_(
        Organization.owner_user_id == user.id,
        select(WorkspaceMember.user_id).where(
            WorkspaceMember.organization_id == Organization.id, WorkspaceMember.user_id == user.id,
        ).exists(),
    )
    items = list(
        db.scalars(
            select(Organization).where(owner_filter)
            .order_by(Organization.id)
            .offset(skip)
            .limit(limit)
        )
    )
    total = db.scalar(select(func.count()).select_from(Organization).where(owner_filter)) or 0
    return items, total


def update(db: Session, organization: Organization, data: OrganizationUpdate) -> Organization:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(organization, field, value)
    db.commit()
    db.refresh(organization)
    return organization


def delete(db: Session, organization: Organization) -> None:
    db.delete(organization)
    db.commit()
