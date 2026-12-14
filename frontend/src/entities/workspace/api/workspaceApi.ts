// API adapter рабочего пространства. Сопоставляет frontend-модели с DTO FastAPI.
// UI вызывает эти методы через WorkspaceContext и не знает URL/формат HTTP самостоятельно.
import type { BusinessCategory, ClientRecord, DashboardSummary, OperationalSection, PaymentRecord, SectionId, WorkspaceData, WorkspaceRole, WorkspaceSetup } from "../model/types";
import { API_URL, authenticatedRequest } from "../../auth/api/authApi";
// Позволяет контексту заранее показать проблему env вместо тихого перехода на demo data.
export const isWorkspaceApiConfigured = Boolean(API_URL);

export interface WorkspaceMember { id: number; email: string; name: string }

interface OrganizationResponse { id: number }
export interface OrganizationSummary { id: number; name: string; business_type: BusinessCategory }
interface ApiClient {
  id: number; name: string; contact: string | null; email: string | null;
  status: ClientRecord["status"]; segment: string | null; note: string | null;
  created_at: string; updated_at: string; custom_fields?: Record<string, string> | null;
}
interface WorkspaceResponse { organization_id: number; version: number; can_manage?: boolean; role?: WorkspaceRole; allowed_sections?: SectionId[] | null; configuration: WorkspaceSetup }
interface ApiClientList { items: ApiClient[]; total: number }
interface ApiOrganizationList { items: OrganizationSummary[]; total: number }

/** Приводит API DTO к frontend-модели: nullable-строки и id нормализуются для UI. */
function toClient(value: ApiClient): ClientRecord {
  return {
    id: String(value.id), name: value.name, contact: value.contact ?? "", email: value.email ?? "",
    status: value.status, segment: value.segment ?? "", note: value.note ?? "",
    updatedAt: value.updated_at.slice(0, 10), customFields: value.custom_fields ?? {},
  };
}

/** Сервер хранит включённые разделы как список уникальных section ID. */
function modulesFor(setup: WorkspaceSetup): string[] {
  return [...new Set(setup.entities.filter(item => item.enabled).map(item => item.section))];
}

