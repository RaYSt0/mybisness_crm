import { useState } from "react";
import { ArrowRight, ChevronDown, Plus } from "lucide-react";
import { WorkspaceLink } from "./WorkspaceLink";

export function QuickActions() { const [open, setOpen] = useState(false); return <div className="quick-action-wrap"><button className="quick-action-trigger" onClick={() => setOpen(!open)}><Plus size={16}/> Быстрые действия <ChevronDown size={14}/></button>{open && <div className="quick-popover">{[{ label: "Добавить клиента", to: "/clients" }, { label: "Создать запись", to: "/schedule" }, { label: "Создать группу или услугу", to: "/groups" }, { label: "Добавить сотрудника", to: "/team" }, { label: "Загрузить документ", to: "/documents" }].map(x => <WorkspaceLink onClick={() => setOpen(false)} key={x.to} to={x.to}>{x.label}<ArrowRight size={14}/></WorkspaceLink>)}</div>}</div>; }
