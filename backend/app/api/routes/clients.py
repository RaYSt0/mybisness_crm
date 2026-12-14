"""HTTP CRUD для клиентов.

Каждый endpoint сначала получает CurrentUser и проверяет доступ к организации, прежде чем читать или менять клиентов.
"""

from fastapi import APIRouter, Depends, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import CurrentUser
from app.db.session import get_db
from app.repositories import clients as repository
from app.schemas.client import ClientCreate, ClientList, ClientRead, ClientUpdate
from app.services import clients as service
from app.services.organizations import require_section

# CRUD клиентов вложен в URL организации: это подчёркивает область, к которой относится запись.
router = APIRouter(prefix="/organizations/{organization_id}/clients", tags=["clients"])


@router.post("", response_model=ClientRead, status_code=status.HTTP_201_CREATED, summary="Добавить клиента")
def create_client(data: ClientCreate, user: CurrentUser, organization_id: int = Path(gt=0), db: Session = Depends(get_db)) -> ClientRead:
    """POST: проверяет доступ к организации и создаёт клиента из валидированной схемы."""
    require_section(db, organization_id, user, "clients")
    return service.create(db, organization_id, data)


@router.get("", response_model=ClientList, summary="Список клиентов организации")
def list_clients(
    user: CurrentUser,
    organization_id: int = Path(gt=0),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    search: str | None = Query(default=None, min_length=1, max_length=100),
    db: Session = Depends(get_db),
) -> ClientList:
    """GET collection: проверяет доступ и возвращает страницу клиентов с общим количеством."""
    require_section(db, organization_id, user, "clients")
    items, total = repository.list_page(db, organization_id, skip, limit, search)
    return ClientList(items=items, total=total)


@router.get("/{client_id}", response_model=ClientRead, summary="Получить карточку клиента")
def get_client(user: CurrentUser, organization_id: int = Path(gt=0), client_id: int = Path(gt=0), db: Session = Depends(get_db)) -> ClientRead:
    """GET item: отдаёт карточку клиента только из доступной пользователю организации."""
    require_section(db, organization_id, user, "clients")
    return service.get_or_404(db, organization_id, client_id)


@router.patch("/{client_id}", response_model=ClientRead, summary="Изменить данные клиента")
def update_client(
    data: ClientUpdate,
    user: CurrentUser,
    organization_id: int = Path(gt=0),
    client_id: int = Path(gt=0),
    db: Session = Depends(get_db),
) -> ClientRead:
    """PATCH: валидирует поля, проверяет tenant-доступ и возвращает изменённую запись."""
    require_section(db, organization_id, user, "clients")
    client = service.get_or_404(db, organization_id, client_id)
    return service.update(db, client, data)


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Удалить клиента")
def delete_client(user: CurrentUser, organization_id: int = Path(gt=0), client_id: int = Path(gt=0), db: Session = Depends(get_db)) -> Response:
    """DELETE: проверяет доступ и наличие клиента; успешное удаление отвечает 204 без тела."""
    require_section(db, organization_id, user, "clients")
    client = service.get_or_404(db, organization_id, client_id)
    service.delete(db, client)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