// Все запросы проходят через authenticatedRequest, поэтому получают Bearer и refresh-повтор.
export const workspaceApi = {
  /** Загружает доступные текущему пользователю организации для выбора рабочего пространства. */
  async listOrganizations(): Promise<OrganizationSummary[]> {
    const value = await authenticatedRequest<ApiOrganizationList>("/organizations?limit=100");
    return value.items;
  },
  /** Создаёт организацию на сервере и возвращает её ID для URL workspace. */
  async createOrganization(setup: WorkspaceSetup): Promise<number> {
    const value = await authenticatedRequest<OrganizationResponse>("/organizations", {
      method: "POST",
      body: JSON.stringify({
        name: setup.businessName,
        owner_name: setup.ownerName,
        owner_email: setup.email,
        business_type: setup.category satisfies BusinessCategory,
        enabled_modules: modulesFor(setup),
      }),
    });
    return value.id;
  },
  /** Сохраняет JSON-конфигурацию через PUT; сервер возвращает её новую версию. */
  async saveConfiguration(organizationId: number, setup: WorkspaceSetup): Promise<number> {
    const value = await authenticatedRequest<WorkspaceResponse>(`/organizations/${organizationId}/workspace`, {
      method: "PUT", body: JSON.stringify({ configuration: setup }),
    });
    return value.version;
  },
  /** Читает конфигурацию организации и её номер версии из PostgreSQL через API. */
  async loadConfiguration(organizationId: number): Promise<WorkspaceResponse> {
    return authenticatedRequest<WorkspaceResponse>(`/organizations/${organizationId}/workspace`);
  },
  /** Получает список клиентов и преобразует каждый ответ в модель frontend. */
  async listClients(organizationId: number): Promise<ClientRecord[]> {
    const value = await authenticatedRequest<ApiClientList>(`/organizations/${organizationId}/clients?limit=100`);
    return value.items.map(toClient);
  },
  /** Создаёт клиента; пустые необязательные значения отправляет серверу как null. */
  async addClient(organizationId: number, client: Omit<ClientRecord, "id" | "updatedAt">): Promise<ClientRecord> {
    const value = await authenticatedRequest<ApiClient>(`/organizations/${organizationId}/clients`, {
      method: "POST",
      body: JSON.stringify({
        name: client.name, contact: client.contact || null, email: client.email || null,
        status: client.status, segment: client.segment || null, note: client.note || null, custom_fields: client.customFields,
      }),
    });
    return toClient(value);
  },
  /** Отправляет только изменённые поля PATCH-запросом и возвращает обновлённую запись. */
  async updateClient(
    organizationId: number,
    clientId: string,
    client: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note" | "customFields">>,
  ): Promise<ClientRecord> {
    const payload = Object.fromEntries(
      Object.entries(client).map(([key, value]) => [
        key === "customFields" ? "custom_fields" : key,
        value === "" && ["contact", "email", "segment", "note"].includes(key) ? null : value,
      ]),
    );
    const value = await authenticatedRequest<ApiClient>(
      `/organizations/${organizationId}/clients/${clientId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
    );
    return toClient(value);
  },
  /** Удаляет запись; endpoint успешного удаления отвечает 204 без JSON-тела. */
  async deleteClient(organizationId: number, clientId: string): Promise<void> {
    await authenticatedRequest<void>(`/organizations/${organizationId}/clients/${clientId}`, {
      method: "DELETE",
    });
  },
  /** Получает агрегаты статусов клиентов, чтобы dashboard не считал их из mock data. */
  listMembers(organizationId: number) {
    return authenticatedRequest<WorkspaceMember[]>(`/organizations/${organizationId}/members`);
  },
  addMember(organizationId: number, email: string) {
    return authenticatedRequest<WorkspaceMember>(`/organizations/${organizationId}/members`, {
      method: "POST", body: JSON.stringify({ email }),
    });
  },
  removeMember(organizationId: number, userId: number) {
    return authenticatedRequest<void>(`/organizations/${organizationId}/members/${userId}`, { method: "DELETE" });
  },
  listOperations(organizationId: number) {
    return authenticatedRequest<Pick<WorkspaceData, OperationalSection | "staff" | "participants" | "checkoutAvailable">>(`/organizations/${organizationId}/operations`);
  },
  saveOperation<S extends OperationalSection>(organizationId: number, section: S, payload: Record<string, unknown>, id?: string) {
    const path = `/organizations/${organizationId}/operations/${section}`;
    return authenticatedRequest<WorkspaceData[S][number] & { temporaryPassword?: string }>(id ? `${path}/${id}` : path, {
      method: id ? "PATCH" : "POST", body: JSON.stringify(payload),
    });
  },
  createLessonSeries(organizationId: number, lesson: Record<string, unknown>, weeks: number) {
    return authenticatedRequest<WorkspaceData["schedule"]>(`/organizations/${organizationId}/operations/schedule/series`, {
      method: "POST", body: JSON.stringify({ lesson, weeks }),
    });
  },
  checkout(organizationId: number, id: string, sync = false) {
    return authenticatedRequest<PaymentRecord>(`/organizations/${organizationId}/payments/${id}/checkout${sync ? "/sync" : ""}`, { method: "POST" });
  },
  deleteOperation(organizationId: number, section: OperationalSection, id: string) {
    return authenticatedRequest<void>(`/organizations/${organizationId}/operations/${section}/${id}`, { method: "DELETE" });
  },
  downloadAttachment(organizationId: number, id: string) {
    return authenticatedRequest<{ attachment: string; name: string }>(`/organizations/${organizationId}/operations/documents/${id}/attachment`);
  },
  async dashboardSummary(organizationId: number): Promise<DashboardSummary> {
    return authenticatedRequest<DashboardSummary>(`/organizations/${organizationId}/dashboard-summary`);
  },
};
