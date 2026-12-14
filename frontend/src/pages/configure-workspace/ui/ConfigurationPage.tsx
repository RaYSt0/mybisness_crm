import { Navigate, useNavigate } from "react-router";
import { ArrowRight, Check } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { SECTION_LABELS } from "../../../entities/workspace/lib/catalog";
import type { SectionId, WorkspaceSetup } from "../../../entities/workspace/model/types";
import { ConfigList } from "../../../features/workspace-config/ui/ConfigList";
import { Brand } from "../../../widgets/brand/ui/Brand";

export function ConfigurationPage() {
    const { setup, updateSetup } = useWorkspace();
    const navigate = useNavigate();
    if (!setup)
        return <Navigate to="/register" replace/>;
    const patch = (fn: (s: WorkspaceSetup) => WorkspaceSetup) => updateSetup(fn(setup));
    const toggle = (kind: "entities" | "processes" | "automations", id: string) => patch(s => ({ ...s, [kind]: s[kind].map(item => item.id === id ? { ...item, enabled: !item.enabled } : item) }));
    const availableSections = (Object.keys(SECTION_LABELS) as SectionId[]).filter(section => !setup.entities.some(item => item.section === section));
    const addSection = availableSections.length > 0 ? () => {
        const requested = window.prompt(availableSections.map((section, index) => `${index + 1}. ${SECTION_LABELS[section]}`).join("\n"));
        const section = requested ? availableSections[Number(requested) - 1] : undefined;
        if (section) patch(value => ({ ...value, entities: [...value.entities,
            { id: section, name: SECTION_LABELS[section], plural: SECTION_LABELS[section], section, enabled: true, fields: [] },
        ] }));
    } : undefined;
    const addItem = (kind: "processes" | "automations") => patch(s => ({ ...s, [kind]: [...s[kind], { id: crypto.randomUUID(), title: kind === "processes" ? "Новый процесс" : "Новое напоминание", detail: "Нажмите, чтобы уточнить описание", enabled: true }] }));
    return <div className="setup-layout"><header className="setup-header"><Brand /><div className="step-indicator"><span className="step-dot done"><Check size={14}/></span><i className="done"/><span className="step-dot active">2</span><i /><span className="step-dot">3</span></div><span className="muted">Предложенная структура</span></header><main className="config-main"><div className="config-heading"><span className="eyebrow">МЫ РАЗОБРАЛИ ВАШ БИЗНЕС</span><h1>Вот что поможет держать<br />всё под контролем</h1><p>{setup.description || `Подготовили основу для «${setup.businessName}». Отключите лишнее или добавьте своё.`}</p></div><div className="config-columns"><ConfigList title="Сущности" caption="С чем вы работаете" items={setup.entities.map(x => ({ id: x.id, title: x.plural, detail: x.fields.map(f => f.label).slice(0, 3).join(" · "), enabled: x.enabled }))} onToggle={id => toggle("entities", id)} onEdit={id => { const entity = setup.entities.find(x => x.id === id); if (!entity)
        return; const name = window.prompt("Название раздела", entity.plural); if (name)
        patch(s => ({ ...s, entities: s.entities.map(x => x.id === id ? { ...x, plural: name } : x) })); }} onAdd={addSection}/><ConfigList title="Процессы" caption="Повторяющиеся дела" items={setup.processes} onToggle={id => toggle("processes", id)} onEdit={id => editSuggestion(setup, "processes", id, updateSetup)} onAdd={() => addItem("processes")}/><ConfigList title="Автоматизации" caption="Что можно поручить системе" items={setup.automations} onToggle={id => toggle("automations", id)} onEdit={id => editSuggestion(setup, "automations", id, updateSetup)} onAdd={() => addItem("automations")}/></div><div className="config-bottom"><button className="button ghost" onClick={() => navigate("/onboarding")}>Назад</button><div><span className="muted">Вы сможете менять это и после запуска</span><button className="button primary" onClick={() => navigate("/ready")}>Подтвердить конфигурацию <ArrowRight size={17}/></button></div></div></main></div>;
}

export function editSuggestion(setup: WorkspaceSetup, kind: "processes" | "automations", id: string, update: (setup: WorkspaceSetup) => void) { const item = setup[kind].find(x => x.id === id); if (!item)
    return; const title = window.prompt("Название", item.title); if (title)
    update({ ...setup, [kind]: setup[kind].map(x => x.id === id ? { ...x, title } : x) }); }
