// Страница списка клиентов. Она управляет только UI формы и фильтров; CRUD-вызов передаётся в WorkspaceContext.
import "../../../shared/styles/record-forms.css";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowRight, Plus, Search, X } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { PageHeading, StatusBadge } from "../../../shared/ui";

/** Экран клиентской базы: поиск/фильтр, список из API и форма создания записи. */
export function ClientsPage() {
  const { data, setup, addClient } = useWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [params, setParams] = useSearchParams();
  const modal = params.get("action") === "new";
  const setModal = (visible: boolean) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (visible) next.set("action", "new");
    else next.delete("action");
    return next;
  }, { replace: true });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [segment, setSegment] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  // data.clients загружается WorkspaceProvider из FastAPI; здесь не создаются demo-записи.
  const customFields = setup?.entities.find(item => item.section === "clients")?.fields.filter(field => field.custom) ?? [];
  const allClients = data?.clients ?? [];
  const clients = useMemo(() => allClients.filter(client => {
    const matchesText = `${client.name} ${client.contact} ${client.email} ${client.segment}`.toLowerCase().includes(search.toLowerCase());
    return matchesText && (statusFilter === "all" || client.status === statusFilter);
  }), [allClients, search, statusFilter]);

  // Сохраняем через action контекста; закрываем форму только при успешном ответе backend.
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setSaveError("");
    try {
      await addClient({ name, contact: phone, email, segment,
        customFields: Object.fromEntries(customFields.map(field => [field.id, String(form.get(field.id) ?? "")])),
      });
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

  // Основная разметка: заголовок, инструменты поиска, таблица/empty state и модальная форма.
  return <>
    <PageHeading eyebrow="КЛИЕНТСКАЯ БАЗА" title="Клиенты" description="Контакты, история и важные детали о ваших клиентах." action={<button className="button primary" onClick={() => { setSaveError(""); setModal(true); }}><Plus size={17}/> Добавить клиента</button>} />
    {/* Поиск и фильтр работают по уже загруженным записям текущей организации. */}
    <div className="toolbar">
      <div className="search-field"><Search size={16}/><input aria-label="Поиск клиентов" placeholder="Найти клиента…" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <select className="button secondary" aria-label="Фильтр по статусу" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
        <option value="all">Все статусы</option><option value="new">Новые</option><option value="active">Активные</option><option value="attention">Требуют внимания</option><option value="archived">Архив</option>
      </select>
      <span className="toolbar-count">{clients.length} из {allClients.length} записей</span>
    </div>
    {/* Таблица ведёт в карточку записи; пустое состояние различает пустую базу и отсутствие совпадений. */}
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
    {/* Форма создания показывает ошибку API и сохраняет введённые данные при неудаче. */}
    {modal && <div className="modal-backdrop" onClick={() => !saving && setModal(false)}>
      <form className="modal-card record-form" role="dialog" aria-modal="true" aria-labelledby="client-form-title" onSubmit={submit} onClick={event => event.stopPropagation()}>
        <button type="button" className="modal-close icon-button" aria-label="Закрыть" onClick={() => setModal(false)}><X size={18}/></button>
        <header className="record-form-header"><span className="record-form-kicker">Клиенты</span><h2 id="client-form-title">Добавить клиента</h2></header>
        {saveError && <p className="server-inline" role="alert">{saveError}</p>}
        <section className="record-form-section"><h3>Основное</h3><label>Имя<input autoFocus autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Имя и фамилия" /></label>
        </section><section className="record-form-section"><h3>Контакты</h3><div className="record-form-grid"><label>Телефон<input type="tel" autoComplete="tel" maxLength={50} value={phone} onChange={event => setPhone(event.target.value)} placeholder="+7 900 000-00-00" /></label>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.ru" /></label>
        </div></section><details className="record-form-section"><summary>Дополнительно</summary><label>Группа или сегмент<input maxLength={100} value={segment} onChange={event => setSegment(event.target.value)} placeholder="Например, постоянный клиент" /></label>
        {customFields.map(field => <label key={field.id}>{field.label}<input name={field.id} maxLength={1000} /></label>)}
        </details><div className="record-form-actions"><button type="button" className="button secondary" disabled={saving} onClick={() => setModal(false)}>Отмена</button>
        <button className="button primary" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить клиента"} {!saving && <ArrowRight size={16}/>}</button></div>
      </form>
    </div>}
  </>;
}
