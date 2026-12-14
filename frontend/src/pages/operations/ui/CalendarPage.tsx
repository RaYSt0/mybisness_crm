import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { localDate } from "../../../entities/workspace/lib/notifications";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { Attendance, ScheduleItem } from "../../../entities/workspace/model/types";
import { PageHeading } from "../../../shared/ui";
import "./calendar.css";
import "../../../shared/styles/record-forms.css";

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const statuses = { waiting: "Ожидает", confirmed: "Подтверждено", done: "Завершено", cancelled: "Отменено" };
const attendanceLabels = { present: "Присутствовал", absent: "Отсутствовал", excused: "По уважительной причине" };
const dateLabel = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const monthLabel = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" });
const parseDate = (date: string) => new Date(date + "T12:00:00");

export function CalendarPage() {
  const { data, role } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [day, setDay] = useState(localDate);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [employee, setEmployee] = useState("");
  const [showUpcoming, setShowUpcoming] = useState(false);
  const canEdit = role !== "teacher";
  const month = parseDate(day);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1, 12);
  const offset = (firstDay.getDay() + 6) % 7;
  const count = new Date(year, monthIndex + 1, 0).getDate();
  const events = (data?.schedule ?? []).filter(item => !employee || String(item.assigneeId) === employee);
  const byDay = new Map<string, ScheduleItem[]>();
  for (const event of events) {
    const list = byDay.get(event.date) ?? [];
    list.push(event);
    byDay.set(event.date, list);
  }
  const agenda = showUpcoming
    ? events.filter(item => item.date >= day).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(0, 20)
    : (byDay.get(day) ?? []).sort((a, b) => a.time.localeCompare(b.time));
  const selected = data?.schedule.find(item => item.id === selectedId);
  const creating = canEdit && params.get("action") === "new";

  function openNew(open: boolean) {
    setSelectedId(null);
    const next = new URLSearchParams(params);
    if (open) next.set("action", "new");
    else next.delete("action");
    setParams(next, { replace: true });
  }

  return <>
    <PageHeading eyebrow="РАСПИСАНИЕ" title="Календарь занятий" description={canEdit ? "Назначайте сотрудников и добавляйте участников к занятиям." : "Ваши занятия и отметки посещаемости."}
      action={canEdit && <button className="button primary" onClick={() => openNew(true)}>Добавить занятие</button>} />
    <div className="calendar-layout">
      <section className="panel settings-panel" aria-label="Календарь месяца">
        <div className="calendar-toolbar">
          <button type="button" className="button secondary" aria-label="Предыдущий месяц" onClick={() => setDay(localDate(new Date(year, monthIndex - 1, 1)))}>‹</button>
          <strong>{monthLabel.format(month)}</strong>
          <button type="button" className="button secondary" aria-label="Следующий месяц" onClick={() => setDay(localDate(new Date(year, monthIndex + 1, 1)))}>›</button>
          <button type="button" className="button secondary" onClick={() => setDay(localDate())}>Сегодня</button>
        </div>
        {canEdit && <label className="calendar-filter">Ответственный <select value={employee} onChange={event => setEmployee(event.target.value)}>
          <option value="">Все сотрудники</option>
          {data?.staff?.map(account => <option value={account.id} key={account.id}>{account.name}</option>)}
        </select></label>}
        <div className="calendar-grid">
          {weekdays.map(name => <span className="calendar-weekday" key={name}>{name}</span>)}
          {Array.from({ length: offset }, (_, i) => <span aria-hidden="true" key={`blank-${i}`} />)}
          {Array.from({ length: count }, (_, i) => {
            const date = localDate(new Date(year, monthIndex, i + 1));
            const total = byDay.get(date)?.length ?? 0;
            return <button type="button" className="calendar-day" key={date} aria-pressed={day === date}
              aria-label={`${dateLabel.format(parseDate(date))}, занятий: ${total}`} onClick={() => setDay(date)}>
              <span>{i + 1}</span>{total > 0 && <small>{total}</small>}
            </button>;
          })}
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="calendar-toolbar">
          <h2>{showUpcoming ? "Ближайшие занятия" : dateLabel.format(parseDate(day))}</h2>
          <button type="button" className="button secondary" onClick={() => setShowUpcoming(value => !value)}>{showUpcoming ? "Выбранный день" : "Ближайшие"}</button>
        </div>
        {agenda.map(item =>
          <button className="calendar-event" key={item.id} type="button" onClick={() => setSelectedId(item.id)}>
            <b>{showUpcoming && `${dateLabel.format(parseDate(item.date))} · `}{item.time} · {item.title}</b>
            <span>{item.duration} мин · {statuses[item.status]}{item.seriesId && " · Серия"}</span>
            {Boolean(item.participantIds?.length) && <span>Отмечено {Object.keys(item.attendance ?? {}).length} из {item.participantIds?.length}</span>}
            <span>{data?.staff?.find(account => account.id === item.assigneeId)?.name || item.specialist}</span>
          </button>)}
        {!agenda.length && <p className="empty-state">{showUpcoming ? "Предстоящих занятий нет." : "На этот день занятий нет."}</p>}
      </section>
    </div>
    {(creating || selected) && <LessonForm key={selected?.id ?? day} item={selected} date={day} canEdit={canEdit} onClose={() => openNew(false)} />}
  </>;
}

