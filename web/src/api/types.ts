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
  availability?: Availability; hasApprovals?: boolean;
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
  isPaused?: boolean; approvalState?: ApprovalState; incidentNumber?: number | null; escalationLevel?: number;
  tags?: string[] | null; isMerged?: boolean;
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
  extras: TicketExtras;
}

export interface TicketQuery {
  view?: string; status?: string; priority?: string; assignee?: string;
  categoryId?: number; locationId?: number; departmentId?: number;
  createdFrom?: string; createdTo?: string; q?: string; sort?: string; dir?: "asc" | "desc";
  page?: number; pageSize?: number;
  tag?: string; incident?: string; requesterId?: number; assetId?: number; watching?: boolean; favorites?: boolean;
  approval?: string; sla?: string; updatedFrom?: string; updatedTo?: string; resolvedFrom?: string; resolvedTo?: string;
  productionLine?: string; requestTypeId?: number; parent?: number;
}

export interface CreateTicket {
  subject: string; description: string; categoryId: number; locationId: number; departmentId?: number | null;
  productionLine?: string | null; computerNameOrAssetTag?: string | null; contactInfo?: string | null; businessImpact: BusinessImpact;
}

export interface UpdateTicket {
  rowVersion: string; status?: TicketStatus; priority?: TicketPriority; categoryId?: number; locationId?: number;
  departmentId?: number; productionLine?: string; assetId?: number; resolutionNotes?: string;
}

export interface Workload { technicianId: number; name: string; open: number; critical: number; overdue: number; availability?: Availability }
export interface RecentActivity {
  id: number; ticketNumber: number; displayNumber: string; subject: string; type: ActivityType; description: string;
  actor: PersonRef | null; isInternal: boolean; createdAt: string;
}
export interface Dashboard {
  assignedToMe: number; unassigned: number; allOpen: number; critical: number; waitingOnRequester: number;
  overdue: number; resolvedToday: number; recentlyUpdated: number;
  criticalTickets: TicketSummary[]; workload: Workload[]; recentActivity: RecentActivity[];
}

