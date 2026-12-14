from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import CurrentUser
from app.db.session import get_db
from app.repositories import clients as client_repository
from app.repositories import workspace as repository
from app.schemas.workspace import DashboardSummary, WorkspaceConfigurationRead, WorkspaceConfigurationWrite
from app.services.organizations import ensure_owned_organization, require_section, workspace_permissions

router = APIRouter(prefix="/organizations/{organization_id}", tags=["workspace"])


@router.put("/workspace", response_model=WorkspaceConfigurationRead, summary="Сохранить конфигурацию рабочего пространства")
def save_workspace(
    data: WorkspaceConfigurationWrite,
    user: CurrentUser,
    organization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
) -> WorkspaceConfigurationRead:
    ensure_owned_organization(db, organization_id, user)
    saved = repository.save_configuration(db, organization_id, data.configuration)
    return WorkspaceConfigurationRead(organization_id=organization_id, version=saved.version, configuration=saved.content)


@router.get("/workspace", response_model=WorkspaceConfigurationRead, summary="Получить конфигурацию рабочего пространства")
def get_workspace(user: CurrentUser, organization_id: int = Path(gt=0), db: Session = Depends(get_db)) -> WorkspaceConfigurationRead:
    role, sections = workspace_permissions(db, organization_id, user)
    saved = repository.get_configuration(db, organization_id)
    if saved is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Конфигурация рабочего пространства не найдена")
    return WorkspaceConfigurationRead(organization_id=organization_id, version=saved.version, configuration=saved.content, can_manage=role == "owner", role=role, allowed_sections=sorted(sections))


@router.get("/dashboard-summary", response_model=DashboardSummary, summary="Рассчитать сводку клиентов на сервере")
def dashboard_summary(user: CurrentUser, organization_id: int = Path(gt=0), db: Session = Depends(get_db)) -> DashboardSummary:
    require_section(db, organization_id, user, "clients")
    return DashboardSummary(**client_repository.summary(db, organization_id))
