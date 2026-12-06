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
    createdAt: new Date().toISOString(),
  };
}
