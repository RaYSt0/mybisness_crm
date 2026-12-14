import "./calendar.css";
import "../../../shared/styles/record-forms.css";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { localDate } from "../../../entities/workspace/lib/notifications";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { workspaceApi } from "../../../entities/workspace/api/workspaceApi";
import type { OperationalSection, PaymentRecord, TeamMember, WorkspaceData } from "../../../entities/workspace/model/types";
import { EmployeeSections } from "./EmployeeSections";
import { PageHeading } from "../../../shared/ui";

type Field = {
  key: string;
  label: string;
  kind?: string;
  options?: Record<string, string>;
  required?: boolean;
  initial?: string | number;
};
const field = (key: string, label: string, required = false, kind = "text"): Field => ({ key, label, kind, required });
const choice = (key: string, label: string, options: Record<string, string>): Field => ({ key, label, options });
const config: Record<OperationalSection, { title: string; fields: Field[] }> = {
  schedule: { title: "Расписание", fields: [
    field("title", "Название", true), field("date", "Дата", true, "date"), field("time", "Время", true, "time"),
    { ...field("duration", "Минут", true, "number"), initial: 60 }, field("client", "Клиент"), field("specialist", "Ответственный"),
    choice("status", "Статус", { waiting: "Ожидает", confirmed: "Подтверждена", done: "Завершена" }),
  ] },
  groups: { title: "Группы и услуги", fields: [
    field("name", "Название", true), field("lead", "Ответственный"), { ...field("members", "Участники", true, "number"), initial: 0 },
    field("schedule", "Расписание"), choice("status", "Статус", { recruiting: "Набор", active: "Активна" }),
  ] },
  team: { title: "Сотрудники", fields: [
    field("name", "Имя", true), field("role", "Должность", true), field("email", "Почта", true, "email"),
    choice("status", "Статус", { active: "Работает", away: "Отсутствует" }),
  ] },
  payments: { title: "Оплаты", fields: [
    field("client", "Клиент", true), field("purpose", "Назначение", true), field("amount", "Сумма, ₽", true, "number"), field("date", "Дата", true, "date"),
    choice("status", "Статус", { pending: "Ожидается", paid: "Оплачено", overdue: "Просрочено" }),
  ] },
  documents: { title: "Документы", fields: [
    field("name", "Название", true), field("owner", "Владелец", true), field("type", "Тип", true),
    field("uploadedAt", "Дата загрузки", true, "date"), field("expiresAt", "Действует до", false, "date"),
    choice("status", "Статус", { review: "На проверке", valid: "В порядке", expiring: "Скоро истекает" }),
  ] },
  tasks: { title: "Задачи", fields: [
    field("title", "Название", true), field("detail", "Описание"), field("due", "Срок", true, "date"),
    choice("priority", "Приоритет", { normal: "Обычный", high: "Высокий", low: "Низкий" }),
    field("done", "Выполнена", false, "checkbox"), field("client", "Клиент"),
  ] },
};

function encodeFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

function display(item: Field, value: unknown): string {
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  return item.options?.[String(value)] ?? (value == null || value === "" ? "—" : String(value));
}

export function OperationalPage({ section }: { section: OperationalSection }) {
  return <RecordList key={section} section={section} />;
}

