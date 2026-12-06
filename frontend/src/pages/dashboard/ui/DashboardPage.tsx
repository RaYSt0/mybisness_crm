import { ArrowDownLeft, ArrowRight, Bell, CalendarDays, CreditCard, Plus, Users } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { QuickActions } from "../../../features/workspace-navigation/ui/QuickActions";
import { Metric, PageHeading, StatusBadge } from "../../../shared/ui";

export function DashboardPage() {
    const { setup, data, summary } = useWorkspace();
    if (!setup || !data)
        return null;
    const paid = data.payments.filter(x => x.status === "paid").reduce((sum, item) => sum + item.amount, 0);
    const owed = data.payments.filter(x => x.status !== "paid").reduce((sum, item) => sum + item.amount, 0);
    const slots = data.schedule.slice(0, 3);
    const tasks = data.tasks.filter(task => !task.done).slice(0, 3);
    return <>
    <PageHeading eyebrow={new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date()).toUpperCase()} title={`Доброе утро, ${setup.ownerName.split(" ")[0]} 👋`} description="Сводка показывает данные, сохранённые в вашей базе." action={<WorkspaceLink className="button primary" to="/clients"><Plus size={17}/> Добавить клиента</WorkspaceLink>}/>
    <div className="metrics-grid">
      <Metric icon={Users} label="Клиенты" value={String(summary?.total_clients ?? data.clients.length)} delta={summary ? `${summary.new_clients} новых · ${summary.active_clients} активных` : "Нет серверной сводки"} trend="neutral" tint="purple"/>
      <Metric icon={CalendarDays} label="Записей сегодня" value={String(slots.length)} delta="Расписание ещё не подключено к базе" trend="neutral" tint="blue"/>
      <Metric icon={CreditCard} label="Получено" value={`₽ ${(paid / 1000).toFixed(1)} тыс.`} delta="Платежи из базы данных" trend="neutral" tint="green"/>
      <Metric icon={ArrowDownLeft} label="Нуждаются во внимании" value={String(summary?.attention_clients ?? 0)} delta={`Задолженность: ₽ ${owed.toLocaleString("ru-RU")}`} trend="neutral" tint="amber"/>
    </div>
    <div className="dashboard-grid">
      <section className="panel schedule-panel"><header className="panel-header"><div><h2>План на сегодня</h2><p>Записи из рабочего пространства</p></div><WorkspaceLink className="text-link" to="/schedule">Расписание <ArrowRight size={15}/></WorkspaceLink></header>{slots.length ? <div className="today-list">{slots.map(slot => <div className="today-item" key={slot.id}><span className="time-col">{slot.time}<small>{slot.duration} мин</small></span><span className={`schedule-dot ${slot.color}`}/><div className="today-details"><b>{slot.title}</b><span>{slot.client} · {slot.specialist}</span></div><StatusBadge value={slot.status} tone="blue"/></div>)}</div> : <div className="empty-state">В базе пока нет записей расписания.</div>}</section>
      <section className="panel attention-panel"><header className="panel-header"><div><h2>Задачи</h2><p>Открытые задачи из базы данных</p></div><span className="attention-count">{tasks.length}</span></header>{tasks.length ? <div className="attention-list">{tasks.map((task, index) => <div className="attention-item" key={task.id}><span className={`attention-marker marker-${index}`}><Bell size={15}/></span><div><b>{task.title}</b><span>{task.detail}</span><small>{task.due}</small></div></div>)}</div> : <div className="empty-state">В базе пока нет задач.</div>}<WorkspaceLink className="text-link attention-link" to="/tasks">Все задачи <ArrowRight size={15}/></WorkspaceLink></section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel finance-panel"><header className="panel-header"><div><h2>Финансы</h2><p>Суммы по платежам из базы</p></div><WorkspaceLink className="text-link" to="/payments">Платежи <ArrowRight size={15}/></WorkspaceLink></header><div className="finance-summary"><div><span>Получено</span><b>₽ {paid.toLocaleString("ru-RU")}</b></div><div><span>Ожидается</span><b>₽ {owed.toLocaleString("ru-RU")}</b></div></div>{data.payments.length === 0 && <div className="empty-state">Платежи ещё не подключены к базе.</div>}</section>
      <section className="panel clients-panel"><header className="panel-header"><div><h2>Недавно добавлены</h2><p>Клиенты из базы данных</p></div><WorkspaceLink className="text-link" to="/clients">Все клиенты <ArrowRight size={15}/></WorkspaceLink></header><div className="recent-list">{data.clients.slice(0, 4).map((client, index) => <WorkspaceLink to={`/clients/${client.id}`} className="recent-item" key={client.id}><span className={`person-avatar avatar-${index}`}>{client.name.split(" ").map(x => x[0]).join("")}</span><span className="recent-person"><b>{client.name}</b><small>{client.segment}</small></span><span className="recent-date">{client.updatedAt}</span></WorkspaceLink>)}</div>{data.clients.length === 0 && <div className="empty-state">В базе пока нет клиентов.</div>}</section>
    </div>
    <QuickActions />
  </>;
}
