import { ApiError, ApiErrors, toQueryString, type HelpDeskApi } from "./api";
import type {
  AppSettingsV, AssignmentSuggestion, Availability, BulkUpdate, CatalogItem, CatalogRequest, DuplicateCandidate, DuplicateCheck,
  EscalationRule, EscalationRuleInput, IncidentDetail, IncidentInput, IncidentPatch, IncidentSummary, MergeRequest, MyApproval,
  NotificationPage, OnBehalf, PersonSearch, RecentTicket, ReplyTemplate, ReplyTemplateInput, RequestTypeAdmin, RequestTypeInput, Schedule,
  ScheduleInput, SlaEvent, Technician, TicketPriority, TicketTemplate, TicketTemplateInput,
  AdminSettings, AdminUser, AttachmentInfo, AuditEntry, ClientConfig, CreateTicket, Dashboard, DevAccount, ImpactRule, Lookups, Me, PagedResult, PersonRef, ReferenceItem, ReferenceItemInput, ReferenceKind, RoleInfo, SavedView, SlaPolicy, TicketDetail, TicketQuery, TicketSummary, UpdateTicket,
} from "./types";

/** Adds credentials to a request: a bearer token (Entra ID) or the development header. */
export type Authorizer = (headers: Headers) => Promise<void>;

async function parseError(res: Response): Promise<ApiError> {
  let title = res.statusText || "Request failed.";
  let detail: string | undefined;
  let fieldErrors: Record<string, string[]> = {};
  try {
    const body = await res.json();
    if (typeof body?.title === "string") title = body.title;
    if (typeof body?.detail === "string") detail = body.detail;
    if (body?.errors && typeof body.errors === "object") fieldErrors = body.errors;
  } catch { /* not JSON */ }
  if (res.status === 401) return new ApiError(401, "Your sign-in has expired.", "Please sign in again.");
  if (res.status === 403 && !detail) detail = "You don't have permission to do that.";
  if (res.status === 429) return new ApiError(429, "Too many requests.", "Please wait a minute and try again.");
  if (res.status >= 500 && !detail) detail = "The server had a problem. Please try again.";
  return new ApiError(res.status, title, detail, fieldErrors);
}

