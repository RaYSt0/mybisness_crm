export type BusinessCategory =
  | "kids"
  | "sport"
  | "education"
  | "wellness"
  | "cleaning"
  | "field"
  | "repair"
  | "other";

export type WorkspaceRole = "owner" | "admin" | "teacher";
export type Attendance = "present" | "absent" | "excused";
export interface StaffAccount { id: number; name: string; email?: string; role: WorkspaceRole }

export type SectionId =
  | "clients"
  | "schedule"
  | "groups"
  | "team"
  | "payments"
  | "documents"
  | "tasks"
  | "automations"
  | "reports";

export interface RegistrationDraft {
  ownerName: string;
  email: string;
  businessName: string;
}

export interface FieldDefinition {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "date" | "select";
  custom?: boolean;
}

export interface EntityDefinition {
  id: string;
  name: string;
  plural: string;
  section: SectionId;
  enabled: boolean;
  fields: FieldDefinition[];
}

export interface SuggestedItem {
  id: string;
  title: string;
  detail: string;
  enabled: boolean;
  trigger?: "document" | "task" | "payment";
  days?: number;
}

export interface WorkspaceSetup extends RegistrationDraft {
  workspaceName: string;
  category: BusinessCategory;
  description: string;
  organizationId?: number;
  configurationVersion?: number;
  entities: EntityDefinition[];
  processes: SuggestedItem[];
  automations: SuggestedItem[];
  createdAt: string;
}

export interface DashboardSummary {
  total_clients: number;
  active_clients: number;
  new_clients: number;
  attention_clients: number;
}

export interface ClientRecord {
  id: string;
  name: string;
  contact: string;
  email: string;
  status: "active" | "new" | "attention" | "archived";
  segment: string;
  updatedAt: string;
  note: string;
  customFields?: Record<string, string>;
}

export interface ScheduleItem {
  id: string;
  assigneeId?: number | null;
  participantIds?: number[];
  attendance?: Record<string, Attendance>;
  clientId?: string | null;
  title: string;
  client: string;
  specialist: string;
  date: string;
  time: string;
  duration: number;
  status: "confirmed" | "waiting" | "done" | "cancelled";
  seriesId?: string | null;
  color: string;
}

export interface GroupRecord {
  id: string;
  participantIds?: number[];
  name: string;
  lead: string;
  members: number;
  schedule: string;
  status: "active" | "recruiting";
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  email: string;
  status: "active" | "away";
  initials: string;
  accessRole?: "admin" | "teacher" | null;
  accessUserId?: number | null;
  visibleSections?: SectionId[] | null;
}

export interface PaymentRecord {
  id: string;
  paidAt?: string;
  checkout?: { status: "creating" | "pending" | "waiting_for_capture" | "succeeded" | "canceled"; url: string | null; test: boolean };
  clientId?: string | null;
  client: string;
  purpose: string;
  amount: number;
  date: string;
  status: "paid" | "pending" | "overdue";
}

export interface DocumentRecord {
  id: string;
  clientId?: string | null;
  name: string;
  owner: string;
  type: string;
  uploadedAt: string;
  expiresAt?: string | null;
  hasAttachment?: boolean;
  status: "valid" | "expiring" | "review";
}

export interface TaskRecord {
  id: string;
  assigneeId?: number | null;
  clientId?: string | null;
  title: string;
  detail: string;
  due: string;
  priority: "high" | "normal" | "low";
  done: boolean;
  client?: string;
}

export type OperationalSection = "schedule" | "groups" | "team" | "payments" | "documents" | "tasks";

export interface WorkspaceData {
  checkoutAvailable?: boolean;
  staff?: StaffAccount[];
  participants?: { id: string; name: string }[];
  clients: ClientRecord[];
  schedule: ScheduleItem[];
  groups: GroupRecord[];
  team: TeamMember[];
  payments: PaymentRecord[];
  documents: DocumentRecord[];
  tasks: TaskRecord[];
}

export interface PersistedWorkspace {
  setup: WorkspaceSetup;
  canManage?: boolean;
  allowedSections?: SectionId[];
  role?: WorkspaceRole;
  data: WorkspaceData;
}
