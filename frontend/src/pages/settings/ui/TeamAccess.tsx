import { useEffect, useState, type FormEvent } from "react";
import { workspaceApi, type WorkspaceMember } from "../../../entities/workspace/api/workspaceApi";

export function TeamAccess({ organizationId }: { organizationId: number }) {
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    void workspaceApi.listMembers(organizationId).then(values => {
      if (active) setMembers(values);
    }).catch(error => {
      if (active) setMessage(error.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [organizationId]);

  async function change(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось изменить доступ"); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(async () => {
      const member = await workspaceApi.addMember(organizationId, email);
      setMembers(values => [...values, member]);
      setEmail("");
    });
  }

  return <>
    <p>Сотрудники могут работать с записями. Настройки и управление доступом доступны владельцу.</p>
    {message && <p className="server-inline" role="alert">{message}</p>}
    <form className="stack-form" onSubmit={submit}>
      <label>Почта аккаунта сотрудника<input type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <button className="button primary" disabled={busy}>Выдать доступ</button>
    </form>
    {members.map(member => <div className="setting-row" key={member.id}>
      <span>{member.name} · {member.email}</span>
      <button className="button danger" disabled={busy} onClick={() => {
        if (!window.confirm(`Отозвать доступ для ${member.email}?`)) return;
        void change(async () => {
          await workspaceApi.removeMember(organizationId, member.id);
          setMembers(values => values.filter(item => item.id !== member.id));
        });
      }}>Отозвать доступ</button>
    </div>)}
  </>;
}
