import { getBusinessTemplate } from "./catalog";
import type { BusinessCategory, RegistrationDraft, WorkspaceSetup } from "../model/types";

export const emptyDraft: RegistrationDraft = { ownerName: "", email: "", businessName: "" };

export function initialSetup(draft: RegistrationDraft, category: BusinessCategory, description: string): WorkspaceSetup {
  const template = getBusinessTemplate(category);
  return {
    ...draft,
    workspaceName: draft.businessName || "Моё рабочее пространство",
    category,
    description,
    ...template,
    entities: [...template.entities,
      { id: "automations", name: "Правило", plural: "Автоматизации", section: "automations", enabled: true, fields: [] },
      { id: "reports", name: "Отчёт", plural: "Отчёты", section: "reports", enabled: true, fields: [] },
    ],
    createdAt: new Date().toISOString(),
  };
}
