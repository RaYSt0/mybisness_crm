import { useState, type FormEvent } from "react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { SuggestedItem } from "../../../entities/workspace/model/types";
import { PageHeading } from "../../../shared/ui";

const triggers = { document: "Заканчивается документ", task: "Подходит срок задачи", payment: "Просрочена оплата" } as const;

export function AutomationsPage() {
  const { setup, updateSetup, toggleAutomation, canManage: canEdit } = useWorkspace();
  const [editing, setEditing] = useState<Partial<SuggestedItem> | null>(null);
  if (!setup) return null;
  const { automations } = setup;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!setup || !editing) return;
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title")).trim();
    if (!title) return;
    const rule: SuggestedItem = {
      id: editing.id ?? crypto.randomUUID(), title, detail: String(values.get("detail")).trim(),
      enabled: editing.enabled ?? true, trigger: values.get("trigger") as SuggestedItem["trigger"],
      days: Number(values.get("days")),
    };
    updateSetup({ ...setup, automations: editing.id ? automations.map(item => item.id === rule.id ? rule : item) : [...automations, rule] });
    setEditing(null);
  }
  return <>
    <PageHeading eyebrow="ПОВТОРЯЮЩИЕСЯ ДЕЛА" title="Автоматизации" description="Правила показывают напоминания внутри рабочего пространства."
      action={canEdit && <button className="button primary" onClick={() => setEditing({})}>Новое правило</button>} />
    <div className="automation-list">{automations.map(item => <section key={item.id} className="panel automation-card">
      <h3>{item.title}</h3>
      <p>{item.trigger ? triggers[item.trigger] : "Выберите условие для напоминаний"}{item.trigger && item.trigger !== "payment" ? ` · за ${item.days ?? 0} дн.` : ""}</p>
      <p>{item.detail}</p>
      {canEdit && <div className="detail-actions">
        <button className={`switch ${item.enabled ? "on" : ""}`} aria-pressed={item.enabled} aria-label={item.enabled ? "Отключить автоматизацию" : "Включить автоматизацию"} onClick={() => toggleAutomation(item.id)}><i /></button>
        <button className="button secondary" onClick={() => setEditing(item)}>Изменить</button>
        <button className="button danger" onClick={() => { if (window.confirm("Удалить правило?")) updateSetup({ ...setup, automations: automations.filter(value => value.id !== item.id) }); }}>Удалить</button>
      </div>}
    </section>)}</div>
    {!automations.length && <p className="empty-state">Пока нет правил.</p>}
    {editing && <div className="modal-backdrop"><form className="modal-card" onSubmit={submit}>
      <h2>{editing.id ? "Изменить правило" : "Новое правило"}</h2>
      <label>Название<input name="title" required maxLength={100} defaultValue={editing.title} /></label>
      <label>Условие<select name="trigger" defaultValue={editing.trigger}>{Object.entries(triggers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>За сколько дней<input type="number" name="days" min={0} max={365} defaultValue={editing.days ?? 14} required /></label>
      <label>Текст уведомления<input name="detail" required maxLength={200} defaultValue={editing.detail} /></label>
      <div className="detail-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>Отмена</button><button className="button primary">Сохранить</button></div>
    </form></div>}
  </>;
}
