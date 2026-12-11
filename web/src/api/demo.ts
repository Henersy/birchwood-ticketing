/**
 * PUBLIC DEMO ONLY (GitHub Pages). Fictional people, sites and tickets, kept in this browser tab's sessionStorage.
 * It never calls a server: this file is the whole "back end" of the demo build, and it is not included in the
 * production build (session.tsx imports it only when VITE_APP_MODE=demo). It imitates the real API's rules loosely
 * so the demo behaves sensibly; the real rules live in the ASP.NET Core server.
 */
import { ApiError, type HelpDeskApi } from "./api";
import type {
  Activity, ActivityType, AdminSettings, AdminUser, AttachmentInfo, AuditEntry, BusinessImpact, Comment, CreateTicket, Dashboard,
  DevAccount, ImpactRule, Lookups, Me, PagedResult, PersonRef, ReferenceItem, ReferenceItemInput, ReferenceKind, Role, RoleInfo,
  SavedView, SlaPolicy, TicketDetail, TicketPriority, TicketQuery, TicketStatus, TicketSummary, UpdateTicket,
} from "./types";

const DOMAIN = "birchwood-demo.test";
const STORE = "bw.demo.state.v1";
const ROLE_LABEL: Record<Role, string> = { Requester: "Requester", ITStaff: "IT Staff", Administrator: "Administrator" };
const STATUS_LABEL: Record<TicketStatus, string> = { Open: "Open", InProgress: "In Progress", WaitingOnRequester: "Waiting on Requester", Resolved: "Resolved", Closed: "Closed" };
const PRIORITY_LABEL: Record<TicketPriority, string> = { P1Critical: "P1 Critical", P2High: "P2 High", P3Medium: "P3 Medium", P4Low: "P4 Low" };
const OPEN: TicketStatus[] = ["Open", "InProgress", "WaitingOnRequester"];
const PRIORITY_RANK: Record<TicketPriority, number> = { P1Critical: 1, P2High: 2, P3Medium: 3, P4Low: 4 };

interface DUser { id: number; email: string; name: string; role: Role; dept: number; loc: number; active: boolean; jobTitle: string; phone: string | null; createdAt: string; lastSignIn: string | null }
interface DTicket {
  number: number; subject: string; description: string; status: TicketStatus; priority: TicketPriority; impact: BusinessImpact;
  categoryId: number; locationId: number; departmentId: number | null; productionLine: string | null; asset: string | null; contact: string | null;
  requesterId: number; assigneeId: number | null; resolutionNotes: string | null; createdAt: string; updatedAt: string;
  firstResponseAt: string | null; resolvedAt: string | null; version: number;
  comments: { id: number; authorId: number; body: string; internal: boolean; at: string }[];
  activity: { id: number; type: ActivityType; text: string; actorId: number | null; internal: boolean; at: string }[];
  files: { id: string; name: string; type: string; size: number; byId: number; internal: boolean; at: string }[];
}
interface State {
  users: DUser[]; tickets: DTicket[]; locations: ReferenceItem[]; departments: ReferenceItem[]; categories: ReferenceItem[];
  sla: SlaPolicy[]; rules: ImpactRule[]; views: (SavedView & { ownerId: number })[]; audit: AuditEntry[]; seq: number;
}

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function ref(names: string[], production: string[] = [], code = false): ReferenceItem[] {
  return names.map((name, i) => ({ id: i + 1, name, code: code ? `L${i + 1}` : null, isActive: true, sortOrder: (i + 1) * 10, isProductionRelated: production.includes(name) }));
}

