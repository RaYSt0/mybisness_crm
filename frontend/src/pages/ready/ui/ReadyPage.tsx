import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { ArrowRight, Check, CheckCircle2 } from "lucide-react";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { Brand } from "../../../widgets/brand/ui/Brand";

export function ReadyPage() { const { setup, completeSetup } = useWorkspace(); const navigate = useNavigate(); const [saving, setSaving] = useState(false); const [error, setError] = useState(""); if (!setup)
    return <Navigate to="/register" replace/>; const items = setup.entities.filter(e => e.enabled); return <div className="ready-layout"><Brand /><div className="ready-card"><div className="ready-icon"><CheckCircle2 size={32}/></div><span className="eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО СОБРАНО</span><h1>Ваша система готова</h1><p>Для «{setup.businessName}» подготовлена структура. После продолжения она будет сохранена в базе данных.</p><div className="ready-list">{items.map(item => <span key={item.id}><Check size={15}/>{item.plural}</span>)}</div>{error && <p className="server-inline" role="alert">{error}</p>}<button className="button primary full" disabled={saving} onClick={async () => { setSaving(true); setError(""); try {
    const id = await completeSetup();
    navigate(`/?organization_id=${id}`);
}
catch (cause) {
    setError(cause instanceof Error ? cause.message : "Не удалось сохранить рабочее пространство.");
}
finally {
    setSaving(false);
} }}>{saving ? "Сохраняем в базе данных…" : "Создать рабочее пространство"} {!saving && <ArrowRight size={17}/>}</button><small className="muted">Структуру можно изменить после сохранения</small></div><div className="setup-footer">FlowBiz · Ваш бизнес. Ваши правила.</div></div>; }
