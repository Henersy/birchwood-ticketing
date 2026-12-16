import type {
  AppSettingsV, AssignmentSuggestion, Availability, BulkUpdate, CatalogItem, CatalogRequest, DuplicateCandidate, DuplicateCheck,
  EscalationRule, EscalationRuleInput, IncidentDetail, IncidentInput, IncidentPatch, IncidentSummary, MergeRequest, MyApproval,
  NotificationPage, OnBehalf, PersonSearch, RecentTicket, ReplyTemplate, ReplyTemplateInput, RequestTypeAdmin, RequestTypeInput, Schedule,
  ScheduleInput, SlaEvent, Technician, TicketTemplate, TicketTemplateInput,
  AdminSettings, AdminUser, AttachmentInfo, AuditEntry, ClientConfig, CreateTicket, Dashboard, DevAccount, ImpactRule,
  Lookups, Me, PagedResult, PersonRef, ReferenceItem, ReferenceItemInput, ReferenceKind, Role, RoleInfo, SavedView,
  SlaPolicy, TicketDetail, TicketPriority, TicketQuery, TicketSummary, UpdateTicket,
} from "./types";

/**
 * Everything the screens need from the back end. Two implementations:
 * HttpApi (the real ASP.NET Core API) and DemoApi (fictional data in the browser, GitHub Pages only).
 * Screens only ever talk to this interface, so the demo cannot drift into calling a real server.
 */
export interface HelpDeskApi {
  me(): Promise<Me>;
  updateProfile(p: { phone?: string | null; locationId?: number; departmentId?: number }): Promise<void>;
  lookups(): Promise<Lookups>;
  technicians(): Promise<PersonRef[]>;

  listTickets(q: TicketQuery): Promise<PagedResult<TicketSummary>>;
  getTicket(n: number): Promise<TicketDetail>;
  createTicket(t: CreateTicket): Promise<TicketDetail>;
  updateTicket(n: number, u: UpdateTicket): Promise<TicketDetail>;
  assign(n: number, assigneeId: number | null, rowVersion?: string): Promise<TicketDetail>;
  assignToMe(n: number): Promise<TicketDetail>;
  bulkAssign(numbers: number[], assigneeId: number | null): Promise<number>;
  comment(n: number, body: string, isInternal: boolean): Promise<TicketDetail>;
  reopen(n: number, reason: string): Promise<TicketDetail>;
  /** Requester closes their own ticket. IT closes tickets with updateTicket({ status: "Closed" }). */
  closeTicket(n: number, reason?: string): Promise<TicketDetail>;
  upload(n: number, file: File, isInternal: boolean): Promise<AttachmentInfo>;
  download(a: AttachmentInfo): Promise<Blob>;
  dashboard(): Promise<Dashboard>;

  savedViews(): Promise<SavedView[]>;
  deleteView(id: number): Promise<void>;

  adminUsers(q: { q?: string; role?: Role | ""; active?: boolean; page?: number; pageSize?: number }): Promise<PagedResult<AdminUser>>;
  adminCreateUser(u: { email: string; displayName: string; role: Role; departmentId?: number | null; locationId?: number | null }): Promise<AdminUser>;
  adminUpdateUser(id: number, u: { role?: Role; isActive?: boolean; departmentId?: number; locationId?: number }): Promise<AdminUser>;
  adminRoles(): Promise<RoleInfo[]>;
  adminReference(kind: ReferenceKind): Promise<ReferenceItem[]>;
  adminSaveReference(kind: ReferenceKind, id: number | null, item: ReferenceItemInput): Promise<ReferenceItem>;
  adminSla(): Promise<SlaPolicy[]>;
  adminSaveSla(priority: TicketPriority, p: Omit<SlaPolicy, "priority" | "priorityLabel">): Promise<SlaPolicy>;
  adminImpactRules(): Promise<ImpactRule[]>;
  adminSaveImpactRule(rule: ImpactRule): Promise<ImpactRule>;
  adminAudit(q: { action?: string; entityType?: string; from?: string; to?: string; page?: number; pageSize?: number }): Promise<PagedResult<AuditEntry>>;
  adminSettings(): Promise<AdminSettings>;

  // ---------- Phase 3 ----------
  /** Token for the real-time hub (null: no real-time connection, e.g. the demo). */
  hubToken(): Promise<string | null>;
  saveView(name: string, query: string, isShared?: boolean): Promise<SavedView>;
  team(): Promise<Technician[]>;
  people(q: string): Promise<PersonSearch[]>;
  setAvailability(a: Availability): Promise<void>;
  recent(): Promise<RecentTicket[]>;
  notifications(): Promise<NotificationPage>;
  markNotificationRead(id: number): Promise<void>;
  markAllNotificationsRead(): Promise<void>;

