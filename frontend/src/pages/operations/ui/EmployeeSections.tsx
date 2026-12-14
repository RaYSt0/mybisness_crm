import { useState } from "react";
import { SECTION_LABELS } from "../../../entities/workspace/lib/catalog";
import type { SectionId, TeamMember } from "../../../entities/workspace/model/types";

const teacherSections: SectionId[] = ["schedule", "tasks"];
const adminSections = Object.keys(SECTION_LABELS) as SectionId[];
type EmployeeRole = "teacher" | "admin" | "";

function roleSections(role: EmployeeRole): SectionId[] {
  return role === "teacher" ? teacherSections : role === "admin" ? adminSections : [];
}

export function EmployeeSections({ employee }: { employee?: TeamMember }) {
  const [role, setRole] = useState<EmployeeRole>(employee ? employee.accessRole ?? "" : "teacher");
  const [selected, setSelected] = useState<SectionId[]>(employee?.visibleSections ?? roleSections(role));
  const options = roleSections(role);

  return <section className="record-form-section">
    <h3>Доступ к рабочему пространству</h3>
    <label>Роль в сервисе
      <select name="accessRole" value={role} onChange={event => {
        const value = event.target.value as EmployeeRole;
        setRole(value);
        setSelected(roleSections(value));
      }}>
        <option value="teacher">Преподаватель</option>
        <option value="admin">Администратор</option>
        <option value="">Без доступа</option>
      </select>
    </label>
    {role && <fieldset className="calendar-participants employee-sections">
      <legend>Видимые разделы</legend>
      {options.map(section => <label className="calendar-toggle" key={section}>
        <input type="checkbox" name="visibleSections" value={section} checked={selected.includes(section)}
          onChange={event => {
            const checked = event.target.checked;
            setSelected(current => checked ? [...current, section] : current.filter(value => value !== section));
          }} />
        {SECTION_LABELS[section]}
      </label>)}
    </fieldset>}
    {role && selected.length === 0 && <p className="record-form-hint">У сотрудника пока не будет доступных разделов.</p>}
    <p className="record-form-hint">Преподаватель видит только назначенные ему занятия и задачи. В отчёты попадают данные только из доступных разделов. Для новой почты после сохранения появится временный пароль.</p>
  </section>;
}
