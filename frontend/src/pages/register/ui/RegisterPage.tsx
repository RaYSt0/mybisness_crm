import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { Brand } from "../../../widgets/brand/ui/Brand";

export function RegisterPage() {
  const { draft, setDraft } = useWorkspace();
  const { register, error, clearError } = useAuth();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  return <div className="auth-layout">
    <div className="auth-aside"><Brand /><div className="auth-pitch"><span className="eyebrow light">РАБОЧАЯ СИСТЕМА ДЛЯ ВАШЕГО ДЕЛА</span><h1>Порядок в бизнесе начинается с понимания.</h1><p>Опишите, как вы работаете. FlowBiz соберёт удобное рабочее пространство под ваши процессы.</p><div className="quote-card"><div className="quote-dots"><i /><i /><i /></div><div className="quote-lines"><b /><b /><b /></div><span>Ваш бизнес. Ваши правила.</span></div></div><div className="auth-foot">Простая система для ежедневной работы</div></div>
    <div className="auth-content"><div className="auth-mobile-brand"><Brand /></div><div className="form-wrap">
      <span className="eyebrow">НАЧНЁМ С ПРОСТОГО</span><h2>Создайте аккаунт</h2><p className="muted">После регистрации мы настроим рабочее пространство для вашего бизнеса.</p>
      {error && <p className="server-inline" role="alert">{error}</p>}
      <form className="stack-form" onSubmit={async event => {
        event.preventDefault(); setSaving(true); clearError();
        try {
          await register({ full_name: draft.ownerName, email: draft.email, password });
          navigate("/onboarding");
        } catch { /* Ошибка показана через AuthContext. */ }
        finally { setSaving(false); }
      }}>
        <label>Ваше имя<input required minLength={2} maxLength={100} value={draft.ownerName} onChange={event => setDraft({ ...draft, ownerName: event.target.value })} placeholder="Например, Анна" autoComplete="name" /></label>
        <label>Рабочая почта<input required type="email" value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} placeholder="name@company.ru" autoComplete="email" /></label>
        <label>Пароль<input required type="password" minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} placeholder="Минимум 8 символов" autoComplete="new-password" /></label>
        <label>Название бизнеса<input required minLength={1} maxLength={100} value={draft.businessName} onChange={event => setDraft({ ...draft, businessName: event.target.value })} placeholder="Например, студия «Баланс»" /></label>
        <button className="button primary full" type="submit" disabled={saving}>{saving ? "Создаём аккаунт…" : <>Продолжить <ArrowRight size={17}/></>}</button>
      </form>
      <p className="form-note">Уже есть аккаунт? <Link to="/login">Войти</Link></p>
    </div></div>
  </div>;
}