function seed(): State {
  const locations = ref(["Plant 1", "Plant 2", "Distribution Center"], [], true);
  const departments = ref(["Production", "Shipping & Receiving", "Quality Assurance", "Maintenance", "Sanitation", "Warehouse", "Office / Administration", "Sales", "Human Resources", "Information Technology"]);
  const categories = ref(["Computer / Laptop", "Printer / Label Printer", "Barcode Scanner", "Production Systems", "Microsoft 365", "Active Directory / Account Access",
    "Network / Wi-Fi", "Security Cameras", "ERP Systems", "Mobile Devices", "Hardware Requests", "Software Requests", "Other"],
    ["Printer / Label Printer", "Barcode Scanner", "Production Systems"]);
  const u = (id: number, local: string, name: string, role: Role, dept: number, loc: number, jobTitle: string, phone: string | null = null): DUser =>
    ({ id, email: `${local}@${DOMAIN}`, name, role, dept, loc, active: true, jobTitle, phone, createdAt: iso(120 * DAY), lastSignIn: iso(id * HOUR) });
  const users = [
    u(1, "alex.morgan", "Alex Morgan", "Administrator", 10, 1, "IT Manager", "Ext. 2100"),
    u(2, "jordan.lee", "Jordan Lee", "ITStaff", 10, 1, "Systems Technician", "Ext. 2104"),
    u(3, "sam.patel", "Sam Patel", "ITStaff", 10, 2, "Desktop Support Technician", "Ext. 2210"),
    u(4, "dana.whitfield", "Dana Whitfield", "Requester", 1, 1, "Production Supervisor, Line 2", "Ext. 1452"),
    u(5, "chris.romero", "Chris Romero", "Requester", 2, 3, "Shipping Lead", "Ext. 3301"),
    u(6, "taylor.nguyen", "Taylor Nguyen", "Requester", 3, 2, "QA Technician"),
    u(7, "morgan.blake", "Morgan Blake", "Requester", 7, 1, "Accounts Payable Specialist"),
    u(8, "riley.chen", "Riley Chen", "Requester", 4, 2, "Maintenance Planner"),
  ];
  let c = 1, a = 1;
  const T = (n: number, o: Partial<DTicket> & Pick<DTicket, "subject" | "description" | "categoryId" | "locationId" | "requesterId">, age: number,
    convo: [number, string, boolean, number][] = []): DTicket => {
    const t: DTicket = {
      number: n, status: "Open", priority: "P3Medium", impact: "SingleEmployeeAffected", departmentId: users[o.requesterId - 1]!.dept,
      productionLine: null, asset: null, contact: null, assigneeId: null, resolutionNotes: null, createdAt: iso(age), updatedAt: iso(age),
      firstResponseAt: null, resolvedAt: null, version: 1, comments: [], activity: [], files: [], ...o,
    };
    t.activity.push({ id: a++, type: "Created", text: `Ticket submitted by ${users[t.requesterId - 1]!.name}`, actorId: t.requesterId, internal: false, at: t.createdAt });
    if (t.assigneeId) t.activity.push({ id: a++, type: "Assigned", text: `Assigned to ${users[t.assigneeId - 1]!.name}`, actorId: 1, internal: false, at: iso(age - 4 * MIN) });
    for (const [who, body, internal, ago] of convo) {
      t.comments.push({ id: c++, authorId: who, body, internal, at: iso(ago) });
      t.activity.push({ id: a++, type: internal ? "InternalNote" : "PublicReply", text: internal ? `Internal note by ${users[who - 1]!.name}` : `Reply from ${users[who - 1]!.name}`, actorId: who, internal, at: iso(ago) });
      if (!internal && who <= 3 && !t.firstResponseAt) t.firstResponseAt = iso(ago);
      t.updatedAt = iso(ago);
    }
    if (t.status === "Resolved") t.activity.push({ id: a++, type: "Resolved", text: `Resolved by ${users[(t.assigneeId ?? 2) - 1]!.name}`, actorId: t.assigneeId, internal: false, at: t.resolvedAt! });
    return t;
  };
  const tickets: DTicket[] = [
    T(1048, { subject: "Line 2 Zebra label printer printing blank labels, case packing stopped", categoryId: 2, locationId: 1, requesterId: 4, priority: "P1Critical",
      impact: "ProductionOrShippingStopped", productionLine: "Line 2", asset: "BW-P1-LBL-02", status: "InProgress", assigneeId: 2,
      description: "The ZT411 on Line 2 started feeding blank labels about 20 minutes ago. Ribbon looks fine. We've stopped case packing until labels print. Restarting the printer didn't help." },
      35 * MIN, [[2, "On my way to Line 2 now. Please keep the printer powered on so I can pull its configuration.", false, 28 * MIN],
        [2, "Print head calibration lost after this morning's sanitation washdown. Bringing a spare ZT411 from IT stores in case recalibration fails.", true, 15 * MIN]]),
    T(1047, { subject: "Shipping dock handheld scanners can't connect to Wi-Fi", categoryId: 3, locationId: 3, requesterId: 5, priority: "P2High",
      impact: "MultipleEmployeesAffected", asset: "BW-DC-HH-07", status: "Open",
      description: "Three of our Honeywell CT45 scanners at docks 4–6 show 'No network' since shift change. Other devices in the office are fine. We're scanning pallets by hand." }, 70 * MIN),
    T(1046, { subject: "Outlook keeps asking for my password", categoryId: 5, locationId: 1, requesterId: 7, status: "WaitingOnRequester", assigneeId: 3,
      description: "Since yesterday Outlook pops up a sign-in window every few minutes. Teams works fine." },
      26 * HOUR, [[3, "Can you tell me whether this happens on your desk PC, your laptop, or both? And did you change your password recently?", false, 20 * HOUR]]),
    T(1045, { subject: "QA lab PC very slow when opening batch records", categoryId: 1, locationId: 2, requesterId: 6, asset: "BW-P2-WS-031", status: "Open",
      description: "Opening a batch record in the quality system takes 2–3 minutes. It used to take a few seconds. The PC is BW-P2-WS-031 in the QA lab." }, 5 * HOUR),
    T(1044, { subject: "Line 4 HMI shows 'Recipe server unavailable'", categoryId: 4, locationId: 2, requesterId: 8, priority: "P2High", impact: "MultipleEmployeesAffected",
      productionLine: "Line 4", status: "InProgress", assigneeId: 2,
      description: "The operator panel on Line 4 can't load recipes from the server. Line is running on the last loaded recipe but changeover at 2 pm will be blocked." },
      3 * HOUR, [[2, "Checking the network switch for Line 4 first. I won't change anything on the PLC or HMI itself; controls engineering owns those.", false, 2 * HOUR]]),
    T(1043, { subject: "New hire needs ERP and email access", categoryId: 6, locationId: 3, requesterId: 5, priority: "P4Low", impact: "GeneralRequest",
      description: "A new shipping clerk starts Monday. They need an email account, ERP order-entry access and a badge-printer login." }, 2 * DAY),
    T(1042, { subject: "Security camera at receiving door 3 is offline", categoryId: 8, locationId: 3, requesterId: 5, status: "Open", assigneeId: 3,
      description: "The camera view for receiving door 3 is black on the monitor in the guard shack." }, 9 * HOUR),
    T(1041, { subject: "Excel crashes when opening the weekly yield report", categoryId: 5, locationId: 1, requesterId: 4, status: "Resolved", assigneeId: 3,
      resolutionNotes: "Repaired the Office installation and cleared a corrupted add-in cache. The report opens normally now.", resolvedAt: iso(20 * HOUR),
      description: "Excel closes without an error when I open the yield report from the shared drive." },
      3 * DAY, [[3, "I've repaired Office on your PC. Can you try the report again?", false, 21 * HOUR], [4, "It works now, thanks!", false, 20.5 * HOUR]]),
    T(1040, { subject: "Request: second monitor for maintenance planning desk", categoryId: 11, locationId: 2, requesterId: 8, priority: "P4Low", impact: "GeneralRequest",
      status: "Resolved", assigneeId: 2, resolutionNotes: "Installed a 24\" monitor from IT stock (asset BW-000612).", resolvedAt: iso(4 * DAY),
      description: "Planning work orders on one small screen is slow. Could I get a second monitor?" }, 8 * DAY),
    T(1039, { subject: "Can't print to the office copier from my laptop", categoryId: 2, locationId: 1, requesterId: 7, status: "Resolved", assigneeId: 2,
      resolutionNotes: "Re-added the copier with the current print driver.", resolvedAt: iso(6 * HOUR), description: "Jobs sit in the queue and never print." }, 2 * DAY),
  ];
  tickets[0]!.files.push({ id: "demo-f1", name: "line2-blank-label.jpg", type: "image/jpeg", size: 184_220, byId: 4, internal: false, at: iso(34 * MIN) });
  tickets[0]!.firstResponseAt = iso(28 * MIN);
  const sla: SlaPolicy[] = [
    { priority: "P1Critical", priorityLabel: "P1 Critical", name: "P1 Critical: production/shipping stopped or site-wide outage", firstResponseMinutes: 15, resolutionMinutes: 240, warningAtPercent: 50, escalateIfUnassignedMinutes: 10, escalationContact: "IT Manager", notifyImmediately: true },
    { priority: "P2High", priorityLabel: "P2 High", name: "P2 High: significant disruption or multiple employees", firstResponseMinutes: 60, resolutionMinutes: 480, warningAtPercent: 75, escalateIfUnassignedMinutes: 60, escalationContact: null, notifyImmediately: false },
    { priority: "P3Medium", priorityLabel: "P3 Medium", name: "P3 Medium: individual employee issue", firstResponseMinutes: 240, resolutionMinutes: 4320, warningAtPercent: 80, escalateIfUnassignedMinutes: null, escalationContact: null, notifyImmediately: false },
    { priority: "P4Low", priorityLabel: "P4 Low", name: "P4 Low: general or non-urgent request", firstResponseMinutes: 1440, resolutionMinutes: 14400, warningAtPercent: 80, escalateIfUnassignedMinutes: null, escalationContact: null, notifyImmediately: false },
  ];
  const rules: ImpactRule[] = [
    { impact: "ProductionOrShippingStopped", label: "Production or shipping is stopped", priority: "P1Critical", priorityLabel: "P1 Critical", sortOrder: 10 },
    { impact: "SiteWideOutage", label: "Major outage affecting a whole site", priority: "P1Critical", priorityLabel: "P1 Critical", sortOrder: 20 },
    { impact: "MultipleEmployeesAffected", label: "Several people or a whole area can't work normally", priority: "P2High", priorityLabel: "P2 High", sortOrder: 30 },
    { impact: "SingleEmployeeAffected", label: "Only me (or one person) is affected", priority: "P3Medium", priorityLabel: "P3 Medium", sortOrder: 40 },
    { impact: "GeneralRequest", label: "General request or question, not urgent", priority: "P4Low", priorityLabel: "P4 Low", sortOrder: 50 },
  ];
  const state: State = { users, tickets, locations, departments, categories, sla, rules, views: [], audit: [], seq: 2000 };
  for (const t of tickets) applySla(state, t, new Date(t.createdAt).getTime());
  return state;
}