function LessonForm({ item, date, canEdit, onClose }: { item?: ScheduleItem; date: string; canEdit: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const { data, saveOperation, deleteOperation, createLessonSeries, setup } = useWorkspace();
  const [participants, setParticipants] = useState(item?.participantIds?.length ? item.participantIds : item?.clientId ? [Number(item.clientId)] : []);
  const [attendance, setAttendance] = useState(item?.attendance ?? {});
  const [client, setClient] = useState("");
  const [groupId, setGroupId] = useState("");
  const [repeat, setRepeat] = useState(false);
  const readonly = !canEdit && item?.status === "cancelled";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clients = data?.clients.length ? data.clients : data?.participants ?? [];
  const customFields = setup?.entities.find(entity => entity.section === "schedule")?.fields.filter(field => field.custom) ?? [];
  const knownFields = (item as { customFields?: Record<string, string> } | undefined)?.customFields;

  async function perform(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try { await action(); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить занятие"); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const marks = Object.fromEntries(Object.entries(attendance).filter(([id]) => participants.includes(Number(id))));
    const payload: Record<string, unknown> = { status: form.get("status"), attendance: marks };
    if (canEdit) {
      const assigneeId = Number(form.get("assigneeId"));
      const employee = data?.staff?.find(account => account.id === assigneeId);
      Object.assign(payload, {
        title: form.get("title"), date: form.get("date"), time: form.get("time"), duration: Number(form.get("duration")),
        assigneeId, specialist: employee?.name ?? item?.specialist ?? "", participantIds: participants, clientId: null,
        customFields: { ...knownFields, ...Object.fromEntries(customFields.map(field => [field.id, String(form.get(field.id) ?? "")])) },
      });
    }
    if (readonly) return;
    if (!item && repeat) void perform(() => createLessonSeries(payload, Number(form.get("weeks"))));
    else void perform(() => saveOperation("schedule", payload, item?.id));
  }

  return <div className="modal-backdrop">
    <form className="modal-card record-form calendar-form" onSubmit={submit} role="dialog" aria-modal="true" aria-label="Занятие">
      <header className="record-form-header"><span className="record-form-kicker">Расписание</span>
      <h2>{canEdit ? item ? "Изменить занятие" : "Новое занятие" : item?.title}</h2></header>
      {error && <p className="server-inline" role="alert">{error}</p>}
      {canEdit ? <section className="record-form-section"><h3>Время и ответственный</h3>
        <label>Название<input name="title" defaultValue={item?.title} maxLength={200} required /></label>
        <div className="calendar-toolbar">
          <label>Дата<input name="date" type="date" defaultValue={item?.date ?? date} required /></label>
          <label>Начало<input name="time" type="time" defaultValue={item?.time ?? "09:00"} required /></label>
          <label>Минут<input name="duration" type="number" min={1} max={1440} defaultValue={item?.duration ?? 60} required /></label>
        </div>
        <label>Ответственный<select name="assigneeId" required defaultValue={String(item?.assigneeId ?? user?.id ?? "")}>
          <option value="">Выберите сотрудника</option>
          {item?.assigneeId && !data?.staff?.some(account => account.id === item.assigneeId) && <option value={item.assigneeId}>{item.specialist || "Прежний сотрудник"}</option>}
          {data?.staff?.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select></label>
        {!item && <>
          <label className="calendar-toggle"><input type="checkbox" checked={repeat} onChange={event => setRepeat(event.target.checked)} /> Повторять каждую неделю</label>
          {repeat && <label>Сколько занятий, включая первое<input type="number" name="weeks" defaultValue={4} min={2} max={26} required /></label>}
        </>}
        {item?.seriesId && <p className="muted">Изменения применятся к этому занятию серии.</p>}
        {customFields.map(field => <label key={field.id}>{field.label}<input name={field.id} defaultValue={knownFields?.[field.id] ?? ""} maxLength={1000} /></label>)}
      </section> : item && <p>{item.date} · {item.time} · {item.duration} мин.</p>}
      <label>Статус занятия<select name="status" disabled={readonly} defaultValue={item?.status ?? "waiting"}>
        {Object.entries(statuses).filter(([id]) => id !== "cancelled" || canEdit || readonly).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      <section className="record-form-section"><h3>Участники и посещаемость</h3>
      {participants.length > 0 && !readonly && <button className="button secondary" type="button" onClick={() => {
        setAttendance(current => ({ ...Object.fromEntries(participants.map(id => [id, "present" as const])), ...current }));
      }}>Отметить всех без отметки присутствующими</button>}
      {canEdit && Boolean(data?.groups.some(group => group.participantIds?.length)) && <div className="calendar-toolbar">
        <label>Группа<select value={groupId} onChange={event => setGroupId(event.target.value)}>
          <option value="">Выберите группу</option>
          {data?.groups.filter(group => group.participantIds?.length).map(group => <option value={group.id} key={group.id}>{group.name}</option>)}
        </select></label>
        <button type="button" className="button secondary" disabled={!groupId} onClick={() => {
          const group = data?.groups.find(value => value.id === groupId);
          const next = new Set([...participants, ...(group?.participantIds ?? []).filter(id => clients.some(value => Number(value.id) === id))]);
          if (next.size > 100) {
            setError("В занятие можно добавить до 100 участников");
            return;
          }
          setParticipants([...next]);
          setError("");
          setGroupId("");
        }}>Добавить группу</button>
      </div>}
      {canEdit && <div className="calendar-toolbar">
        <label>Клиент<select value={client} onChange={event => setClient(event.target.value)}>
          <option value="">Выберите клиента</option>
          {clients.filter(value => !participants.includes(Number(value.id))).map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
        </select></label>
        <button type="button" className="button secondary" disabled={!client || participants.length >= 100} onClick={() => {
          setParticipants(values => [...values, Number(client)]);
          setClient("");
        }}>Добавить участника</button>
      </div>}
      {participants.map(id => <div className="calendar-toolbar" key={id}>
        <label>{clients.find(value => Number(value.id) === id)?.name ?? `Клиент #${id}`}
          <select disabled={readonly} value={attendance[id] ?? ""} onChange={event => {
            const value = event.target.value as Attendance | "";
            setAttendance(current => {
              const next = { ...current };
              if (value) next[id] = value;
              else delete next[id];
              return next;
            });
          }}>
            <option value="">Нет отметки</option>
            {Object.entries(attendanceLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        {canEdit && <button type="button" className="button secondary" onClick={() => setParticipants(values => values.filter(value => value !== id))}>Убрать</button>}
      </div>)}
      {!participants.length && <p className="muted">Участники ещё не добавлены.</p>}
      </section><div className="record-form-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{readonly ? "Закрыть" : "Отмена"}</button>
        {canEdit && item && <button className="button danger" disabled={busy} type="button" onClick={() => {
          if (window.confirm("Удалить занятие?")) void perform(() => deleteOperation("schedule", item.id));
        }}>Удалить</button>}
        {!readonly && <button className="button primary" disabled={busy}>Сохранить</button>}
      </div>
    </form>
  </div>;
}
