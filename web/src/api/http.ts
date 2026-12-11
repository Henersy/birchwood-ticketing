import { ApiError, ApiErrors, toQueryString, type HelpDeskApi } from "./api";
import type {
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
  constructor(private readonly authorize: Authorizer, private readonly onUnauthorized: () => void) {}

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

  listTickets = (q: TicketQuery) => this.get<PagedResult<TicketSummary>>("/api/tickets" + toQueryString({ ...q }));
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
  upload = (n: number, file: File, isInternal: boolean) => {
    const form = new FormData();
    form.append("file", file);
    form.append("isInternal", String(isInternal));
    return this.request<AttachmentInfo>("POST", `/api/tickets/${n}/attachments`, form);
  };
  download = (a: AttachmentInfo) => this.request<Blob>("GET", `/api/attachments/${a.id}`, undefined, true);
  dashboard = () => this.get<Dashboard>("/api/dashboard");

  savedViews = () => this.get<SavedView[]>("/api/saved-views");
  saveView = (name: string, query: string) => this.post<SavedView>("/api/saved-views", { name, query });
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
  adminAudit = (q: object) => this.get<PagedResult<AuditEntry>>("/api/admin/audit" + toQueryString(q as Record<string, string>));
  adminSettings = () => this.get<AdminSettings>("/api/admin/settings");
}
