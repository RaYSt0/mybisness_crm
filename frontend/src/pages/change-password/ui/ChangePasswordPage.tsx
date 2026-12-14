import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../../entities/auth/model/auth-context";
import { workspaceApi } from "../../../entities/workspace/api/workspaceApi";
import { organizationHref } from "../../../features/workspace-navigation/lib/organizationHref";
import { Brand } from "../../../widgets/brand/ui/Brand";

export function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const mandatory = user?.must_change_password === true;

  async function goToWorkspace() {
    const organizations = await workspaceApi.listOrganizations();
    const requested = organizations.find(item => String(item.id) === params.get("organization_id"));
    const organization = requested ?? organizations[0];
    navigate(organization ? organizationHref("/", organization.id) : "/onboarding", { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const current = String(fields.get("current_password"));
    const next = String(fields.get("new_password"));
    if (next !== fields.get("confirm_password")) {
      setError("Новые пароли не совпадают");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await changePassword(current, next);
      setSaved(true);
      await goToWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить пароль");
    } finally {
      setBusy(false);
    }
  }

  return <main className="setup-main">
    <Brand />
    <section className="panel settings-panel form-wrap">
      <h2>{saved ? "Пароль сохранён" : mandatory ? "Задайте собственный пароль" : "Изменить пароль"}</h2>
      {!saved && mandatory && <p>Введите временный пароль, который вы получили от владельца, и придумайте новый.</p>}
      {error && <p role="alert" className="server-inline">{error}</p>}
      {saved ? <button className="button primary" onClick={() => void goToWorkspace().catch(() => setError("Не удалось открыть рабочее пространство"))}>Перейти в рабочее пространство</button>
        : <form className="stack-form" onSubmit={submit}>
          <label>{mandatory ? "Временный пароль" : "Текущий пароль"}<input name="current_password" type="password" autoComplete="current-password" maxLength={128} required /></label>
          <label>Новый пароль<input name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <label>Повторите новый пароль<input name="confirm_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <div className="detail-actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить пароль"}</button>
            {mandatory ? <button type="button" className="button secondary" disabled={busy} onClick={() => void logout().catch(() => undefined)}>Выйти</button>
              : <button type="button" className="button secondary" disabled={busy} onClick={() => void goToWorkspace().catch(() => setError("Не удалось открыть рабочее пространство"))}>Отмена</button>}
          </div>
        </form>}
    </section>
  </main>;
}