function applySla(s: State, t: DTicket, from = Date.now()) {
  const p = s.sla.find((x) => x.priority === t.priority)!;
  (t as DTicket & { frDue?: string; resDue?: string }).frDue = new Date(from + p.firstResponseMinutes * MIN).toISOString();
  (t as DTicket & { frDue?: string; resDue?: string }).resDue = new Date(from + p.resolutionMinutes * MIN).toISOString();
}
const due = (t: DTicket) => t as DTicket & { frDue?: string; resDue?: string };

export function demoAccounts(): DevAccount[] {
  const s = load();
  return s.users.filter((u) => u.active && [1, 2, 4, 5].includes(u.id)).map((u) => ({
    email: u.email, displayName: u.name, role: u.role, roleLabel: ROLE_LABEL[u.role], department: s.departments.find((d) => d.id === u.dept)?.name ?? null,
  }));
}

function load(): State {
  try { const raw = sessionStorage.getItem(STORE); if (raw) return JSON.parse(raw) as State; } catch { /* fall through */ }
  const s = seed(); save(s); return s;
}
function save(s: State) { try { sessionStorage.setItem(STORE, JSON.stringify(s)); } catch { /* storage full: demo keeps working in memory */ } }

const fail = (status: number, title: string, detail?: string): never => { throw new ApiError(status, title, detail); };
const pause = () => new Promise((r) => setTimeout(r, 120));

