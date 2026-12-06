import { CalendarDays, ChevronDown, Search } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { SectionId } from "../../../entities/workspace/model/types";
import { PageHeading, StatusBadge } from "../../../shared/ui";

export function OperationalPage({ section }: {
    section: Exclude<SectionId, "automations" | "reports" | "clients">;
}) {
    const { data, setup, toggleTask } = useWorkspace();
    if (!data || !setup)
        return null;
    const config: Record<string, {
        title: string;
        desc: string;
        headers: string[];
        rows: string[][];
    }> = {
        schedule: { title: "Расписание", desc: "Занятость команды и предстоящие записи.", headers: ["ВРЕМЯ", "ЗАПИСЬ", "КЛИЕНТ / ОБЪЕКТ", "ОТВЕТСТВЕННЫЙ", "СТАТУС"], rows: data.schedule.map(x => [x.time, x.title, x.client, x.specialist, x.status === "done" ? "Завершено" : x.status === "waiting" ? "Ожидает" : "Подтверждено"]) },
        groups: { title: setup.entities.find(e => e.section === "groups")?.plural || "Группы и услуги", desc: "Направления работы, расписание и участники.", headers: ["НАЗВАНИЕ", "ОТВЕТСТВЕННЫЙ", "УЧАСТНИКИ", "РАСПИСАНИЕ", "СТАТУС"], rows: data.groups.map(x => [x.name, x.lead, `${x.members} человек`, x.schedule, x.status === "active" ? "Активна" : "Набор"]) },
        team: { title: "Сотрудники", desc: "Команда, роли и доступность специалистов.", headers: ["СОТРУДНИК", "РОЛЬ", "ПОЧТА", "ДОСТУПНОСТЬ"], rows: data.team.map(x => [x.name, x.role, x.email, x.status === "active" ? "На месте" : "Отсутствует"]) },
        payments: { title: "Оплаты", desc: "Поступления и платежи, которые требуют внимания.", headers: ["КЛИЕНТ", "ЗА ЧТО", "СУММА", "ДАТА", "СТАТУС"], rows: data.payments.map(x => [x.client, x.purpose, `₽ ${x.amount.toLocaleString("ru-RU")}`, x.date, x.status === "paid" ? "Оплачено" : x.status === "pending" ? "Ожидает" : "Просрочено"]) },
        documents: { title: "Документы", desc: "Файлы, сроки действия и связанные клиенты.", headers: ["ДОКУМЕНТ", "ВЛАДЕЛЕЦ", "ТИП", "ЗАГРУЖЕН", "СОСТОЯНИЕ"], rows: data.documents.map(x => [x.name, x.owner, x.type, x.uploadedAt, x.status === "valid" ? "В порядке" : x.status === "expiring" ? "Скоро истекает" : "Проверить"]) },
        tasks: { title: "Задачи", desc: "Договорённости и важные дела команды.", headers: ["ГОТОВО", "ЗАДАЧА", "ДЕТАЛИ", "СРОК", "ПРИОРИТЕТ"], rows: data.tasks.map(x => [x.done ? "done" : "open", x.title, x.detail, x.due, x.priority === "high" ? "Важно" : "Обычный"]) },
    };
    const item = config[section];
    return <><PageHeading eyebrow={section === "schedule" ? "ПЛАНИРОВАНИЕ" : "РАБОЧЕЕ ПРОСТРАНСТВО"} title={item.title} description={item.desc}/><div className="toolbar"><div className="search-field"><Search size={16}/><input placeholder={`Поиск: ${item.title.toLowerCase()}`}/></div><button className="button secondary">Фильтры <ChevronDown size={15}/></button><span className="toolbar-count">{item.rows.length} записей</span></div><div className="panel table-panel"><div className="table-scroll"><table><thead><tr>{item.headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{item.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{section === "tasks" && j === 0 ? <input type="checkbox" checked={cell === "done"} aria-label="Отметить выполненным" onChange={() => toggleTask(data.tasks[i].id)}/> : section === "tasks" && j === 1 ? <b className={row[0] === "done" ? "task-done" : ""}>{cell}</b> : section === "payments" && j === 4 ? <StatusBadge value={cell} tone={cell === "Оплачено" ? "green" : cell === "Просрочено" ? "amber" : "blue"}/> : section === "documents" && j === 4 ? <StatusBadge value={cell} tone={cell === "В порядке" ? "green" : cell === "Скоро истекает" ? "amber" : "blue"}/> : section === "schedule" && j === 4 ? <StatusBadge value={cell} tone={cell === "Завершено" ? "green" : cell === "Ожидает" ? "amber" : "blue"}/> : cell}</td>)}</tr>)}</tbody></table></div>{item.rows.length === 0 && <div className="empty-state">В базе пока нет записей этого раздела.</div>}</div>{section === "schedule" && <div className="calendar-note"><CalendarDays size={17}/><span>Расписание появится, когда этот раздел будет подключён к базе данных.</span></div>}</>;
}
