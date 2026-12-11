// Types mirroring the ASP.NET Core API contracts (server/src/Birchwood.HelpDesk.Api/Contracts/Dtos.cs).
// Enums travel as strings.

export type Role = "Requester" | "ITStaff" | "Administrator";
export type TicketStatus = "Open" | "InProgress" | "WaitingOnRequester" | "Resolved" | "Closed";
export type TicketPriority = "P1Critical" | "P2High" | "P3Medium" | "P4Low";
export type BusinessImpact =
  | "ProductionOrShippingStopped"
  | "SiteWideOutage"
  | "MultipleEmployeesAffected"
  | "SingleEmployeeAffected"
  | "GeneralRequest";
export type ActivityType =
  | "Created" | "StatusChanged" | "PriorityChanged" | "Assigned" | "Unassigned" | "FieldChanged"
  | "PublicReply" | "InternalNote" | "AttachmentAdded" | "Reopened" | "Resolved" | "SlaWarning";
export type ScanStatus = "NotScanned" | "Clean";

export interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number }
export interface LookupItem { id: number; name: string }
export interface OptionItem { value: string; label: string; description?: string | null }
export interface PersonRef { id: number; name: string }

export interface Me {
  id: number; email: string; displayName: string; role: Role; roleLabel: string;
  departmentId: number | null; department: string | null; locationId: number | null; location: string | null;
  jobTitle: string | null; phone: string | null; authMode: string; permissions: string[];
}

export interface CategoryOption { id: number; name: string; isProductionRelated: boolean }
export interface Lookups {
  categories: CategoryOption[]; locations: LookupItem[]; departments: LookupItem[];
  priorities: OptionItem[]; statuses: OptionItem[]; businessImpacts: OptionItem[];
}

export interface TicketSummary {
  number: number; displayNumber: string; subject: string;
  status: TicketStatus; statusLabel: string; priority: TicketPriority; priorityLabel: string;
  category: string; isProductionRelated: boolean; location: string; department: string | null;
  requester: PersonRef; assignee: PersonRef | null;
  createdAt: string; updatedAt: string; resolutionDueAt: string | null; isOverdue: boolean;
}

export interface Comment { id: number; author: PersonRef; authorIsStaff: boolean; body: string; isInternal: boolean; createdAt: string }
export interface Activity { id: number; type: ActivityType; description: string; actor: PersonRef | null; isInternal: boolean; createdAt: string }
export interface AttachmentInfo {
  id: string; fileName: string; contentType: string; sizeBytes: number; uploadedBy: PersonRef;
  isInternal: boolean; createdAt: string; scanStatus: ScanStatus;
}
export interface AssetRef { id: number; computerName: string; assetTag: string; model: string | null }

export interface TicketDetail {
  number: number; displayNumber: string; subject: string; description: string;
  status: TicketStatus; statusLabel: string; priority: TicketPriority; priorityLabel: string;
  businessImpact: BusinessImpact; categoryId: number; category: string; isProductionRelated: boolean;
  locationId: number; location: string; departmentId: number | null; department: string | null;
  productionLine: string | null; computerNameOrAssetTag: string | null; contactInfo: string | null;
  requester: PersonRef; requesterEmail: string; requesterPhone: string | null; requesterJobTitle: string | null;
  assignee: PersonRef | null; resolutionNotes: string | null;
  createdAt: string; updatedAt: string; firstResponseAt: string | null; resolvedAt: string | null;
  firstResponseDueAt: string | null; resolutionDueAt: string | null; isOverdue: boolean;
  canReopen: boolean; rowVersion: string; asset: AssetRef | null;
  comments: Comment[]; activity: Activity[]; attachments: AttachmentInfo[];
}

export interface TicketQuery {
  view?: string; status?: string; priority?: string; assignee?: string;
  categoryId?: number; locationId?: number; departmentId?: number;
  createdFrom?: string; createdTo?: string; q?: string; sort?: string; dir?: "asc" | "desc";
  page?: number; pageSize?: number;
}

export interface CreateTicket {
  subject: string; description: string; categoryId: number; locationId: number; departmentId?: number | null;
  productionLine?: string | null; computerNameOrAssetTag?: string | null; contactInfo?: string | null; businessImpact: BusinessImpact;
}

export interface UpdateTicket {
  rowVersion: string; status?: TicketStatus; priority?: TicketPriority; categoryId?: number; locationId?: number;
  departmentId?: number; productionLine?: string; assetId?: number; resolutionNotes?: string;
}

export interface Workload { technicianId: number; name: string; open: number; critical: number; overdue: number }
export interface RecentActivity {
  id: number; ticketNumber: number; displayNumber: string; subject: string; type: ActivityType; description: string;
  actor: PersonRef | null; isInternal: boolean; createdAt: string;
}
export interface Dashboard {
  assignedToMe: number; unassigned: number; allOpen: number; critical: number; waitingOnRequester: number;
  overdue: number; resolvedToday: number; recentlyUpdated: number;
  criticalTickets: TicketSummary[]; workload: Workload[]; recentActivity: RecentActivity[];
}

export interface SavedView { id: number; name: string; query: string; createdAt: string }

export interface ClientConfig {
  authMode: "Development" | "EntraId" | "Demo"; environment: string;
  entra: { tenantId: string; clientId: string; apiScope: string; authority: string } | null;
}
export interface DevAccount { email: string; displayName: string; role: Role; roleLabel: string; department: string | null }

// ---------- Admin ----------
export interface AdminUser {
  id: number; email: string; displayName: string; role: Role; roleLabel: string; isActive: boolean;
  departmentId: number | null; department: string | null; locationId: number | null; location: string | null;
  createdAt: string; lastSignInAt: string | null; linkedToEntra: boolean;
  directoryRole: Role | null; effectiveRole: Role; effectiveRoleLabel: string; phone: string | null; jobTitle: string | null;
}
export interface RoleInfo { value: Role; label: string; description: string; activeUsers: number; permissions: string[] }
export interface ReferenceItem { id: number; name: string; code: string | null; isActive: boolean; sortOrder: number; isProductionRelated: boolean }
export interface ReferenceItemInput { name: string; code?: string | null; isActive: boolean; sortOrder: number; isProductionRelated: boolean }
export interface SlaPolicy {
  priority: TicketPriority; priorityLabel: string; name: string; firstResponseMinutes: number; resolutionMinutes: number;
  warningAtPercent: number; escalateIfUnassignedMinutes: number | null; escalationContact: string | null; notifyImmediately: boolean;
}
export interface ImpactRule { impact: BusinessImpact; label: string; priority: TicketPriority; priorityLabel: string; sortOrder: number }
export interface AuditEntry {
  id: number; occurredAt: string; actorUserId: number | null; actorName: string | null; action: string;
  entityType: string; entityId: string | null; details: string | null; ipAddress: string | null;
}
export interface AdminSettings {
  roleSource: string; rolesEditableInApp: boolean; authMode: string; reopenWindowDays: number; timeZone: string;
  maxAttachmentBytes: number; maxFilesPerTicket: number; attachmentScanning: string; notificationsEnabled: boolean; slaMonitorEnabled: boolean;
}
export type ReferenceKind = "locations" | "departments" | "categories";
