from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies.auth import CurrentUser
from app.api.routes.operations import Db, lock_workspace_writes
from app.models.member import WorkspaceMember
from app.models.operation import Operation
from app.models.user import User
from app.services.organizations import get_owned_or_404

router = APIRouter(prefix="/organizations/{organization_id}/members", tags=["members"])


class AddMember(BaseModel):
    email: EmailStr
    role: Literal["admin", "teacher"] = "teacher"


def profile(user: User, role: str) -> dict:
    return {"id": user.id, "email": user.email, "name": user.full_name, "role": role}


@router.get("")
def list_members(organization_id: int, user: CurrentUser, db: Db) -> list:
    get_owned_or_404(db, organization_id, user)
    return [profile(member, role) for member, role in db.execute(
        select(User, WorkspaceMember.role).join(WorkspaceMember, WorkspaceMember.user_id == User.id)
        .where(WorkspaceMember.organization_id == organization_id).order_by(User.id)
    )]


@router.post("", status_code=201)
def add_member(organization_id: int, body: AddMember, user: CurrentUser, db: Db) -> dict:
    get_owned_or_404(db, organization_id, user)
    lock_workspace_writes(db, organization_id)
    member = db.scalar(select(User).where(User.email == str(body.email).lower(), User.is_active.is_(True)))
    if member is None:
        raise HTTPException(404, "Сотруднику нужно сначала зарегистрироваться")
    if member.id == user.id:
        raise HTTPException(409, "Владелец уже имеет доступ")
    db.add(WorkspaceMember(organization_id=organization_id, user_id=member.id, role=body.role))
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "У этого аккаунта уже есть доступ") from error
    return profile(member, body.role)


@router.delete("/{user_id}", status_code=204)
def remove_member(organization_id: int, user_id: int, user: CurrentUser, db: Db) -> Response:
    get_owned_or_404(db, organization_id, user)
    lock_workspace_writes(db, organization_id)
    member = db.get(WorkspaceMember, (organization_id, user_id))
    if member is None:
        raise HTTPException(404, "Участник не найден")
    for card in db.scalars(select(Operation).where(Operation.organization_id == organization_id, Operation.section == "team")):
        if card.data.get("accessUserId") == user_id:
            card.data = {**card.data, "accessRole": None, "accessUserId": None, "visibleSections": None}
    db.delete(member)
    db.commit()
    return Response(status_code=204)
