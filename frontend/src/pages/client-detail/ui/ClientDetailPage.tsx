import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { ClientRecord } from "../../../entities/workspace/model/types";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";
import { DetailRow, PageHeading } from "../../../shared/ui";

type ClientDraft = Pick<ClientRecord, "name" | "contact" | "email" | "status" | "segment" | "note">;

const toDraft = (client: ClientRecord): ClientDraft => ({
  name: client.name,
  contact: client.contact,
  email: client.email,
  status: client.status,
  segment: client.segment,
  note: client.note,
});

export function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, setup, updateClient, deleteClient } = useWorkspace();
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
    <div className="detail-grid">
      <section className="panel detail-panel">
        <h2>Контактная информация</h2>
        <DetailRow label="Телефон" value={client.contact || "Не указан"} />
        <DetailRow label="Почта" value={client.email || "Не указана"} />
        <DetailRow label="Статус" value={client.status === "active" ? "Активный клиент" : client.status === "new" ? "Новый" : client.status === "attention" ? "Требует внимания" : "Архив"} />
        <DetailRow label="Сегмент" value={client.segment || "Не указан"} />
        <DetailRow label="Заметка" value={client.note || "Нет заметки"} />
      </section>
      <section className="panel detail-panel">
        <h2>История и дела</h2>
        <div className="timeline">
          <div><i /><b>Добавлен в рабочее пространство</b><small>{client.updatedAt} · запись загружена из базы</small></div>
          <div><i /><b>Документы и оплаты</b><small>Связанные разделы появятся после подключения их к данным</small></div>
        </div>
      </section>
    </div>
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
        <label>Заметка<textarea maxLength={5000} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
        <div className="detail-actions">
          <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(false)}>Отмена</button>
          <button className="button primary" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить изменения"}</button>
        </div>
      </form>
    </div>}
  </>;
}
