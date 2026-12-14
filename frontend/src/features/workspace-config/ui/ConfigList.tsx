import { Check, Plus } from "lucide-react";

export function ConfigList({ title, caption, items, onToggle, onEdit, onAdd }: {
    title: string;
    caption: string;
    items: {
        id: string;
        title: string;
        detail: string;
        enabled: boolean;
    }[];
    onToggle: (id: string) => void;
    onEdit: (id: string) => void;
    onAdd?: () => void;
}) { return <section className="config-card"><header><div><h3>{title}</h3><p>{caption}</p></div><span className="count-pill">{items.filter(x => x.enabled).length}</span></header><div className="config-items">{items.map(item => <div key={item.id} className={`config-item ${item.enabled ? "" : "disabled"}`}><button className="check-toggle" aria-label={item.enabled ? "Отключить" : "Включить"} onClick={() => onToggle(item.id)}>{item.enabled && <Check size={13}/>}</button><button className="config-item-text" onClick={() => onEdit(item.id)}><b>{item.title}</b><small>{item.detail}</small></button><button className="icon-button" aria-label="Изменить" onClick={() => onEdit(item.id)}>···</button></div>)}</div>{onAdd && <button className="add-inline" onClick={onAdd}><Plus size={15}/> Добавить</button>}</section>; }