export class DemoApi implements HelpDeskApi {
  private blobs = new Map<string, Blob>();
  constructor(private readonly currentEmail: () => string | null) {}

  private ctx() {
    const s = load();
    const me = s.users.find((u) => u.email === this.currentEmail() && u.active);
    if (!me) fail(401, "Please sign in.");
    return { s, me: me!, staff: me!.role !== "Requester", admin: me!.role === "Administrator" };
  }
  private staffOnly() { const c = this.ctx(); if (!c.staff) fail(403, "Not allowed."); return c; }
  private adminOnly() { const c = this.ctx(); if (!c.admin) fail(403, "Not allowed."); return c; }
  private person(s: State, id: number | null): PersonRef | null { const u = id ? s.users.find((x) => x.id === id) : null; return u ? { id: u.id, name: u.name } : null; }
  private audit(s: State, actor: DUser, action: string, entityType: string, entityId: string, details?: object) {
    s.audit.unshift({ id: s.audit.length + 1, occurredAt: new Date().toISOString(), actorUserId: actor.id, actorName: actor.name, action, entityType, entityId, details: details ? JSON.stringify(details) : null, ipAddress: "demo" });
  }
  private act(t: DTicket, type: ActivityType, text: string, actorId: number | null, internal = false) {
    t.activity.push({ id: Date.now() + Math.random(), type, text, actorId, internal, at: new Date().toISOString() });
    t.updatedAt = new Date().toISOString(); t.version++;
  }
  private find(s: State, n: number, me: DUser, staff: boolean) {
    const t = s.tickets.find((x) => x.number === n);
    if (!t || (!staff && t.requesterId !== me.id)) fail(404, "Ticket not found.");
    return t!;
  }

  private summary(s: State, t: DTicket): TicketSummary {
    const cat = s.categories.find((c) => c.id === t.categoryId)!;
    return {
      number: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, status: t.status, statusLabel: STATUS_LABEL[t.status],
      priority: t.priority, priorityLabel: PRIORITY_LABEL[t.priority], category: cat.name, isProductionRelated: cat.isProductionRelated,
      location: s.locations.find((l) => l.id === t.locationId)!.name, department: s.departments.find((d) => d.id === t.departmentId)?.name ?? null,
      requester: this.person(s, t.requesterId)!, assignee: this.person(s, t.assigneeId), createdAt: t.createdAt, updatedAt: t.updatedAt,
      resolutionDueAt: due(t).resDue ?? null, isOverdue: OPEN.includes(t.status) && !!due(t).resDue && new Date(due(t).resDue!).getTime() < Date.now(),
    };
  }
  private detail(s: State, t: DTicket, staff: boolean): TicketDetail {
    const r = s.users.find((u) => u.id === t.requesterId)!;
    const comments: Comment[] = t.comments.filter((c) => staff || !c.internal).map((c) => {
      const au = s.users.find((u) => u.id === c.authorId)!;
      return { id: c.id, author: { id: au.id, name: au.name }, authorIsStaff: au.role !== "Requester", body: c.body, isInternal: c.internal, createdAt: c.at };
    });
    const activity: Activity[] = t.activity.filter((x) => staff || !x.internal).map((x) => ({ id: x.id, type: x.type, description: x.text, actor: this.person(s, x.actorId), isInternal: x.internal, createdAt: x.at }));
    const attachments: AttachmentInfo[] = t.files.filter((f) => staff || !f.internal).map((f) => ({
      id: f.id, fileName: f.name, contentType: f.type, sizeBytes: f.size, uploadedBy: this.person(s, f.byId)!, isInternal: f.internal, createdAt: f.at, scanStatus: "NotScanned",
    }));
    return {
      ...this.summary(s, t), description: t.description, businessImpact: t.impact, categoryId: t.categoryId, locationId: t.locationId, departmentId: t.departmentId,
      productionLine: t.productionLine, computerNameOrAssetTag: t.asset, contactInfo: t.contact, requesterEmail: r.email, requesterPhone: r.phone,
      requesterJobTitle: r.jobTitle, resolutionNotes: t.resolutionNotes, firstResponseAt: t.firstResponseAt, resolvedAt: t.resolvedAt,
      firstResponseDueAt: due(t).frDue ?? null, canReopen: !staff && t.status === "Resolved" && !!t.resolvedAt && Date.now() - new Date(t.resolvedAt).getTime() < 14 * DAY,
      rowVersion: String(t.version), asset: null, comments, activity, attachments,
    };
  }

