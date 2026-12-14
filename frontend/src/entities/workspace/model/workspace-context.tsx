// WorkspaceContext — единое состояние рабочего пространства между страницами.
// Серверные данные приходят через workspaceApi; draft и UI-status хранятся в React state.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { useAuth } from "../../auth/model/auth-context";
import { emptyDraft, initialSetup } from "../lib/factory";
import { isWorkspaceApiConfigured, workspaceApi } from "../api/workspaceApi";
import type { BusinessCategory, ClientRecord, DashboardSummary, OperationalSection, PaymentRecord, PersistedWorkspace, RegistrationDraft, SectionId, WorkspaceData, WorkspaceRole, WorkspaceSetup } from "./types";

// Публичный контракт workspace-контекста для страниц: данные, состояния и действия пользователя.
interface WorkspaceContextValue {
  draft: RegistrationDraft;
  setDraft: (draft: RegistrationDraft) => void;
  setup: WorkspaceSetup | null;
  data: WorkspaceData | null;
  ready: boolean;
  summary: DashboardSummary | null;
  serverConnected: boolean;
  canManage: boolean;
  role: WorkspaceRole;
  createLessonSeries: (lesson: Record<string, unknown>, weeks: number) => Promise<void>;
  serverMessage: string;
  startConfiguration: (category: BusinessCategory, description: string) => void;
  updateSetup: (setup: WorkspaceSetup) => void;
  completeSetup: () => Promise<number>;
  reset: () => void;
  addClient: (value: { name: string; contact: string; email: string; segment: string; customFields?: Record<string, string> }) => Promise<void>;
  updateClient: (id: string, value: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note" | "customFields">>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  saveOperation: <S extends OperationalSection>(section: S, payload: Record<string, unknown>, id?: string) => Promise<WorkspaceData[S][number] & { temporaryPassword?: string }>;
  checkoutPayment: (id: string, sync?: boolean) => Promise<PaymentRecord>;
  deleteOperation: (section: OperationalSection, id: string) => Promise<void>;
  toggleAutomation: (id: string) => void;
  enabledSections: SectionId[];
  allowedSections: SectionId[] | undefined;
}

// null по умолчанию позволяет useWorkspace сообщить о забытом WorkspaceProvider.
const Context = createContext<WorkspaceContextValue | null>(null);
const emptyData: WorkspaceData = { clients: [], schedule: [], groups: [], team: [], payments: [], documents: [], tasks: [] };

/** Читает ID организации из query string и отбрасывает некорректные значения. */
function organizationIdFromUrl(): number | null {
  const raw = new URLSearchParams(window.location.search).get("organization_id");
  if (!raw || !/^[0-9]+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Центральный store workspace: загружает серверные данные и отдаёт их всем страницам. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const location = useLocation();
  const organizationQuery = new URLSearchParams(location.search).get("organization_id");
  const [draft, setDraft] = useState<RegistrationDraft>(emptyDraft);
  const [persisted, setPersisted] = useState<PersistedWorkspace | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverMessage, setServerMessage] = useState("");
  const [ready, setReady] = useState(false);

  const hasOpenCheckout = persisted?.data.payments.some(payment =>
    payment.checkout?.status === "pending" || payment.checkout?.status === "waiting_for_capture" || payment.checkout?.status === "creating",
  );
  const paymentOrganizationId = persisted?.setup.organizationId;
  useEffect(() => {
    if (!paymentOrganizationId || !hasOpenCheckout) return;
    let active = true;
    async function refreshPayments() {
      if (document.visibilityState !== "visible" || !paymentOrganizationId) return;
      try {
        const { payments } = await workspaceApi.listOperations(paymentOrganizationId);
        if (active) setPersisted(current => {
          if (current?.setup.organizationId !== paymentOrganizationId) return current;
          const byId = new Map(payments.map(item => [item.id, item]));
          return { ...current, data: { ...current.data, payments: current.data.payments.map(item => {
            const updated = byId.get(item.id);
            return item.checkout && updated?.checkout && item.checkout.status !== "succeeded" ? updated : item;
          }) } };
        });
      } catch {
        // The next poll and the explicit status check can retry.
      }
    }
    const timer = window.setInterval(() => void refreshPayments(), 12000);
    window.addEventListener("focus", refreshPayments);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshPayments);
    };
  }, [hasOpenCheckout, paymentOrganizationId]);

  // При смене аккаунта/organization_id перечитываем конфигурацию, клиентов и сводку из API.
  useEffect(() => {
    let active = true;
    if (!authReady) return () => { active = false; };
    if (!user || user.must_change_password) {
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
    setPersisted(current => current?.setup.organizationId === organizationId ? current : null);
    setSummary(null);
    setServerConnected(false);
    setServerMessage("");
    if (!isWorkspaceApiConfigured) {
      setServerMessage("Адрес FastAPI не настроен. Проверьте frontend/.env и перезапустите Vite.");
      setReady(true);
      return () => { active = false; };
    }
    void workspaceApi.loadConfiguration(organizationId).then(async configuration => {
      const allowedSections = configuration.allowed_sections ?? undefined;
      const canReadClients = allowedSections?.includes("clients") ?? configuration.role !== "teacher";
      const [clients, dashboard, operations] = await Promise.all([
        canReadClients ? workspaceApi.listClients(organizationId) : Promise.resolve([]),
        canReadClients ? workspaceApi.dashboardSummary(organizationId) : Promise.resolve(null),
        workspaceApi.listOperations(organizationId),
      ]);
      if (!active) return;
      const setup = { ...configuration.configuration, organizationId, configurationVersion: configuration.version };
      setDraft({ ownerName: setup.ownerName, email: setup.email, businessName: setup.businessName });
      setPersisted({ setup, canManage: configuration.can_manage ?? true, role: configuration.role ?? "owner", allowedSections, data: { ...operations, clients } });
      setSummary(dashboard);
      setServerConnected(true);
      setServerMessage("");
      setReady(true);
    }).catch(cause => {
      if (!active) return;
      setPersisted(null);
      setServerMessage(cause instanceof Error ? cause.message : "Не удалось загрузить рабочее пространство с сервера.");
      setReady(true);
    });
    return () => { active = false; };
  }, [authReady, user?.id, user?.must_change_password, organizationQuery]);

  // Формирует временный frontend draft после onboarding; на этом этапе организации в БД ещё может не быть.
  const startConfiguration = (category: BusinessCategory, description: string) => {
    setPersisted({ setup: initialSetup(draft, category, description), data: { ...emptyData } });
    setServerMessage("");
  };

  // Сохраняет изменения конструктора: локальный draft до создания организации или PUT после него.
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

  // Завершает onboarding: создаёт организацию, сохраняет конфигурацию и перечитывает серверную сводку.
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

  // Сбрасывает workspace UI при выходе и возвращает адрес приложения к регистрации.
  const reset = () => {
    setDraft(emptyDraft);
    setPersisted(null);
    setSummary(null);
    setServerConnected(false);
    setServerMessage("");
    window.history.replaceState(null, "", "/register");
  };

  // CRUD клиентов всегда сначала ждёт ответ backend; только затем меняет React-state.
  const addClient = async (value: { name: string; contact: string; email: string; segment: string; customFields?: Record<string, string> }) => {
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

  // PATCH выполняется на сервере; локальный список и dashboard обновляются после ответа.
  const updateClient = async (
    id: string,
    value: Partial<Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note" | "customFields">>,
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

  // DELETE выполняется на сервере; после успеха запись убирается из списка и пересчитывается сводка.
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

  async function saveOperation<S extends OperationalSection>(section: S, payload: Record<string, unknown>, id?: string) {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId) throw new Error("Сначала создайте рабочее пространство");
    const response = await workspaceApi.saveOperation(organizationId, section, payload, id);
    const { temporaryPassword, ...saved } = response;
    if (section === "team") reloadStaff(organizationId);
    setPersisted(current => {
      if (!current || current.setup.organizationId !== organizationId) return current;
      const records = current.data[section];
      return { ...current, data: { ...current.data, [section]: id
        ? records.map(record => record.id === id ? saved : record)
        : [saved, ...records] } };
    });
    return { ...saved, temporaryPassword } as typeof response;
  }

  async function checkoutPayment(id: string, sync = false) {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId) throw new Error("Сначала откройте рабочее пространство");
    try {
      const updated = await workspaceApi.checkout(organizationId, id, sync);
      setPersisted(current => current?.setup.organizationId === organizationId
        ? { ...current, data: { ...current.data, payments: current.data.payments.map(previous => previous.id === id ? updated : previous) } }
        : current);
      return updated;
    } catch (error) {
      // The provider may have accepted the request before the connection failed.
      const snapshot = await workspaceApi.listOperations(organizationId).catch(() => null);
      const updated = snapshot?.payments.find(payment => payment.id === id);
      if (updated?.checkout) setPersisted(current => current?.setup.organizationId === organizationId
        ? { ...current, data: { ...current.data, payments: current.data.payments.map(previous => previous.id === id ? updated : previous) } }
        : current);
      throw error;
    }
  }

  async function createLessonSeries(lesson: Record<string, unknown>, weeks: number) {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId) throw new Error("Сначала создайте рабочее пространство");
    const created = await workspaceApi.createLessonSeries(organizationId, lesson, weeks);
    setPersisted(current => current?.setup.organizationId === organizationId
      ? { ...current, data: { ...current.data, schedule: [...created, ...current.data.schedule] } }
      : current);
  }

  async function deleteOperation(section: OperationalSection, id: string) {
    const organizationId = persisted?.setup.organizationId;
    if (!organizationId) throw new Error("Сначала создайте рабочее пространство");
    await workspaceApi.deleteOperation(organizationId, section, id);
    if (section === "team") reloadStaff(organizationId);
    setPersisted(current => {
      if (!current || current.setup.organizationId !== organizationId) return current;
      return { ...current, data: { ...current.data, [section]: current.data[section].filter(record => record.id !== id) } };
    });
  }

  function reloadStaff(organizationId: number) {
    void workspaceApi.listOperations(organizationId).then(({ staff }) => {
      setPersisted(current => current?.setup.organizationId === organizationId
        ? { ...current, data: { ...current.data, staff } } : current);
    }).catch(() => setServerMessage("Карточка сохранена. Обновите страницу для получения списка аккаунтов."));
  }

  // Автоматизация является частью конфигурации workspace и сохраняется через updateSetup/API.
  const toggleAutomation = (id: string) => {
    if (!persisted) return;
    updateSetup({ ...persisted.setup, automations: persisted.setup.automations.map(item => item.id === id ? { ...item, enabled: !item.enabled } : item) });
  };
  const role = persisted?.role ?? "owner";
  const allowedSections = persisted?.allowedSections;
  const enabledSections = useMemo<SectionId[]>(() => {
    const sections = role === "teacher" ? ["schedule", "tasks"] as SectionId[]
      : persisted?.setup.entities.filter(entity => entity.enabled).map(entity => entity.section) ?? [];
    return [...new Set(sections)].filter(section => !allowedSections || allowedSections.includes(section));
  }, [persisted, role, allowedSections]);
  // Один объект-контракт передаётся всем дочерним страницам и компонентам.
  const value: WorkspaceContextValue = {
    draft, setDraft, setup: persisted?.setup ?? null, data: persisted?.data ?? null, ready,
    summary, serverConnected, role, canManage: persisted?.canManage ?? true, serverMessage, startConfiguration, updateSetup, completeSetup, reset,
    addClient, updateClient, deleteClient, saveOperation, deleteOperation, checkoutPayment, createLessonSeries, toggleAutomation, enabledSections, allowedSections,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Хук чтения workspace-контекста с проверкой наличия провайдера. */
export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return context;
}
