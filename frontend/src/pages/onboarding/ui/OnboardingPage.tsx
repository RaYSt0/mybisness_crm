import { useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, BriefcaseBusiness, CheckCircle2, Dumbbell, GraduationCap, Heart, MapPin, Plus, SprayCan, Wrench, Sparkles } from "lucide-react";
import { BUSINESS_CATEGORIES } from "../../../entities/workspace/lib/catalog";
import type { BusinessCategory } from "../../../entities/workspace/model/types";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { Brand } from "../../../widgets/brand/ui/Brand";

const categoryIcons: Record<string, typeof Sparkles> = { kids: Sparkles, sport: Dumbbell, education: GraduationCap, wellness: Heart, cleaning: SprayCan, field: MapPin, repair: Wrench, other: BriefcaseBusiness };

export function OnboardingPage() {
    const { draft, setDraft, startConfiguration, serverMessage } = useWorkspace();
    const [category, setCategory] = useState<BusinessCategory>("kids");
    const [description, setDescription] = useState("");
    const [custom, setCustom] = useState(false);
    const navigate = useNavigate();
    const submit = (e: React.FormEvent) => { e.preventDefault(); startConfiguration(custom ? "other" : category, description); navigate("/configure"); };
    return <div className="setup-layout"><header className="setup-header"><Brand /><div className="step-indicator"><span className="step-dot active">1</span><i /><span className="step-dot">2</span><i /><span className="step-dot">3</span></div><span className="muted">Настройка рабочего пространства</span></header><main className="setup-main">{serverMessage && <p className="server-banner" role="alert">{serverMessage}</p>}<div className="setup-copy"><span className="eyebrow">ШАГ 1 ИЗ 3 · ЗНАКОМСТВО</span><h1>Чем занимается<br />ваш бизнес{draft.ownerName ? `, ${draft.ownerName.split(" ")[0]}` : ""}?</h1><p>Выберите направление или расскажите своими словами. Мы предложим подходящую структуру, а вы сможете её изменить.</p></div><form onSubmit={submit}><div className="stack-form"><label>Название рабочего пространства<input required maxLength={100} value={draft.businessName} onChange={event => setDraft({ ...draft, businessName: event.target.value })} /></label></div><div className="category-grid">{BUSINESS_CATEGORIES.map(c => { const Icon = categoryIcons[c.id]; return <button type="button" className={`category-card ${category === c.id && !custom ? "selected" : ""}`} key={c.id} onClick={() => { setCategory(c.id); setCustom(false); }}><span className="category-icon"><Icon size={18}/></span><span><b>{c.title}</b><small>{c.description}</small></span>{category === c.id && !custom && <CheckCircle2 className="category-check" size={18}/>}</button>; })}</div><button type="button" className={`custom-choice ${custom ? "selected" : ""}`} onClick={() => setCustom(true)}><span className="category-icon"><Plus size={18}/></span><span><b>Расскажу своими словами</b><small>Подойдёт, если направление не нашлось в списке</small></span>{custom && <CheckCircle2 size={18}/>}</button><label className="business-description">Расскажите немного о работе бизнеса <span className="optional">необязательно</span><textarea rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="Например: у меня детская футбольная секция. 7 тренеров, 14 групп. Хочу следить за расписанием, посещаемостью и оплатами…"/></label><div className="form-actions"><button className="button primary" type="submit">Предложить структуру <ArrowRight size={17}/></button><span className="muted">Потом всё можно будет изменить</span></div></form></main></div>;
}
