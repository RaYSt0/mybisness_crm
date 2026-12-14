import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Activity, Bell, CalendarDays, ChevronDown, ClipboardList, CreditCard, FileText, LayoutDashboard, LogOut, Menu, Search, Settings2, Sparkles, Users, UsersRound, X } from "lucide-react";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { workspaceNotifications } from "../../../entities/workspace/lib/notifications";
import { workspaceApi, type OrganizationSummary } from "../../../entities/workspace/api/workspaceApi";
import { SECTION_LABELS } from "../../../entities/workspace/lib/catalog";
import type { SectionId } from "../../../entities/workspace/model/types";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { Brand } from "../../brand/ui/Brand";

const iconBySection: Record<string, typeof Users> = { clients: Users, schedule: CalendarDays, groups: UsersRound, team: Users, payments: CreditCard, documents: FileText, tasks: ClipboardList, automations: Sparkles, reports: Activity };
const sectionRoutes: Record<SectionId, string> = { clients: "/clients", schedule: "/schedule", groups: "/groups", team: "/team", payments: "/payments", documents: "/documents", tasks: "/tasks", automations: "/automations", reports: "/reports" };

export function WorkspaceShell() { const { setup, data, role, canManage, enabledSections, serverMessage, serverConnected } = useWorkspace(); const { logout, user } = useAuth(); const navigate = useNavigate(); const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"search" | "notifications" | "organizations" | null>(null);
  const [query, setQuery] = useState("");
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [directoryStatus, setDirectoryStatus] = useState("");
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setDialog("search");
      }
      if (event.key === "Escape") setDialog(null);
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
  const notices = workspaceNotifications(data, setup?.automations ?? []);
  const pending = data?.tasks.filter(item => !item.done).length ?? 0;
  function openDirectory() {
    setDialog("organizations");
    setDirectoryStatus("Загружаем пространства…");
    void workspaceApi.listOrganizations().then(items => {
      setOrganizations(items);
      setDirectoryStatus(items.length ? "" : "Пока нет рабочих пространств");
    }).catch(error => setDirectoryStatus(error.message));
  }
  if (!setup)
    return <Navigate to="/onboarding" replace/>; const nav = [...(role === "teacher" ? [] : [{ id: "home", label: "Главная", path: "/", icon: LayoutDashboard }]), ...enabledSections.map(id => ({ id, label: setup.entities.find(e => e.section === id && e.enabled)?.plural || SECTION_LABELS[id], path: sectionRoutes[id], icon: iconBySection[id] || Users })), ...(canManage ? [{ id: "settings", label: "Настроить бизнес", path: "/settings", icon: Settings2 }] : [])]; return <div className="workspace-shell"><aside className={`sidebar ${open ? "open" : ""}`}><div className="sidebar-top"><Brand /><button className="mobile-close icon-button" aria-label="Закрыть меню" onClick={() => setOpen(false)}><X size={19}/></button></div><button className="workspace-switch" onClick={openDirectory}><span className="workspace-avatar">{setup.businessName.slice(0, 1).toUpperCase()}</span><span className="workspace-name"><b>{setup.businessName}</b><small>Рабочее пространство</small></span><ChevronDown size={15}/></button><div className="nav-label">РАБОЧИЙ СТОЛ</div><nav className="main-nav">{nav.map(({ id, label, path, icon: Icon }) => <NavLink key={id} to={organizationHref(path, setup.organizationId)} end={path === "/"} onClick={() => setOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}><Icon size={17}/><span>{label}</span>{id === "tasks" && pending > 0 && <i className="nav-count" aria-hidden="true">{pending}</i>}</NavLink>)}</nav><div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><Sparkles size={16}/></span><b>Подсказка дня</b><p>Начните с расписания — так команде проще понять план.</p></div><div className="profile-row"><span className="profile-avatar">{user?.full_name.slice(0, 1).toUpperCase()}</span><span><b>{user?.full_name}</b><small>{role === "owner" ? "Владелец" : role === "admin" ? "Администратор" : "Преподаватель"}</small></span><button className="icon-button" aria-label="Уведомления" onClick={() => setDialog("notifications")}><Bell size={17}/></button><WorkspaceLink className="icon-button" to="/change-password" title="Изменить пароль" aria-label="Изменить пароль"><Settings2 size={17}/></WorkspaceLink><button className="icon-button" title="Выйти" aria-label="Выйти" onClick={async () => { await logout(); navigate("/login", { replace: true }); }}><LogOut size={17}/></button></div></div></aside>{open && <button className="sidebar-scrim" onClick={() => setOpen(false)} aria-label="Закрыть навигацию"/>}<div className="shell-main"><header className="topbar"><button className="mobile-menu icon-button" aria-label="Открыть меню" onClick={() => setOpen(true)}><Menu size={20}/></button><div className="breadcrumbs"><span>{setup.businessName}</span><span className="crumb-sep">/</span><PageTitle nav={nav}/></div><div className="topbar-actions"><button className="search-trigger" aria-label="Поиск" onClick={() => setDialog("search")}><Search size={16}/><span>Поиск</span><kbd>⌘ K</kbd></button><button className="icon-button notification-button" aria-label="Уведомления" onClick={() => setDialog("notifications")}><Bell size={18}/>{notices.length > 0 && <i />}</button><span className="top-avatar">{user?.full_name.slice(0, 1).toUpperCase()}</span></div></header><main className="page-content">{serverMessage && <p className="server-banner" role="status">{serverMessage}</p>}<Outlet /></main><footer className="workspace-footer">{serverConnected ? `PostgreSQL · организация #${setup.organizationId}` : "Нет активного подключения к базе данных"}<span>FlowBiz · {new Date().getFullYear()}</span></footer></div>
    {dialog && <div className="modal-backdrop" onClick={() => setDialog(null)}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label="Действия рабочего пространства" onClick={event => event.stopPropagation()}>
        <button className="modal-close icon-button" aria-label="Закрыть" onClick={() => setDialog(null)}><X size={18} /></button>
        {dialog === "search" && <>
          <h2>Поиск</h2>
          <input autoFocus aria-label="Поиск по разделам и клиентам" value={query} onChange={event => setQuery(event.target.value)} />
          {nav.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase())).map(item => <WorkspaceLink key={item.id} to={item.path} onClick={() => setDialog(null)}>{item.label}</WorkspaceLink>)}
          {query.trim() && data?.clients.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 10).map(item => <WorkspaceLink key={item.id} to={`/clients/${item.id}`} onClick={() => setDialog(null)}>{item.name}</WorkspaceLink>)}
        </>}
        {dialog === "notifications" && <>
          <h2>Уведомления</h2>
          {notices.length ? notices.map((item, index) => <p key={index}>
            <b>{item.title}</b><br />{item.detail}<br />
            <WorkspaceLink className="text-link" to={item.to} onClick={() => setDialog(null)}>Открыть запись</WorkspaceLink>
          </p>) : <p>Новых напоминаний нет.</p>}
          {canManage && <WorkspaceLink to="/automations" onClick={() => setDialog(null)}>Настроить правила</WorkspaceLink>}
        </>}
        {dialog === "organizations" && <>
          <h2>Рабочие пространства</h2>
          {directoryStatus ? <p role="status">{directoryStatus}</p> : organizations.map(item => <NavLink key={item.id} to={organizationHref("/", item.id)} onClick={() => { setOpen(false); setDialog(null); }}>{item.name}</NavLink>)}
          {role !== "teacher" && <NavLink to="/onboarding" onClick={() => setDialog(null)}>Создать рабочее пространство</NavLink>}
        </>}
      </section>
    </div>}
  </div>; }

export function PageTitle({ nav }: {
    nav: {
        path: string;
        label: string;
    }[];
}) { const loc = useLocation(); return <b>{nav.find(x => x.path === loc.pathname)?.label || "Рабочее пространство"}</b>; }
