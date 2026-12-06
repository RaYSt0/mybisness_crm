import type { BusinessCategory, ClientRecord, DashboardSummary, WorkspaceSetup } from "../model/types";
import { API_URL, authenticatedRequest } from "../../auth/api/authApi";
export const isWorkspaceApiConfigured = Boolean(API_URL);

interface OrganizationResponse { id: number }
export interface OrganizationSummary { id: number; name: string; business_type: BusinessCategory }
interface ApiClient {
  id: number; name: string; contact: string | null; email: string | null;
  status: ClientRecord["status"]; segment: string | null; note: string | null;
  created_at: string; updated_at: string;
}
interface WorkspaceResponse { organization_id: number; version: number; configuration: WorkspaceSetup }
interface ApiClientList { items: ApiClient[]; total: number }
interface ApiOrganizationList { items: OrganizationSummary[]; total: number }

function toClient(value: ApiClient): ClientRecord {
  return {
    id: String(value.id), name: value.name, contact: value.contact ?? "", email: value.email ?? "",
    status: value.status, segment: value.segment ?? "", note: value.note ?? "",
    updatedAt: value.updated_at.slice(0, 10),
  };
}

function modulesFor(setup: WorkspaceSetup): string[] {
  return [...new Set(setup.entities.filter(item => item.enabled).map(item => item.section))];
}

export const workspaceApi = {
  async listOrganizations(): Promise<OrganizationSummary[]> {
    const value = await authenticatedRequest<ApiOrganizationList>("/organizations?limit=100");
    return value.items;
  },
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
  async saveConfiguration(organizationId: number, setup: WorkspaceSetup): Promise<number> {
    const value = await authenticatedRequest<WorkspaceResponse>(`/organizations/${organizationId}/workspace`, {
      method: "PUT", body: JSON.stringify({ configuration: setup }),
    });
    return value.version;
  },
  async loadConfiguration(organizationId: number): Promise<WorkspaceResponse> {
    return authenticatedRequest<WorkspaceResponse>(`/organizations/${organizationId}/workspace`);
  },
  async listClients(organizationId: number): Promise<ClientRecord[]> {
    const value = await authenticatedRequest<ApiClientList>(`/organizations/${organizationId}/clients?limit=100`);
    return value.items.map(toClient);
  },
  async addClient(organizationId: number, client: Omit<ClientRecord, "id" | "updatedAt">): Promise<ClientRecord> {
    const value = await authenticatedRequest<ApiClient>(`/organizations/${organizationId}/clients`, {
      method: "POST",
      body: JSON.stringify({
        name: client.name, contact: client.contact || null, email: client.email || null,
        status: client.status, segment: client.segment || null, note: client.note || null,
      }),
    });
    return toClient(value);
  },
  async updateClient(
    organizationId: number,
    clientId: string,
    client: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note">>,
  ): Promise<ClientRecord> {
    const payload = Object.fromEntries(
      Object.entries(client).map(([key, value]) => [
        key,
        value === "" && ["contact", "email", "segment", "note"].includes(key) ? null : value,
      ]),
    );
    const value = await authenticatedRequest<ApiClient>(
      `/organizations/${organizationId}/clients/${clientId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
    );
    return toClient(value);
  },
  async deleteClient(organizationId: number, clientId: string): Promise<void> {
    await authenticatedRequest<void>(`/organizations/${organizationId}/clients/${clientId}`, {
      method: "DELETE",
    });
  },
  async dashboardSummary(organizationId: number): Promise<DashboardSummary> {
    return authenticatedRequest<DashboardSummary>(`/organizations/${organizationId}/dashboard-summary`);
  },
};
