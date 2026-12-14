import type { SuggestedItem, WorkspaceData } from "../model/types";

export function localDate(value = new Date()): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function workspaceNotifications(data: WorkspaceData | null, rules: SuggestedItem[]) {
  if (!data) return [];
  const today = localDate();
  return rules.filter(rule => rule.enabled && rule.trigger).flatMap(rule => {
    const limit = new Date();
    limit.setDate(limit.getDate() + (rule.days ?? 0));
    const deadline = localDate(limit);
    const documents = rule.trigger === "document"
      ? data.documents.filter(item => item.expiresAt && item.expiresAt <= deadline).map(item => ({ name: item.name, section: "documents" }))
      : [];
    const tasks = rule.trigger === "task"
      ? data.tasks.filter(item => !item.done && item.due <= deadline).map(item => ({ name: item.title, section: "tasks" }))
      : [];
    const payments = rule.trigger === "payment"
      ? data.payments.filter(item => item.status === "overdue" || (item.status === "pending" && item.date < today)).map(item => ({ name: item.purpose, section: "payments" }))
      : [];
    return [...documents, ...tasks, ...payments].map(item => ({
      title: rule.title, detail: `${item.name} · ${rule.detail}`,
      to: `/${item.section}?q=${encodeURIComponent(item.name)}`,
    }));
  });
}
