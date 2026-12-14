import { useState } from "react";
import { ArrowRight, ChevronDown, Plus } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { WorkspaceLink } from "./WorkspaceLink";

const actions = [
  { label: "Добавить клиента", section: "clients" },
  { label: "Создать запись", section: "schedule" },
  { label: "Создать группу или услугу", section: "groups" },
  { label: "Добавить сотрудника", section: "team" },
  { label: "Загрузить документ", section: "documents" },
  { label: "Создать задачу", section: "tasks" },
  { label: "Записать оплату", section: "payments" },
] as const;

export function QuickActions() {
  const [open, setOpen] = useState(false);
  const { canManage, enabledSections, role } = useWorkspace();
  const available = actions.filter(action => enabledSections.includes(action.section) && (canManage || action.section !== "team"));
  if (role === "teacher" || !available.length) return null;
  return <div className="quick-action-wrap">
    <button className="quick-action-trigger" onClick={() => setOpen(!open)}><Plus size={16}/> Быстрые действия <ChevronDown size={14}/></button>
    {open && <div className="quick-popover">{available.map(action =>
      <WorkspaceLink onClick={() => setOpen(false)} key={action.section} to={`/${action.section}?action=new`}>
        {action.label}<ArrowRight size={14}/>
      </WorkspaceLink>)}</div>}
  </div>;
}
