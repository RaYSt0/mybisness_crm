import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { workspaceApi } from "../../../entities/workspace/api/workspaceApi";
import { Brand } from "../../../widgets/brand/ui/Brand";

export function LoginPage() {
  const { login, error, clearError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const navigate = useNavigate();

  return <div className="auth-layout">
    <div className="auth-aside"><Brand /><div className="auth-pitch"><span className="eyebrow light">РАБОЧАЯ СИСТЕМА ДЛЯ ВАШЕГО ДЕЛА</span><h1>Ваш бизнес. Ваши правила.</h1><p>Войдите, чтобы продолжить работу в своём пространстве.</p><div className="quote-card"><div className="quote-dots"><i /><i /><i /></div><div className="quote-lines"><b /><b /><b /></div><span>Всё важное — в одном месте.</span></div></div><div className="auth-foot">FlowBiz · Рабочее пространство</div></div>
    <div className="auth-content"><div className="auth-mobile-brand"><Brand /></div><div className="form-wrap">
      <span className="eyebrow">С РАДОСТЬЮ ВИДИМ ВАС СНОВА</span><h2>Войти в аккаунт</h2><p className="muted">Введите почту и пароль, указанные при регистрации.</p>
      {(error || pageError) && <p className="server-inline" role="alert">{pageError || error}</p>}
      <form className="stack-form" onSubmit={async event => {
        event.preventDefault(); setSaving(true); setPageError(""); clearError();
        try {
          const loggedIn = await login({ email, password });
          if (loggedIn.must_change_password) {
            navigate("/change-password", { replace: true });
            return;
          }
          const organizations = await workspaceApi.listOrganizations();
          if (organizations.length) navigate(`/?organization_id=${organizations[0].id}`, { replace: true });
          else navigate("/onboarding", { replace: true });
        } catch (cause) {
          if (cause instanceof Error) setPageError(cause.message);
        } finally { setSaving(false); }
      }}>
        <label>Рабочая почта<input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.ru" autoComplete="email" /></label>
        <label>Пароль<input required type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Ваш пароль" autoComplete="current-password" /></label>
        <button className="button primary full" type="submit" disabled={saving}>{saving ? "Входим…" : <>Войти <ArrowRight size={17}/></>}</button>
      </form>
      <p className="form-note">Нет аккаунта? <Link to="/register">Создать аккаунт</Link></p>
    </div></div>
  </div>;
}
