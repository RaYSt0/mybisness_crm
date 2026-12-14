// Страница одной клиентской записи. ID берётся из route params, данные — из workspace-контекста.
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { ClientRecord } from "../../../entities/workspace/model/types";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { DetailRow, PageHeading } from "../../../shared/ui";

// Поля формы редактирования: это editable-часть записи без ID и дат сервера.
type ClientDraft = Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note" | "customFields">;

// Копирует серверную запись в локальный черновик формы, не меняя объект из общего списка.
const toDraft = (client: ClientRecord): ClientDraft => ({
  name: client.name,
  contact: client.contact,
  email: client.email,
  status: client.status,
  segment: client.segment,
  note: client.note,
  customFields: client.customFields ?? {},
});

/** Карточка клиента: просмотр полей, PATCH-редактирование и DELETE с подтверждением. */
export function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, setup, enabledSections, updateClient, deleteClient } = useWorkspace();
  const customFields = setup?.entities.find(item => item.section === "clients")?.fields.filter(field => field.custom) ?? [];
  const client = data?.clients.find(item => item.id === id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ClientDraft | null>(client ? toDraft(client) : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (client) setDraft(toDraft(client));
  }, [client]);

  if (!client || !draft) {
    return <div className="empty-state">Клиент не найден <WorkspaceLink to={organizationHref("/clients", setup?.organizationId)}>Вернуться к списку</WorkspaceLink></div>;
  }

  // PATCH вызывается через контекст; ошибка остаётся видимой в форме, успешный ответ закрывает её.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await updateClient(client.id, draft);
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить клиента.");
    } finally {
      setSaving(false);
    }
  };

  // Перед DELETE просим подтверждение; после успешного ответа возвращаемся к списку.
  const remove = async () => {
    if (!window.confirm(`Удалить клиента «${client.name}»? Это действие нельзя отменить.`)) return;
    setSaving(true);
    setError("");
    try {
      await deleteClient(client.id);
      navigate(organizationHref("/clients", setup?.organizationId), { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось удалить клиента.");
      setSaving(false);
    }
  };

  // Верх карточки содержит навигацию и действия; ниже показываются поля и форма редактирования.
  return <>
    <WorkspaceLink className="back-link" to={organizationHref("/clients", setup?.organizationId)}>← Все клиенты</WorkspaceLink>
    <PageHeading
      eyebrow="КАРТОЧКА КЛИЕНТА"
      title={client.name}
      description={client.segment || "Карточка клиента рабочего пространства"}
      action={<div className="detail-actions">
        <button className="button secondary" onClick={() => { setDraft(toDraft(client)); setError(""); setEditing(true); }}>Изменить данные</button>
        <button className="button danger" disabled={saving} onClick={() => void remove()}>{saving ? "Удаляем…" : "Удалить"}</button>
      </div>}
    />
    {error && <p className="server-inline" role="alert">{error}</p>}
    {/* Основные данные клиента и пояснение по пока не подключённым документам/оплатам. */}
    <div className="detail-grid">
      <section className="panel detail-panel">
        <h2>Контактная информация</h2>
        <DetailRow label="Телефон" value={client.contact || "Не указан"} />
        <DetailRow label="Почта" value={client.email || "Не указана"} />
        <DetailRow label="Статус" value={client.status === "active" ? "Активный клиент" : client.status === "new" ? "Новый" : client.status === "attention" ? "Требует внимания" : "Архив"} />
        <DetailRow label="Сегмент" value={client.segment || "Не указан"} />
        {customFields.map(field => <DetailRow key={field.id} label={field.label} value={client.customFields?.[field.id] || "—"} />)}
        <DetailRow label="Заметка" value={client.note || "Нет заметки"} />
      </section>
      <section className="panel detail-panel">
        <h2>Связанные записи</h2>
        <div className="timeline">
          <div><i /><b>Последнее изменение</b><small>{client.updatedAt}</small></div>
          {([
            ["schedule", "Расписание", data?.schedule.filter(item => item.clientId === client.id || item.participantIds?.includes(Number(client.id))).map(item => item.title)],
            ["tasks", "Задачи", data?.tasks.filter(item => item.clientId === client.id).map(item => item.title)],
            ["documents", "Документы", data?.documents.filter(item => item.clientId === client.id).map(item => item.name)],
            ["payments", "Оплаты", data?.payments.filter(item => item.clientId === client.id).map(item => item.purpose)],
          ] as const).filter(([section]) => enabledSections.includes(section)).map(([section, title, records]) => <div key={section}><i />
            <WorkspaceLink to={`/${section}`}><b>{title}</b></WorkspaceLink>
            <small>{records?.length ? records.join(" · ") : "Пока нет связанных записей"}</small>
          </div>)}
        </div>
      </section>
    </div>
    {/* Черновик формы отправляется PATCH; backend остаётся источником истины для результата. */}
    {editing && <div className="modal-backdrop" onClick={() => !saving && setEditing(false)}>
      <form className="modal-card" onSubmit={submit} onClick={event => event.stopPropagation()}>
        <span className="eyebrow">КАРТОЧКА КЛИЕНТА</span>
        <h2>Изменить данные</h2>
        {error && <p className="server-inline" role="alert">{error}</p>}
        <label>Имя<input required maxLength={100} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Телефон<input maxLength={50} value={draft.contact} onChange={event => setDraft({ ...draft, contact: event.target.value })} /></label>
        <label>Email<input type="email" value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} /></label>
        <label>Статус<select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as ClientRecord["status"] })}>
          <option value="new">Новый</option><option value="active">Активный</option><option value="attention">Требует внимания</option><option value="archived">Архив</option>
        </select></label>
        <label>Сегмент<input maxLength={100} value={draft.segment} onChange={event => setDraft({ ...draft, segment: event.target.value })} /></label>
        {customFields.map(field => <label key={field.id}>{field.label}
          <input maxLength={1000} value={draft.customFields?.[field.id] ?? ""} onChange={event => setDraft({ ...draft, customFields: { ...draft.customFields, [field.id]: event.target.value } })} />
        </label>)}
        <label>Заметка<textarea maxLength={5000} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
        <div className="detail-actions">
          <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(false)}>Отмена</button>
          <button className="button primary" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить изменения"}</button>
        </div>
      </form>
    </div>}
  </>;
}
