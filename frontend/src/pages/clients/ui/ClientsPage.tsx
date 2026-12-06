import { useMemo, useState } from "react";
import { ArrowRight, Plus, Search, X } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { PageHeading, StatusBadge } from "../../../shared/ui";

export function ClientsPage() {
  const { data, setup, addClient } = useWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modal, setModal] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [segment, setSegment] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const allClients = data?.clients ?? [];
  const clients = useMemo(() => allClients.filter(client => {
    const matchesText = `${client.name} ${client.contact} ${client.email} ${client.segment}`.toLowerCase().includes(search.toLowerCase());
    return matchesText && (statusFilter === "all" || client.status === statusFilter);
  }), [allClients, search, statusFilter]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      await addClient({ name, contact: phone, email, segment });
      setModal(false);
      setName("");
      setPhone("");
      setEmail("");
      setSegment("");
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Не удалось сохранить клиента.");
    } finally {
      setSaving(false);
    }
  };

  return <>
    <PageHeading eyebrow="КЛИЕНТСКАЯ БАЗА" title="Клиенты" description="Контакты, история и важные детали о ваших клиентах." action={<button className="button primary" onClick={() => { setSaveError(""); setModal(true); }}><Plus size={17}/> Добавить клиента</button>} />
    <div className="toolbar">
      <div className="search-field"><Search size={16}/><input aria-label="Поиск клиентов" placeholder="Найти клиента…" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <select className="button secondary" aria-label="Фильтр по статусу" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
        <option value="all">Все статусы</option><option value="new">Новые</option><option value="active">Активные</option><option value="attention">Требуют внимания</option><option value="archived">Архив</option>
      </select>
      <span className="toolbar-count">{clients.length} из {allClients.length} записей</span>
    </div>
    <div className="panel table-panel">
      <div className="table-scroll"><table><thead><tr><th>КЛИЕНТ</th><th>КОНТАКТЫ</th><th>СЕГМЕНТ</th><th>СТАТУС</th><th>ОБНОВЛЁН</th><th /></tr></thead>
        <tbody>{clients.map(client => <tr key={client.id}>
          <td><WorkspaceLink className="table-person" to={organizationHref(`/clients/${client.id}`, setup?.organizationId)}><span className="person-avatar">{client.name.split(" ").map(part => part[0]).join("")}</span><b>{client.name}</b></WorkspaceLink></td>
          <td>{client.contact || "—"}<small className="cell-sub">{client.email}</small></td>
          <td>{client.segment || "—"}</td>
          <td><StatusBadge value={client.status === "active" ? "Активен" : client.status === "new" ? "Новый" : client.status === "attention" ? "Внимание" : "Архив"} tone={client.status === "active" ? "green" : client.status === "new" ? "blue" : "amber"} /></td>
          <td>{client.updatedAt === new Date().toISOString().slice(0, 10) ? "Сегодня" : client.updatedAt || "—"}</td>
          <td><WorkspaceLink className="text-link" aria-label={`Открыть ${client.name}`} to={organizationHref(`/clients/${client.id}`, setup?.organizationId)}>Открыть <ArrowRight size={14}/></WorkspaceLink></td>
        </tr>)}</tbody>
      </table></div>
      {clients.length === 0 && <div className="empty-state">{allClients.length === 0 ? "В базе пока нет клиентов. Добавьте первую запись." : "Клиенты по заданным условиям не найдены."}</div>}
    </div>
    {modal && <div className="modal-backdrop" onClick={() => !saving && setModal(false)}>
      <form className="modal-card" onSubmit={submit} onClick={event => event.stopPropagation()}>
        <button type="button" className="modal-close icon-button" aria-label="Закрыть" onClick={() => setModal(false)}><X size={18}/></button>
        <span className="eyebrow">НОВАЯ ЗАПИСЬ</span><h2>Добавить клиента</h2>
        {saveError && <p className="server-inline" role="alert">{saveError}</p>}
        <label>Имя<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Имя и фамилия" /></label>
        <label>Телефон<input maxLength={50} value={phone} onChange={event => setPhone(event.target.value)} placeholder="+7 900 000-00-00" /></label>
        <label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.ru" /></label>
        <label>Группа или сегмент<input maxLength={100} value={segment} onChange={event => setSegment(event.target.value)} placeholder="Например, постоянный клиент" /></label>
        <button className="button primary full" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить клиента"} {!saving && <ArrowRight size={16}/>}</button>
      </form>
    </div>}
  </>;
}