export interface SavedView { id: number; name: string; query: string; createdAt: string; isShared?: boolean; isMine?: boolean; owner?: string }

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
  manager?: PersonRef | null; availability?: Availability; maxLocalRole?: Role;
}
export interface RoleInfo { value: Role; label: string; description: string; activeUsers: number; permissions: string[] }
export interface ReferenceItem { id: number; name: string; code: string | null; isActive: boolean; sortOrder: number; isProductionRelated: boolean }
export interface ReferenceItemInput { name: string; code?: string | null; isActive: boolean; sortOrder: number; isProductionRelated: boolean }
export interface SlaPolicy {
  priority: TicketPriority; priorityLabel: string; name: string; firstResponseMinutes: number; resolutionMinutes: number;
  warningAtPercent: number; escalateIfUnassignedMinutes: number | null; escalationContact: string | null; notifyImmediately: boolean;
  calendarMode?: CalendarMode; pauseWhileWaitingOnRequester?: boolean; pauseWhilePendingApproval?: boolean;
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

// ---------- Phase 3 ----------
export type ApprovalState = "None" | "Pending" | "Approved" | "Rejected";
export type ApprovalDecision = "Waiting" | "Pending" | "Approved" | "Rejected" | "Cancelled";
export type ApproverKind = "Manager" | "SpecificUser" | "AnyAdministrator";
export type Availability = "Available" | "Busy" | "Away" | "Offline";
export type CalendarMode = "Continuous" | "BusinessHours";
export type SlaTargetKind = "FirstResponse" | "Resolution";
export type SlaEventKind = "Warning" | "Breached" | "Escalated" | "Paused" | "Resumed" | "ManualEscalation";
export type EscalationTrigger = "UnassignedMinutes" | "FirstResponsePercent" | "ResolutionPercent";
export type IncidentStatus = "Investigating" | "Identified" | "Monitoring" | "Resolved" | "Closed";
export type IncidentUpdateKind = "Update" | "StatusChanged" | "TicketLinked" | "TicketUnlinked" | "FieldChanged";
export type InAppKind =
  | "TicketAssigned" | "TicketReply" | "StatusChanged" | "TicketResolved" | "ApprovalRequested" | "ApprovalDecided"
  | "CriticalIncident" | "WatchedTicketUpdated" | "Escalated" | "SlaWarning" | "IncidentUpdate";

export interface TicketRef { number: number; displayNumber: string; subject: string; status: TicketStatus; statusLabel: string }
export interface AssignmentHistory { at: string; from: string | null; to: string | null; by: PersonRef | null }
export interface SlaEvent { id: number; ticketNumber: number; displayNumber: string; kind: SlaEventKind; target: SlaTargetKind | null; detail: string | null; occurredAt: string }
export interface SlaInfo {
  calendarMode: CalendarMode; isPaused: boolean; pausedAt: string | null; escalationLevel: number;
  firstResponseBreached: boolean; resolutionBreached: boolean; events: SlaEvent[];
}
export interface IncidentPublicUpdate { body: string; createdAt: string }
export interface IncidentBrief {
  number: number; displayNumber: string; title: string; status: IncidentStatus; statusLabel: string; isMajor: boolean;
  startedAt: string; estimatedRestorationAt: string | null; publicUpdates: IncidentPublicUpdate[];
}
export interface RequestAnswer { key: string; label: string; value: string | null }
export interface Approval {
  id: number; stageOrder: number; stageName: string; approver: PersonRef; decision: ApprovalDecision; comment: string | null;
  decidedAt: string | null; canDecide: boolean;
}
export interface ServiceRequestInfo {
  typeId: number; typeName: string; fulfilmentNote: string | null; answers: RequestAnswer[]; approvalState: ApprovalState; approvals: Approval[];
}
export interface TicketExtras {
  createdBy: PersonRef | null; tags: string[]; isWatching: boolean; isFavorite: boolean; watchers: PersonRef[];
  related: TicketRef[]; parent: TicketRef | null; children: TicketRef[];
  isMerged: boolean; mergedInto: TicketRef | null; mergedFrom: TicketRef[];
  incident: IncidentBrief | null; request: ServiceRequestInfo | null; sla: SlaInfo; assignmentHistory: AssignmentHistory[];
}

export interface DuplicateCandidate {
  kind: "ticket" | "incident"; number: number; displayNumber: string; title: string; statusLabel: string; score: number; reason: string;
  createdAt: string | null; requester: string | null;
}
export interface DuplicateCheck {
  subject?: string; description?: string; categoryId?: number; locationId?: number; computerNameOrAssetTag?: string; excludeNumber?: number;
}
export interface AssignmentSuggestion {
  technician: PersonRef; availability: Availability; openTickets: number; criticalTickets: number; sameLocation: boolean; hasSkill: boolean;
  score: number; reasons: string[];
}
export interface BulkUpdate { ticketNumbers: number[]; status?: TicketStatus; priority?: TicketPriority; categoryId?: number; resolutionNotes?: string }
export interface MergeRequest { targetNumber: number; confirmDifferentRequesters: boolean; note?: string }
export interface OnBehalf { requesterId: number; templateId?: number | null; ticket: CreateTicket; priority?: TicketPriority | null; assignToMe: boolean }

export interface TicketTemplate {
  id: number; name: string; subject: string; description: string; categoryId: number | null; category: string | null;
  businessImpact: BusinessImpact | null; priority: TicketPriority | null; tags: string | null; isActive: boolean;
}
export type TicketTemplateInput = Omit<TicketTemplate, "id" | "category">;
export interface ReplyTemplate { id: number; name: string; body: string; isInternal: boolean; isShared: boolean; isMine: boolean; useCount: number }
export interface ReplyTemplateInput { name: string; body: string; isInternal: boolean; shared: boolean }

export interface IncidentSummary {
  number: number; displayNumber: string; title: string; status: IncidentStatus; statusLabel: string; isMajor: boolean;
  priority: TicketPriority; priorityLabel: string; owner: PersonRef | null; locations: string[]; affectedProductionLines: string | null;
  startedAt: string; estimatedRestorationAt: string | null; resolvedAt: string | null; linkedTickets: number; updatedAt: string;
}
export interface IncidentUpdate { id: number; kind: IncidentUpdateKind; body: string; isPublic: boolean; author: PersonRef | null; createdAt: string }
export interface IncidentDetail {
  summary: IncidentSummary; description: string; categoryId: number | null; category: string | null; businessImpact: string | null;
  locationIds: number[]; rootCause: string | null; resolutionSummary: string | null; postIncidentReview: string | null;
  reviewCompletedAt: string | null; rowVersion: string; timeline: IncidentUpdate[]; tickets: TicketSummary[];
}
export interface IncidentInput {
  title: string; description: string; isMajor: boolean; priority: TicketPriority; categoryId?: number | null; ownerId?: number | null;
  businessImpact?: string | null; locationIds: number[]; affectedProductionLines?: string | null; startedAt?: string | null;
  estimatedRestorationAt?: string | null; ticketNumbers: number[];
}
export interface IncidentPatch {
  rowVersion: string; title?: string; description?: string; status?: IncidentStatus; isMajor?: boolean; priority?: TicketPriority;
  ownerId?: number; businessImpact?: string; locationIds?: number[]; affectedProductionLines?: string; startedAt?: string;
  estimatedRestorationAt?: string; clearEstimatedRestoration?: boolean; rootCause?: string; resolutionSummary?: string;
  postIncidentReview?: string; reviewCompleted?: boolean;
}

export interface CatalogField { key: string; label: string; type: "text" | "textarea" | "select" | "multi" | "date" | "checkbox"; required: boolean; options: string[] | null; help: string | null }
export interface CatalogItem {
  id: number; key: string; name: string; description: string; icon: string | null; categoryId: number; category: string;
  fields: CatalogField[]; approvalStages: string[]; fulfilmentNote: string | null; isActive: boolean;
}
export interface CatalogRequest {
  requestTypeId: number; locationId: number; departmentId?: number | null; contactInfo?: string | null; details?: string | null;
  answers: Record<string, string | null>;
}
export interface MyApproval {
  approvalId: number; ticketNumber: number; displayNumber: string; subject: string; requestType: string; requester: PersonRef;
  requesterDepartment: string | null; stageName: string; decision: ApprovalDecision; comment: string | null; createdAt: string;
  decidedAt: string | null; answers: RequestAnswer[]; description: string;
}
export interface StageAdmin { stageOrder: number; name: string; approverKind: ApproverKind; approverUser: PersonRef | null }
export interface RequestTypeAdmin { item: CatalogItem; stages: StageAdmin[] }
export interface RequestTypeInput {
  name: string; description: string; categoryId: number; isActive: boolean; fulfilmentNote: string | null; fields: CatalogField[];
  stages: { name: string; approverKind: ApproverKind; approverUserId?: number | null }[];
}

export interface Technician {
  id: number; name: string; availability: Availability; locationId: number | null; location: string | null;
  skillCategoryIds: number[]; openTickets: number; criticalTickets: number; overdueTickets: number;
}
export interface RecentTicket { ticket: TicketSummary; viewedAt: string }
export interface NotificationItem { id: number; kind: InAppKind; title: string; body: string | null; link: string | null; createdAt: string; isRead: boolean }
export interface NotificationPage { items: NotificationItem[]; unread: number }
export interface AppSettingsV { autoAssign: boolean }

export interface ScheduleDay { dayOfWeek: string | number; startMinute: number; endMinute: number }
export interface Holiday { id: number; date: string; name: string }
export interface Schedule { id: number; name: string; timeZone: string; isDefault: boolean; days: ScheduleDay[]; holidays: Holiday[]; locations: LookupItem[] }
export interface ScheduleInput { name: string; timeZone: string; isDefault: boolean; days: ScheduleDay[] }
export interface EscalationRule {
  id: number; name: string; priority: TicketPriority | null; trigger: EscalationTrigger; threshold: number; notifyContact: string | null;
  notifyAssignee: boolean; isActive: boolean;
}
export type EscalationRuleInput = Omit<EscalationRule, "id">;
export interface PersonSearch { id: number; name: string; email: string; department: string | null; location: string | null; locationId: number | null; departmentId: number | null }