  duplicates(c: DuplicateCheck): Promise<DuplicateCandidate[]>;
  bulkUpdate(u: BulkUpdate): Promise<number>;
  exportTickets(q: TicketQuery): Promise<Blob>;
  createOnBehalf(r: OnBehalf): Promise<TicketDetail>;
  suggestions(n: number): Promise<AssignmentSuggestion[]>;
  link(n: number, related: number): Promise<TicketDetail>;
  unlink(n: number, related: number): Promise<TicketDetail>;
  setParent(n: number, parent: number | null): Promise<TicketDetail>;
  merge(n: number, r: MergeRequest): Promise<TicketDetail>;
  watch(n: number, userId: number, on: boolean): Promise<TicketDetail>;
  setTags(n: number, tags: string[]): Promise<TicketDetail>;
  favorite(n: number, on: boolean): Promise<void>;
  escalate(n: number, reason: string, priority?: TicketPriority | null): Promise<TicketDetail>;
  allTags(): Promise<string[]>;
  slaEvents(q: { kind?: string; ticket?: number; page?: number }): Promise<PagedResult<SlaEvent>>;

  incidents(q: { status?: string; major?: boolean; q?: string; page?: number; pageSize?: number }): Promise<PagedResult<IncidentSummary>>;
  incident(n: number): Promise<IncidentDetail>;
  createIncident(i: IncidentInput): Promise<IncidentDetail>;
  updateIncident(n: number, p: IncidentPatch): Promise<IncidentDetail>;
  incidentNote(n: number, body: string, isPublic: boolean): Promise<IncidentDetail>;
  incidentTickets(n: number, numbers: number[], add: boolean): Promise<IncidentDetail>;

  catalog(): Promise<CatalogItem[]>;
  submitRequest(r: CatalogRequest): Promise<TicketDetail>;
  approvals(pending: boolean): Promise<MyApproval[]>;
  decide(id: number, approve: boolean, comment?: string): Promise<MyApproval>;

  ticketTemplates(all?: boolean): Promise<TicketTemplate[]>;
  replyTemplates(): Promise<ReplyTemplate[]>;
  saveReplyTemplate(id: number | null, t: ReplyTemplateInput): Promise<ReplyTemplate>;
  deleteReplyTemplate(id: number): Promise<void>;
  replyTemplateUsed(id: number): Promise<void>;

  adminSaveTicketTemplate(id: number | null, t: TicketTemplateInput): Promise<TicketTemplate>;
  adminRequestTypes(): Promise<RequestTypeAdmin[]>;
  adminSaveRequestType(id: number, t: RequestTypeInput): Promise<RequestTypeAdmin>;
  adminAppSettings(): Promise<AppSettingsV>;
  adminSaveAppSettings(s: Partial<AppSettingsV>): Promise<AppSettingsV>;
  adminSetSkills(userId: number, categoryIds: number[]): Promise<void>;
  adminSetManager(userId: number, managerId: number | null): Promise<void>;
  adminSchedules(): Promise<Schedule[]>;
  adminSaveSchedule(id: number | null, s: ScheduleInput): Promise<Schedule>;
  adminAddHoliday(scheduleId: number, date: string, name: string): Promise<void>;
  adminDeleteHoliday(id: number): Promise<void>;
  adminSetLocationSchedule(locationId: number, scheduleId: number | null): Promise<void>;
  adminEscalationRules(): Promise<EscalationRule[]>;
  adminSaveEscalationRule(id: number | null, r: EscalationRuleInput): Promise<EscalationRule>;
}

/** An error from the API, carrying the server's ProblemDetails title/detail and field errors. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail?: string,
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(detail ? `${title} ${detail}` : title);
  }
  get isConflict() { return this.status === 409; }
  get isNotFound() { return this.status === 404; }
  get isForbidden() { return this.status === 403; }
  get isUnauthorized() { return this.status === 401; }
}

export const ApiErrors = {
  network: () => new ApiError(0, "Can't reach the help desk server.", "Check your network connection and try again."),
};

export function toQueryString(q: object): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q as Record<string, unknown>)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function displayMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const fields = Object.values(e.fieldErrors).flat();
    if (fields.length) return fields.join(" ");
    return e.detail ?? e.title;
  }
  return "Something went wrong. Please try again.";
}

// The current implementation, set once at start-up by the auth layer.
let current: HelpDeskApi | null = null;
export function setApi(api: HelpDeskApi) { current = api; }
export function api(): HelpDeskApi {
  if (!current) throw new Error("API not initialised");
  return current;
}

export type { ClientConfig, DevAccount };