  async me(): Promise<Me> {
    await pause();
    const { s, me } = this.ctx();
    const dept = s.departments.find((d) => d.id === me.dept), loc = s.locations.find((l) => l.id === me.loc);
    const perms: Record<Role, string[]> = {
      Requester: ["Submit tickets", "View own tickets", "Reply and upload screenshots", "Reopen resolved tickets"],
      ITStaff: ["Everything a requester can do", "View and work all tickets", "Assign tickets", "Internal notes", "Resolve tickets", "View assets"],
      Administrator: ["Everything IT Staff can do", "Manage users and roles", "Manage locations, departments, categories", "Manage SLA policies", "View audit log"],
    };
    return { id: me.id, email: me.email, displayName: me.name, role: me.role, roleLabel: ROLE_LABEL[me.role], departmentId: me.dept, department: dept?.name ?? null,
      locationId: me.loc, location: loc?.name ?? null, jobTitle: me.jobTitle, phone: me.phone, authMode: "Demo", permissions: perms[me.role] };
  }
  async updateProfile(p: { phone?: string | null; locationId?: number; departmentId?: number }) {
    const { s, me } = this.ctx();
    const u = s.users.find((x) => x.id === me.id)!;
    if (p.phone !== undefined) u.phone = p.phone || null;
    if (p.locationId) u.loc = p.locationId;
    if (p.departmentId) u.dept = p.departmentId;
    save(s);
  }
  async lookups(): Promise<Lookups> {
    const { s } = this.ctx();
    const act = (x: ReferenceItem[]) => x.filter((i) => i.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      categories: act(s.categories).map((c) => ({ id: c.id, name: c.name, isProductionRelated: c.isProductionRelated })),
      locations: act(s.locations).map((x) => ({ id: x.id, name: x.name })), departments: act(s.departments).map((x) => ({ id: x.id, name: x.name })),
      priorities: Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label })),
      statuses: Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
      businessImpacts: s.rules.map((r) => ({ value: r.impact, label: r.label, description: r.priority })),
    };
  }
  async technicians() { const { s } = this.staffOnly(); return s.users.filter((u) => u.active && u.role !== "Requester").map((u) => ({ id: u.id, name: u.name })); }

  async listTickets(q: TicketQuery): Promise<PagedResult<TicketSummary>> {
    await pause();
    const { s, me, staff } = this.ctx();
    let list = s.tickets.filter((t) => staff || t.requesterId === me.id);
    const now = Date.now();
    const view = (q.view ?? "all").toLowerCase();
    const isOpen = (t: DTicket) => OPEN.includes(t.status);
    const views: Record<string, (t: DTicket) => boolean> = {
      all: () => true, open: isOpen, resolved: (t) => t.status === "Resolved" || t.status === "Closed",
      mine: (t) => isOpen(t) && t.assigneeId === me.id, unassigned: (t) => isOpen(t) && !t.assigneeId,
      critical: (t) => isOpen(t) && t.priority === "P1Critical", waiting: (t) => t.status === "WaitingOnRequester",
      overdue: (t) => isOpen(t) && new Date(due(t).resDue ?? 0).getTime() < now,
    };
    if (!views[view] || (!staff && !["all", "open", "resolved"].includes(view))) fail(400, "Unknown view.");
    list = list.filter(views[view]!);
    const csv = (v?: string) => (v ? v.split(",").filter(Boolean) : []);
    if (csv(q.status).length) list = list.filter((t) => csv(q.status).includes(t.status));
    if (csv(q.priority).length) list = list.filter((t) => csv(q.priority).includes(t.priority));
    if (q.categoryId) list = list.filter((t) => t.categoryId === Number(q.categoryId));
    if (q.locationId) list = list.filter((t) => t.locationId === Number(q.locationId));
    if (q.departmentId) list = list.filter((t) => t.departmentId === Number(q.departmentId));
    if (staff && q.assignee) list = list.filter((t) => q.assignee === "me" ? t.assigneeId === me.id : q.assignee === "none" ? !t.assigneeId : t.assigneeId === Number(q.assignee));
    if (q.createdFrom) list = list.filter((t) => t.createdAt >= q.createdFrom!);
    if (q.createdTo) list = list.filter((t) => t.createdAt.slice(0, 10) <= q.createdTo!);
    const search = q.q?.trim().toLowerCase();
    if (search) {
      const n = Number(search.replace(/^bw-/, ""));
      list = list.filter((t) => t.number === n || [t.subject, t.description, s.users.find((u) => u.id === t.requesterId)!.name, t.asset ?? ""].some((x) => x.toLowerCase().includes(search)));
    }
    const sums = list.map((t) => this.summary(s, t));
    const key = q.sort ?? "updated";
    const asc = q.dir ? q.dir === "asc" : ["subject", "requester", "location", "assignee", "due", "priority"].includes(key);
    const val = (t: TicketSummary): string | number => ({
      updated: t.updatedAt, created: t.createdAt, number: t.number, priority: PRIORITY_RANK[t.priority], status: t.status, subject: t.subject.toLowerCase(),
      requester: t.requester.name, location: t.location, assignee: t.assignee?.name ?? "", due: t.resolutionDueAt ?? "9999",
    } as Record<string, string | number>)[key] ?? t.updatedAt;
    sums.sort((a, b) => { const x = val(a), y = val(b); const c = x < y ? -1 : x > y ? 1 : b.number - a.number; return x === y ? b.number - a.number : asc ? c : -c; });
    const size = Math.min(Math.max(q.pageSize ?? 25, 1), 100), page = Math.max(q.page ?? 1, 1);
    return { items: sums.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: sums.length };
  }
  async getTicket(n: number) { await pause(); const { s, me, staff } = this.ctx(); return this.detail(s, this.find(s, n, me, staff), staff); }
  async createTicket(c: CreateTicket) {
    await pause();
    const { s, me, staff } = this.ctx();
    if (!c.subject?.trim() || !c.description?.trim()) fail(400, "Please fill in the subject and description.");
    const rule = s.rules.find((r) => r.impact === c.businessImpact);
    const t: DTicket = {
      number: Math.max(...s.tickets.map((x) => x.number)) + 1, subject: c.subject.trim(), description: c.description.trim(), status: "Open",
      priority: rule?.priority ?? "P3Medium", impact: c.businessImpact, categoryId: c.categoryId, locationId: c.locationId, departmentId: c.departmentId ?? me.dept,
      productionLine: c.productionLine || null, asset: c.computerNameOrAssetTag || null, contact: c.contactInfo || null, requesterId: me.id, assigneeId: null,
      resolutionNotes: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), firstResponseAt: null, resolvedAt: null, version: 1,
      comments: [], activity: [], files: [],
    };
    applySla(s, t);
    this.act(t, "Created", `Ticket submitted by ${me.name}`, me.id);
    s.tickets.push(t); save(s);
    return this.detail(s, t, staff);
  }
  async updateTicket(n: number, u: UpdateTicket) {
    await pause();
    const { s, me, staff, admin } = this.staffOnly();
    const t = this.find(s, n, me, staff);
    if (u.rowVersion !== String(t.version)) fail(409, "This ticket was changed by someone else.", "Reload it and try again.");
    if (u.status && u.status !== t.status) {
      if (t.status === "Closed" && !(admin && u.status === "Open")) fail(400, "Closed tickets can't be changed.");
      if (u.status === "Resolved" && !(u.resolutionNotes ?? t.resolutionNotes)) fail(400, "Add resolution notes before resolving.");
      const from = t.status; t.status = u.status;
      if (u.status === "Resolved") { t.resolvedAt = new Date().toISOString(); this.act(t, "Resolved", `Resolved by ${me.name}`, me.id); }
      else { if (from === "Resolved") t.resolvedAt = null; this.act(t, "StatusChanged", `Status changed from ${STATUS_LABEL[from]} to ${STATUS_LABEL[u.status]} by ${me.name}`, me.id); }
    }
    if (u.priority && u.priority !== t.priority) { this.act(t, "PriorityChanged", `Priority changed from ${PRIORITY_LABEL[t.priority]} to ${PRIORITY_LABEL[u.priority]} by ${me.name}`, me.id); t.priority = u.priority; applySla(s, t, new Date(t.createdAt).getTime()); }
    if (u.categoryId && u.categoryId !== t.categoryId) { t.categoryId = u.categoryId; this.act(t, "FieldChanged", `Category changed by ${me.name}`, me.id); }
    if (u.locationId && u.locationId !== t.locationId) { t.locationId = u.locationId; this.act(t, "FieldChanged", `Location changed by ${me.name}`, me.id); }
    if (u.departmentId && u.departmentId !== t.departmentId) { t.departmentId = u.departmentId; this.act(t, "FieldChanged", `Department changed by ${me.name}`, me.id); }
    if (u.productionLine !== undefined && (u.productionLine || null) !== t.productionLine) { t.productionLine = u.productionLine || null; this.act(t, "FieldChanged", `Production line set by ${me.name}`, me.id); }
    if (u.resolutionNotes !== undefined) t.resolutionNotes = u.resolutionNotes;
    save(s);
    return this.detail(s, t, staff);
  }
  async assign(n: number, assigneeId: number | null) {
    await pause();
    const { s, me, staff } = this.staffOnly();
    const t = this.find(s, n, me, staff);
    if (assigneeId && !s.users.some((x) => x.id === assigneeId && x.active && x.role !== "Requester")) fail(400, "Tickets can only be assigned to active IT staff.");
    if (t.assigneeId !== assigneeId) {
      t.assigneeId = assigneeId;
      this.act(t, assigneeId ? "Assigned" : "Unassigned", assigneeId ? `Assigned to ${s.users.find((x) => x.id === assigneeId)!.name} by ${me.name}` : `Unassigned by ${me.name}`, me.id);
      if (assigneeId && t.status === "Open") t.status = "InProgress";
    }
    save(s);
    return this.detail(s, t, staff);
  }
  assignToMe(n: number) { return this.assign(n, this.ctx().me.id); }
  async bulkAssign(numbers: number[], assigneeId: number | null) { for (const n of numbers) await this.assign(n, assigneeId); return numbers.length; }
  async comment(n: number, body: string, isInternal: boolean) {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = this.find(s, n, me, staff);
    if (isInternal && !staff) fail(403, "Not allowed.");
    if (t.status === "Closed") fail(400, "This ticket is closed.");
    t.comments.push({ id: Date.now(), authorId: me.id, body: body.trim(), internal: isInternal, at: new Date().toISOString() });
    this.act(t, isInternal ? "InternalNote" : "PublicReply", isInternal ? `Internal note by ${me.name}` : `Reply from ${me.name}`, me.id, isInternal);
    if (staff && !isInternal && !t.firstResponseAt) t.firstResponseAt = new Date().toISOString();
    if (!staff && t.status === "WaitingOnRequester") { t.status = "Open"; this.act(t, "StatusChanged", "Status changed to Open after the requester replied", null); }
    save(s);
    return this.detail(s, t, staff);
  }
  async reopen(n: number, reason: string) {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = this.find(s, n, me, staff);
    if (t.status !== "Resolved") fail(400, "Only resolved tickets can be reopened.");
    t.status = "Open"; t.resolvedAt = null;
    t.comments.push({ id: Date.now(), authorId: me.id, body: reason.trim(), internal: false, at: new Date().toISOString() });
    this.act(t, "Reopened", `Reopened by ${me.name}`, me.id);
    save(s);
    return this.detail(s, t, staff);
  }
  async upload(n: number, file: File, isInternal: boolean): Promise<AttachmentInfo> {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = this.find(s, n, me, staff);
    if (file.size > 10 * 1024 * 1024) fail(400, "That file is larger than 10 MB.");
    if (!/\.(png|jpe?g|gif|webp|pdf|docx|xlsx|txt|log|csv)$/i.test(file.name)) fail(400, "That type of file isn't allowed.");
    const id = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.blobs.set(id, file);
    const f = { id, name: file.name, type: file.type || "application/octet-stream", size: file.size, byId: me.id, internal: staff && isInternal, at: new Date().toISOString() };
    t.files.push(f);
    this.act(t, "AttachmentAdded", `${me.name} attached ${file.name}`, me.id, f.internal);
    save(s);
    return { id, fileName: f.name, contentType: f.type, sizeBytes: f.size, uploadedBy: { id: me.id, name: me.name }, isInternal: f.internal, createdAt: f.at, scanStatus: "NotScanned" };
  }
  async download(a: AttachmentInfo) {
    return this.blobs.get(a.id) ?? new Blob([`Demo file "${a.fileName}". Files in the public demo are not stored.`], { type: "text/plain" });
  }
  async dashboard(): Promise<Dashboard> {
    await pause();
    const { s, me } = this.staffOnly();
    const open = s.tickets.filter((t) => OPEN.includes(t.status));
    const now = Date.now(), today = new Date(); today.setHours(0, 0, 0, 0);
    const overdue = (t: DTicket) => new Date(due(t).resDue ?? 0).getTime() < now;
    const techs = s.users.filter((u) => u.active && u.role !== "Requester");
    const recent = s.tickets.flatMap((t) => t.activity.map((a) => ({ t, a }))).sort((x, y) => (x.a.at < y.a.at ? 1 : -1)).slice(0, 15);
    return {
      assignedToMe: open.filter((t) => t.assigneeId === me.id).length, unassigned: open.filter((t) => !t.assigneeId).length, allOpen: open.length,
      critical: open.filter((t) => t.priority === "P1Critical").length, waitingOnRequester: open.filter((t) => t.status === "WaitingOnRequester").length,
      overdue: open.filter(overdue).length, resolvedToday: s.tickets.filter((t) => t.resolvedAt && new Date(t.resolvedAt) >= today).length,
      recentlyUpdated: s.tickets.filter((t) => now - new Date(t.updatedAt).getTime() < DAY).length,
      criticalTickets: open.filter((t) => t.priority === "P1Critical").map((t) => this.summary(s, t)),
      workload: techs.map((u) => {
        const mine = open.filter((t) => t.assigneeId === u.id);
        return { technicianId: u.id, name: u.name, open: mine.length, critical: mine.filter((t) => t.priority === "P1Critical").length, overdue: mine.filter(overdue).length };
      }),
      recentActivity: recent.map(({ t, a }) => ({ id: a.id, ticketNumber: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, type: a.type, description: a.text,
        actor: this.person(s, a.actorId), isInternal: a.internal, createdAt: a.at })),
    };
  }

  async savedViews() { const { s, me } = this.staffOnly(); return s.views.filter((v) => v.ownerId === me.id).map(({ ownerId: _o, ...v }) => v); }
  async saveView(name: string, query: string) {
    const { s, me } = this.staffOnly();
    if (s.views.some((v) => v.ownerId === me.id && v.name.toLowerCase() === name.trim().toLowerCase())) fail(409, "You already have a view with that name.");
    const v = { id: ++s.seq, name: name.trim(), query, createdAt: new Date().toISOString(), ownerId: me.id };
    s.views.push(v); save(s);
    return { id: v.id, name: v.name, query: v.query, createdAt: v.createdAt };
  }
  async deleteView(id: number) { const { s, me } = this.staffOnly(); s.views = s.views.filter((v) => !(v.id === id && v.ownerId === me.id)); save(s); }

  private adminUser(s: State, u: DUser): AdminUser {
    return {
      id: u.id, email: u.email, displayName: u.name, role: u.role, roleLabel: ROLE_LABEL[u.role], isActive: u.active,
      departmentId: u.dept, department: s.departments.find((d) => d.id === u.dept)?.name ?? null, locationId: u.loc, location: s.locations.find((l) => l.id === u.loc)?.name ?? null,
      createdAt: u.createdAt, lastSignInAt: u.lastSignIn, linkedToEntra: false, directoryRole: null, effectiveRole: u.role, effectiveRoleLabel: ROLE_LABEL[u.role],
      phone: u.phone, jobTitle: u.jobTitle,
    };
  }
  async adminUsers(q: { q?: string; role?: Role | ""; active?: boolean; page?: number; pageSize?: number }) {
    await pause();
    const { s } = this.adminOnly();
    let list = s.users;
    if (q.q) list = list.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.q!.toLowerCase()));
    if (q.role) list = list.filter((u) => u.role === q.role);
    if (q.active !== undefined) list = list.filter((u) => u.active === q.active);
    const size = q.pageSize ?? 25, page = q.page ?? 1;
    return { items: list.slice((page - 1) * size, page * size).map((u) => this.adminUser(s, u)), page, pageSize: size, totalCount: list.length };
  }
  async adminCreateUser(n: { email: string; displayName: string; role: Role; departmentId?: number | null; locationId?: number | null }) {
    const { s, me } = this.adminOnly();
    if (s.users.some((u) => u.email.toLowerCase() === n.email.toLowerCase())) fail(409, "A user with that email already exists.");
    const u: DUser = { id: Math.max(...s.users.map((x) => x.id)) + 1, email: n.email, name: n.displayName, role: n.role, dept: n.departmentId ?? 7, loc: n.locationId ?? 1,
      active: true, jobTitle: "", phone: null, createdAt: new Date().toISOString(), lastSignIn: null };
    s.users.push(u); this.audit(s, me, "UserCreated", "User", String(u.id), { email: u.email, role: u.role }); save(s);
    return this.adminUser(s, u);
  }
  async adminUpdateUser(id: number, c: { role?: Role; isActive?: boolean; departmentId?: number; locationId?: number }) {
    const { s, me } = this.adminOnly();
    const u = s.users.find((x) => x.id === id) ?? fail(404, "User not found.");
    if (u.id === me.id && ((c.role && c.role !== "Administrator") || c.isActive === false)) fail(400, "You can't remove your own administrator access.");
    if (c.role && c.role !== u.role) {
      if (u.role === "Administrator" && s.users.filter((x) => x.active && x.role === "Administrator").length <= 1) fail(400, "There must always be at least one administrator.");
      this.audit(s, me, "RoleChanged", "User", String(u.id), { from: u.role, to: c.role }); u.role = c.role;
      if (c.role === "Requester") for (const t of s.tickets) if (t.assigneeId === u.id && OPEN.includes(t.status)) { t.assigneeId = null; this.act(t, "Unassigned", `Unassigned because ${u.name} is no longer IT staff`, me.id); }
    }
    if (c.isActive !== undefined && c.isActive !== u.active) { u.active = c.isActive; this.audit(s, me, c.isActive ? "UserReactivated" : "UserDeactivated", "User", String(u.id)); }
    if (c.departmentId) u.dept = c.departmentId;
    if (c.locationId) u.loc = c.locationId;
    save(s);
    return this.adminUser(s, u);
  }
  async adminRoles(): Promise<RoleInfo[]> {
    const { s } = this.adminOnly();
    const desc: Record<Role, string> = {
      Requester: "Submit tickets, view own tickets, upload screenshots, reply to IT.",
      ITStaff: "View and work all tickets, assign, internal notes, resolve, view assets.",
      Administrator: "All IT Staff permissions plus users, roles, reference data, SLA, audit and reports.",
    };
    const perms: Record<Role, string[]> = {
      Requester: ["Submit tickets", "View own tickets", "Reply and upload", "Reopen resolved tickets"],
      ITStaff: ["View all tickets", "Assign and reassign", "Change status and priority", "Internal notes", "Resolve", "View assets"],
      Administrator: ["Everything IT Staff can do", "Manage users and roles", "Manage reference data", "Manage SLA policies", "View audit log"],
    };
    return (["Requester", "ITStaff", "Administrator"] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r], description: desc[r], permissions: perms[r], activeUsers: s.users.filter((u) => u.active && u.role === r).length }));
  }
  async adminReference(kind: ReferenceKind) { const { s } = this.adminOnly(); return [...s[kind]].sort((a, b) => a.sortOrder - b.sortOrder); }
  async adminSaveReference(kind: ReferenceKind, id: number | null, item: ReferenceItemInput) {
    const { s, me } = this.adminOnly();
    let r: ReferenceItem;
    if (id === null) { r = { id: Math.max(0, ...s[kind].map((x) => x.id)) + 1, code: null, ...item }; s[kind].push(r); }
    else { r = s[kind].find((x) => x.id === id) ?? fail(404, "Not found."); Object.assign(r, item); }
    this.audit(s, me, id === null ? "Created" : "Modified", kind, String(r.id), item); save(s);
    return r;
  }
  async adminSla() { return this.adminOnly().s.sla; }
  async adminSaveSla(priority: TicketPriority, p: Omit<SlaPolicy, "priority" | "priorityLabel">) {
    const { s, me } = this.adminOnly();
    const x = s.sla.find((y) => y.priority === priority)!;
    Object.assign(x, p); this.audit(s, me, "Modified", "SlaPolicy", priority, p); save(s);
    return x;
  }
  async adminImpactRules() { return this.adminOnly().s.rules; }
  async adminSaveImpactRule(rule: ImpactRule) {
    const { s, me } = this.adminOnly();
    const x = s.rules.find((r) => r.impact === rule.impact)!;
    x.priority = rule.priority; x.priorityLabel = PRIORITY_LABEL[rule.priority]; this.audit(s, me, "Modified", "ImpactPriorityRule", rule.impact, { priority: rule.priority }); save(s);
    return x;
  }
  async adminAudit(q: { action?: string; entityType?: string; page?: number; pageSize?: number }) {
    const { s } = this.adminOnly();
    let list = s.audit;
    if (q.action) list = list.filter((a) => a.action.toLowerCase().includes(q.action!.toLowerCase()));
    if (q.entityType) list = list.filter((a) => a.entityType === q.entityType);
    const size = q.pageSize ?? 50, page = q.page ?? 1;
    return { items: list.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: list.length };
  }
  async adminSettings(): Promise<AdminSettings> {
    this.adminOnly();
    return { roleSource: "Combined", rolesEditableInApp: true, authMode: "Demo", reopenWindowDays: 14, timeZone: "Demo", maxAttachmentBytes: 10 * 1024 * 1024,
      maxFilesPerTicket: 20, attachmentScanning: "Not in the demo", notificationsEnabled: false, slaMonitorEnabled: false };
  }
}