function RecordList({ section }: { section: OperationalSection }) {
  const { setup, data, role, saveOperation, deleteOperation, checkoutPayment } = useWorkspace();
  const { user } = useAuth();
  const [ownTasks, setOwnTasks] = useState(false);
  const [taskStatus, setTaskStatus] = useState("all");
  const today = localDate();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  function setSearch(value: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set("q", value);
      else next.delete("q");
      return next;
    }, { replace: true });
  }
  const [selected, setSelected] = useState<WorkspaceData[OperationalSection][number] | null>(null);
  const [credential, setCredential] = useState<{ email: string; password: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [preferredPaymentMode, setPaymentMode] = useState<"online" | "manual">("online");
  const paymentMode = data?.checkoutAvailable ? preferredPaymentMode : "manual";
  const [selectedClient, setSelectedClient] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { title, fields } = config[section];
  const editFields = section === "groups" ? fields.filter(item => item.key !== "members") : fields;
  const canEdit = role !== "teacher" && (section !== "team" || role === "owner");
  const editing = canEdit && (params.get("action") === "new" || selected !== null);
  const records = data?.[section] ?? [];
  const visible = records.filter(record => {
    if (section === "tasks" && ownTasks && (!("assigneeId" in record) || record.assigneeId !== user?.id)) return false;
    if (section === "tasks" && "done" in record) {
      if (taskStatus === "open" && record.done) return false;
      if (taskStatus === "done" && !record.done) return false;
      if (taskStatus === "overdue" && (record.done || record.due >= today)) return false;
    }
    return Object.values(record).some(value => String(value).toLowerCase().includes(search.trim().toLowerCase()));
  });
  const draft = selected as unknown as Record<string, string | number | boolean | null> | null;
  const customFields = setup?.entities.find(item => item.section === section)?.fields.filter(field => field.custom) ?? [];
  const existingFields = (selected as { customFields?: Record<string, string> } | null)?.customFields ?? {};
  const linksClient = ["schedule", "payments", "documents", "tasks"].includes(section);
  const organizationId = setup?.organizationId;

  function setCreating(open: boolean) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (open) next.set("action", "new");
      else next.delete("action");
      return next;
    }, { replace: true });
  }

  async function perform(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось выполнить действие"); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform(async () => {
      const payload = Object.fromEntries(editFields.map(item => {
        const value = form.get(item.key);
        if (item.kind === "checkbox") return [item.key, value === "on"];
        if (item.kind === "number") return [item.key, Number(value)];
        if (item.key === "expiresAt" && !value) return [item.key, null];
        return [item.key, value];
      }));
      if (section === "payments" && !selected) {
        const customer = data?.clients.find(client => client.id === selectedClient);
        if (!customer) throw new Error("Выберите клиента из списка");
        payload.client = customer.name;
        payload.clientId = customer.id;
        payload.status = paymentMode === "online" ? "pending" : form.get("status");
      }
      payload.customFields = { ...existingFields, ...Object.fromEntries(customFields.map(field => [field.id, String(form.get(field.id) ?? "")])) };
      if (linksClient && (section !== "payments" || selected)) payload.clientId = form.get("clientId") || null;
      if (section === "groups") {
        const ids = form.getAll("participantIds").map(Number);
        const previous = selected && "members" in selected ? selected : undefined;
        if (ids.length || previous?.participantIds?.length || !previous?.members) {
          payload.participantIds = ids;
          payload.members = ids.length;
        }
      }
      if (section === "team") {
        payload.accessRole = form.get("accessRole") || null;
        payload.visibleSections = payload.accessRole ? form.getAll("visibleSections") : null;
      }
      if (section === "tasks") payload.assigneeId = Number(form.get("assigneeId")) || null;
      const file = form.get("file");
      if (file instanceof File && file.size) {
        if (file.size > 2 * 1024 * 1024) throw new Error("Выберите файл до 2 МБ");
        payload.attachment = await encodeFile(file);
        payload.attachmentName = file.name;
      }
      const saved = await saveOperation(section, payload, selected?.id);
      if (section === "team" && saved.temporaryPassword) {
        setCredential({ email: String(payload.email), password: saved.temporaryPassword });
      }
      setSelected(null);
      if (params.get("action") === "new") setCreating(false);
      if (section === "payments" && !selected && paymentMode === "online") {
        try {
          const checkout = await checkoutPayment(saved.id);
          setNotice(checkout.checkout?.url ? "Счёт сохранён. Скопируйте ссылку в строке оплаты." : "Счёт сохранён. Проверьте статус в строке оплаты.");
        } catch (error) {
          throw new Error(`Счёт сохранён. ${error instanceof Error ? error.message : "Не удалось получить ссылку."}`);
        }
      }
    });
  }

  async function download(id: string) {
    if (!organizationId) return;
    await perform(async () => {
      const file = await workspaceApi.downloadAttachment(organizationId, id);
      const bytes = Uint8Array.from(atob(file.attachment), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function create() {
    setError("");
    setNotice("");
    setSelectedClient("");
    setPaymentMode("online");
    setSelected(null);
    setCreating(true);
  }

  const titleNew = section === "payments" ? "Выставить счёт" : section === "team" ? "Добавить сотрудника" : "Добавить запись";

  return <>
    <PageHeading eyebrow="РАБОЧЕЕ ПРОСТРАНСТВО" title={setup?.entities.find(item => item.section === section && item.enabled)?.plural ?? title}
      description={section === "payments" ? "Выставляйте счета и следите за поступлениями." : section === "team" ? "Карточки команды и доступ к рабочему пространству." : undefined}
      action={canEdit && <button className="button primary" disabled={busy || !organizationId} onClick={create}>{titleNew}</button>} />
    {notice && <p className="record-notice" role="status">{notice}</p>}
    {!editing && error && <p role="alert" className="server-inline">{error}</p>}
    <div className="toolbar"><div className="search-field"><input aria-label="Поиск записей" placeholder="Поиск записей…" value={search} onChange={event => setSearch(event.target.value)} /></div>
      {section === "tasks" && <label>Статус задач <select value={taskStatus} onChange={event => setTaskStatus(event.target.value)}><option value="all">Все задачи</option><option value="open">В работе</option><option value="overdue">Просроченные</option><option value="done">Выполненные</option></select></label>}
      {section === "tasks" && role !== "teacher" && <label><input type="checkbox" checked={ownTasks} onChange={event => setOwnTasks(event.target.checked)} /> Только мои</label>}
    </div>
    <div className="panel table-panel"><div className="table-scroll"><table>
      <thead><tr>{fields.map(item => <th key={item.key}>{item.label}</th>)}{customFields.map(field => <th key={field.id}>{field.label}</th>)}{section === "tasks" && role !== "teacher" && <th>Исполнитель</th>}
      {section === "team" && <th>Доступ</th>}{canEdit && <th>Действия</th>}</tr></thead>
      <tbody>{visible.map(record => {
        const values = record as unknown as Record<string, unknown>;
        const payment = section === "payments" ? record as PaymentRecord : undefined;
        return <tr key={record.id}>
          {fields.map(item => <td key={item.key}>
            {section === "tasks" && item.key === "done"
              ? <input type="checkbox" aria-label={`Выполнена: ${values.title}`} checked={Boolean(values.done)} disabled={busy} onChange={event => { const done = event.target.checked; void perform(() => saveOperation(section, { done }, record.id)); }} />
              : payment && item.key === "status" && payment.checkout
                ? <>{payment.status === "paid" ? "Оплачено" : payment.checkout.status === "canceled" ? "Ссылка отменена" : "Ожидает подтверждения"}{payment.checkout.test && <small className="cell-sub">Тестовый платёж</small>}</>
                : display(item, values[item.key])}
          </td>)}
          {customFields.map(field => <td key={field.id}>{(values.customFields as Record<string, string> | undefined)?.[field.id] || "—"}</td>)}
          {section === "tasks" && role !== "teacher" && <td>{data?.staff?.find(account => account.id === values.assigneeId)?.name ?? "Не назначен"}</td>}
          {section === "team" && <td>{values.accessRole === "admin" ? "Администратор" : values.accessRole === "teacher" ? "Преподаватель" : "Без доступа"}</td>}
          {canEdit && <td><div className="detail-actions">
            {payment && payment.status !== "paid" && (payment.checkout?.url ? <>
              <a className="button secondary" href={payment.checkout.url} target="_blank" rel="noopener noreferrer">Открыть ссылку</a>
              <button className="button secondary" disabled={busy} onClick={() => void perform(async () => {
                await navigator.clipboard.writeText(payment.checkout!.url!);
                setNotice("Ссылка скопирована.");
              })}>Скопировать</button>
            </> : (!payment.checkout || ["creating", "canceled"].includes(payment.checkout.status)) && data?.checkoutAvailable && <button className="button secondary" disabled={busy} onClick={() => void perform(async () => {
              await checkoutPayment(payment.id);
            })}>Получить ссылку</button>)}
            {payment?.checkout && ["pending", "waiting_for_capture"].includes(payment.checkout.status) && <button className="button secondary" disabled={busy} onClick={() => void perform(async () => {
              const updated = await checkoutPayment(payment.id, true);
              setNotice(updated.status === "paid" ? "Оплата подтверждена." : "Подтверждённой оплаты пока нет.");
            })}>Проверить оплату</button>}
            {!payment?.checkout && <button className="button secondary" disabled={busy} onClick={() => { setError(""); setSelected(record); }}>Изменить</button>}
            {Boolean(values.hasAttachment) && <button className="button secondary" disabled={busy} onClick={() => void download(record.id)}>Скачать</button>}
            {!payment?.checkout && <button className="button danger" disabled={busy} onClick={() => {
              if (window.confirm("Удалить запись?")) void perform(() => deleteOperation(section, record.id));
            }}>Удалить</button>}
          </div></td>}
        </tr>;
      })}</tbody>
    </table></div>{visible.length === 0 && <p className="empty-state">{records.length ? "Записи не найдены." : "Пока нет записей. Добавьте первую."}</p>}</div>
    {editing && <div className="modal-backdrop"><form className="modal-card record-form" role="dialog" aria-modal="true" aria-labelledby="operation-form-title" onSubmit={submit}>
      <header className="record-form-header"><span className="record-form-kicker">{title}</span>
        <h2 id="operation-form-title">{selected ? section === "payments" ? "Изменить счёт" : "Изменить запись" : titleNew}</h2>
      </header>
      {error && <p role="alert" className="server-inline">{error}</p>}
      <div className="record-form-section">
      {section === "payments" && !selected && <>
        <label>Клиент<select required value={selectedClient} onChange={event => setSelectedClient(event.target.value)}>
          <option value="">Выберите клиента</option>
          {data?.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
        </select></label>
        <label>Как принять оплату<select value={paymentMode} onChange={event => setPaymentMode(event.target.value as "online" | "manual")}>
          <option value="online" disabled={!data?.checkoutAvailable}>Ссылка ЮKassa</option><option value="manual">Учесть вручную</option>
        </select></label>
        {!data?.checkoutAvailable && <p className="record-form-hint">Онлайн-оплата пока не подключена. Поступление можно учесть вручную.</p>}
      </>}
      {editFields.filter(item => section !== "payments" || selected || (item.key !== "client" && (item.key !== "status" || paymentMode === "manual"))).map(item => <label key={item.key}>{section === "payments" && item.key === "date" ? paymentMode === "online" && !selected ? "Срок оплаты" : "Дата" : item.label}
        {item.options ? <select name={item.key} defaultValue={String(draft?.[item.key] ?? (section === "payments" && item.key === "status" && paymentMode === "manual" ? "paid" : Object.keys(item.options)[0]))}>{Object.entries(item.options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
          : item.kind === "checkbox" ? <input name={item.key} type="checkbox" defaultChecked={Boolean(draft?.[item.key])} />
          : <input name={item.key} type={item.kind} required={item.required} min={item.key === "duration" ? 1 : 0} step={item.key === "amount" ? "0.01" : undefined} defaultValue={String(draft?.[item.key] ?? item.initial ?? (section === "payments" && item.key === "date" ? today : ""))} />}
      </label>)}
      {customFields.map(field => <label key={field.id}>{field.label}<input name={field.id} maxLength={1000} defaultValue={existingFields[field.id] ?? ""} /></label>)}
      {linksClient && (section !== "payments" || selected) && <label>Связать с карточкой клиента
        <select name="clientId" defaultValue={String(draft?.clientId ?? "")}>
          <option value="">Без связи</option>
          {draft?.clientId && !data?.clients.some(client => client.id === draft.clientId) && <option value={String(draft.clientId)}>Ранее связанный клиент</option>}
          {data?.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
        </select>
      </label>}
      </div>
      {section === "team" && <EmployeeSections key={selected?.id ?? "new"} employee={selected ? selected as TeamMember : undefined} />}
      {section === "tasks" && <label>Исполнитель
        <select name="assigneeId" required defaultValue={String(draft?.assigneeId ?? user?.id ?? "")}>
          <option value="">Выберите сотрудника</option>
          {data?.staff?.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </label>}
      {section === "groups" && <fieldset className="calendar-participants"><legend>Участники группы</legend>
        {data?.clients.map(client => <label className="calendar-toggle" key={client.id}>
          <input type="checkbox" name="participantIds" value={client.id}
            defaultChecked={Boolean(selected && "participantIds" in selected && selected.participantIds?.includes(Number(client.id)))} />{client.name}
        </label>)}
        {!data?.clients.length && <small>Сначала добавьте клиентов.</small>}
      </fieldset>}
      {section === "documents" && <label>Файл до 2 МБ<input type="file" name="file" /></label>}
      <div className="record-form-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setSelected(null); setError(""); setCreating(false); }}>Отмена</button>
        <button className="button primary" disabled={busy}>{busy ? "Сохраняем…" : section === "payments" && !selected ? paymentMode === "online" ? "Создать счёт и ссылку" : "Записать оплату" : "Сохранить"}</button>
      </div>
    </form></div>}
    {credential && <div className="modal-backdrop">
      <section className="modal-card record-form" role="dialog" aria-modal="true" aria-labelledby="employee-password-title">
        <h2 id="employee-password-title">Аккаунт сотрудника создан</h2>
        <p>Передайте сотруднику почту и временный пароль. При первом входе он задаст свой пароль. После закрытия окна временный пароль больше не отображается.</p>
        <label>Почта<input value={credential.email} readOnly /></label>
        <label>Временный пароль<input value={credential.password} readOnly autoComplete="off" /></label>
        <div className="record-form-actions">
          <button type="button" className="button secondary" onClick={() => void navigator.clipboard.writeText(credential.password).then(() => setNotice("Пароль скопирован.")).catch(() => setNotice("Выделите и скопируйте пароль из поля."))}>Скопировать пароль</button>
          <button type="button" className="button primary" onClick={() => { setCredential(null); setNotice(""); }}>Готово</button>
        </div>
        {notice && <p role="status">{notice}</p>}
      </section>
    </div>}
  </>;
}