/** Calls that are needed before anyone signs in. */
export async function fetchClientConfig(): Promise<ClientConfig> {
  const res = await fetch("/api/client-config", { headers: { Accept: "application/json" } }).catch(() => { throw ApiErrors.network(); });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function fetchDevAccounts(): Promise<DevAccount[]> {
  const res = await fetch("/api/dev/accounts", { headers: { Accept: "application/json" } }).catch(() => { throw ApiErrors.network(); });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export class HttpApi implements HelpDeskApi {
  constructor(
    private readonly authorize: Authorizer,
    private readonly onUnauthorized: () => void,
    /** Supplies the credential for the real-time hub (browsers can't send headers on WebSockets). */
    private readonly hubCredential: () => Promise<string | null> = async () => null,
  ) {}

  private async request<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
    const headers = new Headers({ Accept: "application/json" });
    await this.authorize(headers);
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers.set("Content-Type", "application/json"); payload = JSON.stringify(body); }
    let res: Response;
    try {
      res = await fetch(path, { method, headers, body: payload ?? null, credentials: "omit", cache: "no-store" });
    } catch {
      throw ApiErrors.network();
    }
    if (res.status === 401) this.onUnauthorized();
    if (!res.ok) throw await parseError(res);
    if (raw) return (await res.blob()) as T;
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  private get = <T,>(p: string) => this.request<T>("GET", p);
  private post = <T,>(p: string, b?: unknown) => this.request<T>("POST", p, b ?? {});
  private put = <T,>(p: string, b: unknown) => this.request<T>("PUT", p, b);

  me = () => this.get<Me>("/api/me");
  updateProfile = (p: { phone?: string | null; locationId?: number; departmentId?: number }) => this.put<void>("/api/me", p);
  lookups = () => this.get<Lookups>("/api/lookups");
  technicians = () => this.get<PersonRef[]>("/api/lookups/technicians");

  listTickets = (q: TicketQuery) => this.get<PagedResult<TicketSummary>>("/api/tickets" + toQueryString(q));
  getTicket = (n: number) => this.get<TicketDetail>(`/api/tickets/${n}`);
  createTicket = (t: CreateTicket) => this.post<TicketDetail>("/api/tickets", t);
  updateTicket = (n: number, u: UpdateTicket) => this.request<TicketDetail>("PATCH", `/api/tickets/${n}`, u);
  assign = (n: number, assigneeId: number | null, rowVersion?: string) =>
    this.post<TicketDetail>(`/api/tickets/${n}/assign`, { assigneeId, rowVersion });
  assignToMe = (n: number) => this.post<TicketDetail>(`/api/tickets/${n}/assign-to-me`);
  bulkAssign = async (numbers: number[], assigneeId: number | null) =>
    (await this.post<{ updated: number }>("/api/tickets/bulk-assign", { ticketNumbers: numbers, assigneeId })).updated;
  comment = (n: number, body: string, isInternal: boolean) =>
    this.post<TicketDetail>(`/api/tickets/${n}/comments`, { body, isInternal });
  reopen = (n: number, reason: string) => this.post<TicketDetail>(`/api/tickets/${n}/reopen`, { reason });
  closeTicket = (n: number, reason?: string) => this.post<TicketDetail>(`/api/tickets/${n}/close`, { reason: reason || null });
  upload = (n: number, file: File, isInternal: boolean) => {
    const form = new FormData();
    form.append("file", file);
    form.append("isInternal", String(isInternal));
    return this.request<AttachmentInfo>("POST", `/api/tickets/${n}/attachments`, form);
  };
  download = (a: AttachmentInfo) => this.request<Blob>("GET", `/api/attachments/${a.id}`, undefined, true);
  dashboard = () => this.get<Dashboard>("/api/dashboard");

  savedViews = () => this.get<SavedView[]>("/api/saved-views");
  saveView = (name: string, query: string, isShared = false) => this.post<SavedView>("/api/saved-views", { name, query, isShared });
  deleteView = (id: number) => this.request<void>("DELETE", `/api/saved-views/${id}`);

  adminUsers = (q: { q?: string; role?: string; active?: boolean; page?: number; pageSize?: number }) =>
    this.get<PagedResult<AdminUser>>("/api/admin/users" + toQueryString(q));
  adminCreateUser = (u: object) => this.post<AdminUser>("/api/admin/users", u);
  adminUpdateUser = (id: number, u: object) => this.put<AdminUser>(`/api/admin/users/${id}`, u);
  adminRoles = () => this.get<RoleInfo[]>("/api/admin/roles");
  adminReference = (kind: ReferenceKind) => this.get<ReferenceItem[]>(`/api/admin/${kind}`);
  adminSaveReference = (kind: ReferenceKind, id: number | null, item: ReferenceItemInput) =>
    id === null ? this.post<ReferenceItem>(`/api/admin/${kind}`, item) : this.put<ReferenceItem>(`/api/admin/${kind}/${id}`, item);
  adminSla = () => this.get<SlaPolicy[]>("/api/admin/sla-policies");
  adminSaveSla = (priority: string, p: object) => this.put<SlaPolicy>(`/api/admin/sla-policies/${priority}`, p);
  adminImpactRules = () => this.get<ImpactRule[]>("/api/admin/impact-rules");
  adminSaveImpactRule = (r: ImpactRule) =>
    this.put<ImpactRule>(`/api/admin/impact-rules/${r.impact}`, { label: r.label, priority: r.priority, sortOrder: r.sortOrder });
  adminAudit = (q: object) => this.get<PagedResult<AuditEntry>>("/api/admin/audit" + toQueryString(q));
  adminSettings = () => this.get<AdminSettings>("/api/admin/settings");

  // ---------- Phase 3 ----------
  private del = <T,>(p: string) => this.request<T>("DELETE", p);
  hubToken = () => this.hubCredential();
  team = () => this.get<Technician[]>("/api/technicians");
  people = (q: string) => this.get<PersonSearch[]>("/api/people" + toQueryString({ q }));
  setAvailability = (availability: Availability) => this.put<void>("/api/me/availability", { availability });
  recent = () => this.get<RecentTicket[]>("/api/me/recent");
  notifications = () => this.get<NotificationPage>("/api/notifications");
  markNotificationRead = (id: number) => this.post<void>(`/api/notifications/${id}/read`);
  markAllNotificationsRead = () => this.post<void>("/api/notifications/read-all");

  duplicates = (c: DuplicateCheck) => this.post<DuplicateCandidate[]>("/api/tickets/duplicates", c);
  bulkUpdate = async (u: BulkUpdate) => (await this.post<{ updated: number }>("/api/tickets/bulk-update", u)).updated;
  exportTickets = (q: TicketQuery) => this.request<Blob>("GET", "/api/tickets/export" + toQueryString({ ...q, page: undefined, pageSize: undefined }), undefined, true);
  createOnBehalf = (r: OnBehalf) => this.post<TicketDetail>("/api/tickets/on-behalf", r);
  suggestions = (n: number) => this.get<AssignmentSuggestion[]>(`/api/tickets/${n}/suggestions`);
  link = (n: number, relatedNumber: number) => this.post<TicketDetail>(`/api/tickets/${n}/links`, { relatedNumber });
  unlink = (n: number, related: number) => this.del<TicketDetail>(`/api/tickets/${n}/links/${related}`);
  setParent = (n: number, parentNumber: number | null) => this.put<TicketDetail>(`/api/tickets/${n}/parent`, { parentNumber });
  merge = (n: number, r: MergeRequest) => this.post<TicketDetail>(`/api/tickets/${n}/merge`, r);
  watch = (n: number, userId: number, on: boolean) =>
    on ? this.put<TicketDetail>(`/api/tickets/${n}/watchers/${userId}`, {}) : this.del<TicketDetail>(`/api/tickets/${n}/watchers/${userId}`);
  setTags = (n: number, tags: string[]) => this.put<TicketDetail>(`/api/tickets/${n}/tags`, { tags });
  favorite = (n: number, on: boolean) => (on ? this.put<void>(`/api/tickets/${n}/favorite`, {}) : this.del<void>(`/api/tickets/${n}/favorite`));
  escalate = (n: number, reason: string, priority?: TicketPriority | null) => this.post<TicketDetail>(`/api/tickets/${n}/escalate`, { reason, priority: priority ?? null });
  allTags = () => this.get<string[]>("/api/tags");
  slaEvents = (q: { kind?: string; ticket?: number; page?: number }) => this.get<PagedResult<SlaEvent>>("/api/sla-events" + toQueryString(q));

  incidents = (q: { status?: string; major?: boolean; q?: string; page?: number; pageSize?: number }) =>
    this.get<PagedResult<IncidentSummary>>("/api/incidents" + toQueryString(q));
  incident = (n: number) => this.get<IncidentDetail>(`/api/incidents/${n}`);
  createIncident = (i: IncidentInput) => this.post<IncidentDetail>("/api/incidents", i);
  updateIncident = (n: number, p: IncidentPatch) => this.request<IncidentDetail>("PATCH", `/api/incidents/${n}`, p);
  incidentNote = (n: number, body: string, isPublic: boolean) => this.post<IncidentDetail>(`/api/incidents/${n}/updates`, { body, isPublic });
  incidentTickets = (n: number, ticketNumbers: number[], add: boolean) =>
    this.post<IncidentDetail>(`/api/incidents/${n}/tickets${add ? "" : "/remove"}`, { ticketNumbers });

  catalog = () => this.get<CatalogItem[]>("/api/catalog");
  submitRequest = (r: CatalogRequest) => this.post<TicketDetail>("/api/catalog/requests", r);
  approvals = (pending: boolean) => this.get<MyApproval[]>("/api/approvals" + toQueryString({ pending }));
  decide = (id: number, approve: boolean, comment?: string) => this.post<MyApproval>(`/api/approvals/${id}/decision`, { approve, comment: comment || null });

  ticketTemplates = (all = false) => this.get<TicketTemplate[]>("/api/ticket-templates" + toQueryString({ all: all || undefined }));
  replyTemplates = () => this.get<ReplyTemplate[]>("/api/reply-templates");
  saveReplyTemplate = (id: number | null, t: ReplyTemplateInput) =>
    id === null ? this.post<ReplyTemplate>("/api/reply-templates", t) : this.put<ReplyTemplate>(`/api/reply-templates/${id}`, t);
  deleteReplyTemplate = (id: number) => this.del<void>(`/api/reply-templates/${id}`);
  replyTemplateUsed = (id: number) => this.post<void>(`/api/reply-templates/${id}/used`);

  adminSaveTicketTemplate = (id: number | null, t: TicketTemplateInput) =>
    id === null ? this.post<TicketTemplate>("/api/admin/ticket-templates", t) : this.put<TicketTemplate>(`/api/admin/ticket-templates/${id}`, t);
  adminRequestTypes = () => this.get<RequestTypeAdmin[]>("/api/admin/request-types");
  adminSaveRequestType = (id: number, t: RequestTypeInput) => this.put<RequestTypeAdmin>(`/api/admin/request-types/${id}`, t);
  adminAppSettings = () => this.get<AppSettingsV>("/api/admin/app-settings");
  adminSaveAppSettings = (s: Partial<AppSettingsV>) => this.put<AppSettingsV>("/api/admin/app-settings", s);
  adminSetSkills = (userId: number, categoryIds: number[]) => this.put<void>(`/api/admin/users/${userId}/skills`, { categoryIds });
  adminSetManager = async (userId: number, managerId: number | null) => { await this.put<AdminUser>(`/api/admin/users/${userId}`, { managerId: managerId ?? 0 }); };
  adminSchedules = () => this.get<Schedule[]>("/api/admin/schedules");
  adminSaveSchedule = (id: number | null, s: ScheduleInput) =>
    id === null ? this.post<Schedule>("/api/admin/schedules", s) : this.put<Schedule>(`/api/admin/schedules/${id}`, s);
  adminAddHoliday = async (scheduleId: number, date: string, name: string) => { await this.post(`/api/admin/schedules/${scheduleId}/holidays`, { date, name }); };
  adminDeleteHoliday = (id: number) => this.del<void>(`/api/admin/holidays/${id}`);
  adminSetLocationSchedule = (locationId: number, scheduleId: number | null) => this.put<void>(`/api/admin/locations/${locationId}/schedule`, { scheduleId });
  adminEscalationRules = () => this.get<EscalationRule[]>("/api/admin/escalation-rules");
  adminSaveEscalationRule = (id: number | null, r: EscalationRuleInput) =>
    id === null ? this.post<EscalationRule>("/api/admin/escalation-rules", r) : this.put<EscalationRule>(`/api/admin/escalation-rules/${id}`, r);
}
