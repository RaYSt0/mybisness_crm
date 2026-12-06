import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { useAuth } from "../../auth/model/auth-context";
import { emptyDraft, initialSetup } from "../lib/factory";
import { isWorkspaceApiConfigured, workspaceApi } from "../api/workspaceApi";
import type { BusinessCategory, ClientRecord, DashboardSummary, PersistedWorkspace, RegistrationDraft, SectionId, WorkspaceData, WorkspaceSetup } from "./types";

interface WorkspaceContextValue {
  draft: RegistrationDraft;
  setDraft: (draft: RegistrationDraft) => void;
  setup: WorkspaceSetup | null;
  data: WorkspaceData | null;
  ready: boolean;
  summary: DashboardSummary | null;
  serverConnected: boolean;
  serverMessage: string;
  startConfiguration: (category: BusinessCategory, description: string) => void;
  updateSetup: (setup: WorkspaceSetup) => void;
  completeSetup: () => Promise<number>;
  reset: () => void;
  addClient: (value: { name: string; contact: string; email: string; segment: string }) => Promise<void>;
  updateClient: (id: string, value: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note">>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  toggleTask: (id: string) => void;
  toggleAutomation: (id: string) => void;
  enabledSections: SectionId[];
}

const Context = createContext<WorkspaceContextValue | null>(null);
const emptyData: WorkspaceData = { clients: [], schedule: [], groups: [], team: [], payments: [], documents: [], tasks: [] };

function organizationIdFromUrl(): number | null {
  const raw = new URLSearchParams(window.location.search).get("organization_id");
  if (!raw || !/^[0-9]+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const location = useLocation();
  const [draft, setDraft] = useState<RegistrationDraft>(emptyDraft);
  const [persisted, setPersisted] = useState<PersistedWorkspace | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverMessage, setServerMessage] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (!authReady) return () => { active = false; };
    if (!user) {
      setPersisted(null);
      setReady(true);
      return () => { active = false; };
    }
    const organizationId = organizationIdFromUrl();
    if (!organizationId) {
      setDraft(current => ({ ...current, ownerName: user.full_name, email: user.email }));
      setReady(true);
      return () => { active = false; };
    }
    setReady(false);
    setServerMessage("");
    if (!isWorkspaceApiConfigured) {
      setServerMessage("Адрес FastAPI не настроен. Проверьте frontend/.env и перезапустите Vite.");
      setReady(true);
      return () => { active = false; };
    }
    void Promise.all([
      workspaceApi.loadConfiguration(organizationId),
      workspaceApi.listClients(organizationId),
      workspaceApi.dashboardSummary(organizationId),
    ]).then(([configuration, clients, dashboard]) => {
      if (!active) return;
      const setup = { ...configuration.configuration, organizationId, configurationVersion: configuration.version };
      setDraft({ ownerName: setup.ownerName, email: setup.email, businessName: setup.businessName });
      setPersisted({ setup, data: { ...emptyData, clients } });
      setSummary(dashboard);
      setServerConnected(true);
      setServerMessage("");
      setReady(true);
    }).catch(cause => {
      if (!active) return;
      setServerMessage(cause instanceof Error ? cause.message : "Не удалось загрузить рабочее пространство с сервера.");
      setReady(true);
    });
    return () => { active = false; };
  }, [authReady, user?.id, location.search]);

  const startConfiguration = (category: BusinessCategory, description: string) => {
    setPersisted({ setup: initialSetup(draft, category, description), data: { ...emptyData } });
    setServerMessage("");
  };

  const updateSetup = (setup: WorkspaceSetup) => {
    const organizationId = setup.organizationId;
    if (!organizationId) {
      setPersisted(current => current ? { ...current, setup } : current);
      return;
    }
    if (!isWorkspaceApiConfigured) {
      setServerMessage("Адрес FastAPI не настроен. Изменения не сохранены.");
      return;
    }
    void workspaceApi.saveConfiguration(organizationId, setup).then(version => {
      setPersisted(current => current ? { ...current, setup: { ...setup, configurationVersion: version } } : current);
      setServerConnected(true);
      setServerMessage("");
    }).catch(cause => {
      setServerMessage(cause instanceof Error ? cause.message : "Не удалось сохранить настройки в базе данных.");
    });
  };

  const completeSetup = async (): Promise<number> => {
    if (!persisted) throw new Error("Сначала завершите настройку рабочего пространства.");
    if (!isWorkspaceApiConfigured) throw new Error("FastAPI не настроен. Проверьте frontend/.env и перезапустите Vite.");
    let organizationId = persisted.setup.organizationId;
    if (!organizationId) {
      organizationId = await workspaceApi.createOrganization(persisted.setup);
      const setupWithId = { ...persisted.setup, organizationId };
      setPersisted({ ...persisted, setup: setupWithId });
      const query = new URLSearchParams(window.location.search);
      query.set("organization_id", String(organizationId));
      window.history.replaceState(null, "", `${window.location.pathname}?${query.toString()}`);
    }
    try {
      const version = await workspaceApi.saveConfiguration(organizationId, { ...persisted.setup, organizationId });
      const [clients, dashboard] = await Promise.all([
        workspaceApi.listClients(organizationId),
        workspaceApi.dashboardSummary(organizationId),
      ]);
      const setup = { ...persisted.setup, organizationId, configurationVersion: version };
      setPersisted({ setup, data: { ...emptyData, clients } });
      setDraft({ ownerName: setup.ownerName, email: setup.email, businessName: setup.businessName });
      setSummary(dashboard);
      setServerConnected(true);
      setServerMessage("");
      return organizationId;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось создать рабочее пространство в базе данных.";
      setServerConnected(false);
      setServerMessage(message);
      throw new Error(message);
    }
  };

  const reset = () => {
    setDraft(emptyDraft);
    setPersisted(null);
    setSummary(null);
    setServerConnected(false);
    setServerMessage("");
    window.history.replaceState(null, "", "/register");
  };

  const addClient = async (value: { name: string; contact: string; email: string; segment: string }) => {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId || !isWorkspaceApiConfigured) throw new Error("Рабочее пространство не подключено к базе данных.");
    const created = await workspaceApi.addClient(organizationId, {
      ...value, status: "new", note: "Добавлен из рабочего пространства.",
    });
    setPersisted(current => current ? { ...current, data: { ...current.data, clients: [created, ...current.data.clients] } } : current);
    setServerConnected(true);
    setServerMessage("");
    void workspaceApi.dashboardSummary(organizationId).then(setSummary).catch(() => {
      setServerMessage("Клиент сохранён, но не удалось обновить сводку dashboard.");
    });
  };

  const updateClient = async (
    id: string,
    value: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note">>,
  ) => {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId || !isWorkspaceApiConfigured) throw new Error("Рабочее пространство не подключено к базе данных.");
    const updated = await workspaceApi.updateClient(organizationId, id, value);
    setPersisted(current => current
      ? { ...current, data: { ...current.data, clients: current.data.clients.map(client => client.id === id ? updated : client) } }
      : current);
    setServerConnected(true);
    setServerMessage("");
    try {
      setSummary(await workspaceApi.dashboardSummary(organizationId));
    } catch {
      setServerMessage("Изменения сохранены, но не удалось обновить сводку dashboard.");
    }
  };

  const deleteClient = async (id: string) => {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId || !isWorkspaceApiConfigured) throw new Error("Рабочее пространство не подключено к базе данных.");
    await workspaceApi.deleteClient(organizationId, id);
    setPersisted(current => current
      ? { ...current, data: { ...current.data, clients: current.data.clients.filter(client => client.id !== id) } }
      : current);
    setServerConnected(true);
    setServerMessage("");
    try {
      setSummary(await workspaceApi.dashboardSummary(organizationId));
    } catch {
      setServerMessage("Клиент удалён, но не удалось обновить сводку dashboard.");
    }
  };

  const toggleTask = (id: string) => {
    setPersisted(current => current ? { ...current, data: { ...current.data, tasks: current.data.tasks.map(task => task.id === id ? { ...task, done: !task.done } : task) } } : current);
  };
  const toggleAutomation = (id: string) => {
    if (!persisted) return;
    updateSetup({ ...persisted.setup, automations: persisted.setup.automations.map(item => item.id === id ? { ...item, enabled: !item.enabled } : item) });
  };
  const enabledSections = useMemo(() => persisted?.setup.entities.filter(entity => entity.enabled).map(entity => entity.section).filter((value, index, all) => all.indexOf(value) === index) ?? [], [persisted]);
  const value: WorkspaceContextValue = {
    draft, setDraft, setup: persisted?.setup ?? null, data: persisted?.data ?? null, ready,
    summary, serverConnected, serverMessage, startConfiguration, updateSetup, completeSetup, reset,
    addClient, updateClient, deleteClient, toggleTask, toggleAutomation, enabledSections,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return context;
}
