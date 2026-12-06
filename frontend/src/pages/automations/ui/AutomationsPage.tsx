import { ArrowRight, Plus, Sparkles } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import type { SuggestedItem } from "../../../entities/workspace/model/types";
import { PageHeading } from "../../../shared/ui";

export function AutomationsPage() { const { setup, toggleAutomation } = useWorkspace(); if (!setup)
    return null; return <><PageHeading eyebrow="ПОВТОРЯЮЩИЕСЯ ДЕЛА" title="Автоматизации" description="Полезные напоминания, которые помогают ничего не упустить." action={<button className="button primary"><Plus size={16}/> Новое правило</button>}/><div className="automation-intro"><span className="automation-spark"><Sparkles size={19}/></span><div><b>Система помогает помнить о важном</b><p>Управляйте правилами простым переключателем. Их можно изменить в любой момент.</p></div></div><div className="automation-list">{setup.automations.map((item, i) => <AutomationCard item={item} index={i} key={item.id} onToggle={() => toggleAutomation(item.id)}/>)}</div></>; }

export function AutomationCard({ item, index, onToggle }: {
    item: SuggestedItem;
    index: number;
    onToggle: () => void;
}) { return <section className="panel automation-card"><div className="automation-card-top"><span className={`automation-number num-${index % 3}`}>0{index + 1}</span><span className="status-badge violet">{item.enabled ? "Работает" : "Отключено"}</span><button className={`switch ${item.enabled ? "on" : ""}`} aria-label={item.enabled ? "Отключить автоматизацию" : "Включить автоматизацию"} aria-pressed={item.enabled} onClick={onToggle}><i /></button></div><h3>{item.title}</h3><p>{item.detail}</p><div className="automation-flow"><span><small>КОГДА</small>{item.title.toLowerCase()} / условие наступает</span><ArrowRight size={16}/><span><small>СДЕЛАТЬ</small>{item.detail}</span></div></section>; }
