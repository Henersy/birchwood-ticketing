import type {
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
  upload(n: number, file: File, isInternal: boolean): Promise<AttachmentInfo>;
  download(a: AttachmentInfo): Promise<Blob>;
  dashboard(): Promise<Dashboard>;

  savedViews(): Promise<SavedView[]>;
  saveView(name: string, query: string): Promise<SavedView>;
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

export function toQueryString(q: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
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
