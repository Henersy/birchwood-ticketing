/**
 * PUBLIC DEMO ONLY (GitHub Pages). Fictional people, sites and tickets, kept in this browser tab's sessionStorage.
 * It never calls a server: this file is the whole "back end" of the demo build, and it is not included in the
 * production build (session.tsx imports it only when VITE_APP_MODE=demo). It imitates the real API's rules loosely
 * so the demo behaves sensibly; the real rules live in the ASP.NET Core server.
 */
import { ApiError, type HelpDeskApi } from "./api";
import type {
  AppSettingsV, AssignmentSuggestion, Availability, BulkUpdate, CatalogField, CatalogItem, CatalogRequest, DuplicateCandidate,
  DuplicateCheck, EscalationRule, EscalationRuleInput, IncidentDetail, IncidentInput, IncidentPatch, IncidentStatus, IncidentSummary,
  IncidentUpdate, InAppKind, MergeRequest, MyApproval, NotificationPage, OnBehalf, PersonSearch, RecentTicket, ReplyTemplate, ReplyTemplateInput,
  RequestTypeAdmin, RequestTypeInput, Schedule, ScheduleInput, SlaEvent, Technician, TicketExtras, TicketRef, TicketTemplate,
  TicketTemplateInput, ApproverKind, ApprovalDecision,
  Activity, ActivityType, AdminSettings, AdminUser, AttachmentInfo, AuditEntry, BusinessImpact, Comment, CreateTicket, Dashboard,
  DevAccount, ImpactRule, Lookups, Me, PagedResult, PersonRef, ReferenceItem, ReferenceItemInput, ReferenceKind, Role, RoleInfo,
  SavedView, SlaPolicy, TicketDetail, TicketPriority, TicketQuery, TicketStatus, TicketSummary, UpdateTicket,
} from "./types";

const DOMAIN = "birchwood-demo.test";
const STORE = "bw.demo.state.v4";
const ROLE_LABEL: Record<Role, string> = { Requester: "Requester", ITStaff: "IT Staff", Administrator: "Administrator" };
const STATUS_LABEL: Record<TicketStatus, string> = { Open: "Open", InProgress: "In Progress", WaitingOnRequester: "Waiting on Requester", Resolved: "Resolved", Closed: "Closed" };
const PRIORITY_LABEL: Record<TicketPriority, string> = { P1Critical: "P1 Critical", P2High: "P2 High", P3Medium: "P3 Medium", P4Low: "P4 Low" };
const OPEN: TicketStatus[] = ["Open", "InProgress", "WaitingOnRequester"];
const PRIORITY_RANK: Record<TicketPriority, number> = { P1Critical: 1, P2High: 2, P3Medium: 3, P4Low: 4 };

interface DUser { id: number; email: string; name: string; role: Role; dept: number; loc: number; active: boolean; jobTitle: string; phone: string | null; createdAt: string; lastSignIn: string | null; managerId?: number | null; availability?: Availability; skills?: number[] }
interface DTicket {
  number: number; subject: string; description: string; status: TicketStatus; priority: TicketPriority; impact: BusinessImpact;
  categoryId: number; locationId: number; departmentId: number | null; productionLine: string | null; asset: string | null; contact: string | null;
  requesterId: number; assigneeId: number | null; resolutionNotes: string | null; createdAt: string; updatedAt: string;
  firstResponseAt: string | null; resolvedAt: string | null; version: number;
  comments: { id: number; authorId: number; body: string; internal: boolean; at: string }[];
  activity: { id: number; type: ActivityType; text: string; actorId: number | null; internal: boolean; at: string }[];
  files: { id: string; name: string; type: string; size: number; byId: number; internal: boolean; at: string }[];
  publicAt?: string; tags?: string[]; watchers?: number[]; related?: number[]; parent?: number | null; mergedInto?: number | null;
  incident?: number | null; escalation?: number; createdById?: number | null; breached?: string[];
  request?: { typeId: number; answers: Record<string, string | null>; approvals: DApproval[] } | null;
}
interface DApproval { id: number; stage: number; name: string; approverId: number; decision: ApprovalDecision; comment: string | null; decidedAt: string | null; at: string }
interface DIncident {
  number: number; title: string; description: string; status: IncidentStatus; isMajor: boolean; priority: TicketPriority; ownerId: number | null;
  impact: string | null; locationIds: number[]; lines: string | null; startedAt: string; eta: string | null; resolvedAt: string | null;
  rootCause: string | null; resolution: string | null; review: string | null; reviewAt: string | null; version: number; updatedAt: string;
  categoryId: number | null; timeline: IncidentUpdate[];
}
interface DType { id: number; key: string; name: string; description: string; icon: string; categoryId: number; impact: BusinessImpact; fields: CatalogField[];
  stages: { name: string; kind: ApproverKind; userId?: number | null }[]; fulfilment: string; active: boolean }
interface P3 {
  incidents: DIncident[]; types: DType[]; notes: (NotificationPage["items"][number] & { userId: number })[]; ticketTemplates: TicketTemplate[];
  replyTemplates: (ReplyTemplate & { ownerId: number | null })[]; favorites: Record<number, number[]>; recent: Record<number, { n: number; at: string }[]>;
  schedules: Schedule[]; rules: EscalationRule[]; slaEvents: SlaEvent[]; autoAssign: boolean; locSchedule: Record<number, number | null>;
}
interface State {
  users: DUser[]; tickets: DTicket[]; locations: ReferenceItem[]; departments: ReferenceItem[]; categories: ReferenceItem[];
  sla: SlaPolicy[]; rules: ImpactRule[]; views: (SavedView & { ownerId: number })[]; audit: AuditEntry[]; seq: number; p3: P3;
}

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function ref(names: string[], production: string[] = [], code = false): ReferenceItem[] {
  return names.map((name, i) => ({ id: i + 1, name, code: code ? `L${i + 1}` : null, isActive: true, sortOrder: (i + 1) * 10, isProductionRelated: production.includes(name) }));
}

function seed(): State {
  const locations = ref(["Columbus", "Norcross", "Kenosha"], [], true);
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
    u(7, "morgan.blake", "Morgan Blake", "Requester", 1, 1, "Production Manager, Columbus", "Ext. 1400"),
    u(8, "riley.chen", "Riley Chen", "Requester", 4, 2, "Maintenance Planner"),
  ];
  // Fictional reporting lines used for approvals.
  const mgr: Record<number, number> = { 2: 1, 3: 1, 4: 7, 5: 8, 6: 7, 7: 1, 8: 1 };
  for (const x of users) x.managerId = mgr[x.id] ?? null;
  users[1]!.skills = [2, 3, 4, 7]; users[2]!.skills = [1, 5, 6, 9];
  users[0]!.availability = "Available"; users[1]!.availability = "Busy"; users[2]!.availability = "Available";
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
      impact: "ProductionOrShippingStopped", productionLine: "Line 2", asset: "BW-COL-LBL-02", status: "InProgress", assigneeId: 2,
      description: "The ZT411 on Line 2 started feeding blank labels about 20 minutes ago. Ribbon looks fine. We've stopped case packing until labels print. Restarting the printer didn't help." },
      35 * MIN, [[2, "On my way to Line 2 now. Please keep the printer powered on so I can pull its configuration.", false, 28 * MIN],
        [2, "Print head calibration lost after this morning's sanitation washdown. Bringing a spare ZT411 from IT stores in case recalibration fails.", true, 15 * MIN]]),
    T(1047, { subject: "Shipping dock handheld scanners can't connect to Wi-Fi", categoryId: 3, locationId: 3, requesterId: 5, priority: "P2High",
      impact: "MultipleEmployeesAffected", asset: "BW-KEN-HH-07", status: "Open",
      description: "Three of our Honeywell CT45 scanners at docks 4–6 show 'No network' since shift change. Other devices in the office are fine. We're scanning pallets by hand." }, 70 * MIN),
    T(1046, { subject: "Outlook keeps asking for my password", categoryId: 5, locationId: 1, requesterId: 7, status: "WaitingOnRequester", assigneeId: 3,
      description: "Since yesterday Outlook pops up a sign-in window every few minutes. Teams works fine." },
      26 * HOUR, [[3, "Can you tell me whether this happens on your desk PC, your laptop, or both? And did you change your password recently?", false, 20 * HOUR]]),
    T(1045, { subject: "QA lab PC very slow when opening batch records", categoryId: 1, locationId: 2, requesterId: 6, asset: "BW-NOR-WS-031", status: "Open",
      description: "Opening a batch record in the quality system takes 2–3 minutes. It used to take a few seconds. The PC is BW-NOR-WS-031 in the QA lab." }, 5 * HOUR),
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
  for (const p of sla) { p.calendarMode = p.priority === "P1Critical" || p.priority === "P2High" ? "Continuous" : "BusinessHours"; p.pauseWhileWaitingOnRequester = false; p.pauseWhilePendingApproval = true; }
  const state: State = { users, tickets, locations, departments, categories, sla, rules, views: [], audit: [], seq: 2000, p3: seedP3(tickets) };
  for (const t of tickets) applySla(state, t, new Date(t.createdAt).getTime());
  return state;
}

const F = (key: string, label: string, type: CatalogField["type"], required = false, options: string[] | null = null, help: string | null = null): CatalogField =>
  ({ key, label, type, required, options, help });
const MANUAL = "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.";
const MGR = { name: "Manager approval", kind: "Manager" as ApproverKind };

/** Demonstration defaults for the service catalog (mirrors the server's ServiceCatalogDefaults). Not Birchwood policy. */
function catalogTypes(): DType[] {
  const t = (id: number, key: string, name: string, description: string, icon: string, categoryId: number, impact: BusinessImpact, fields: CatalogField[],
    stages: DType["stages"], fulfilment = MANUAL): DType => ({ id, key, name, description, icon, categoryId, impact, fields, stages, fulfilment, active: true });
  return [
    t(13, "it-change-form", "IT Personnel Change Form", "New hire, position change, location change or termination. Fill in the form, or attach a scan or photo of the signed paper form.",
      "clipboard-list", 6, "GeneralRequest",
      [F("changeType", "Type of change", "select", true, ["New hire", "Position change", "Location change", "Termination"]), F("effectiveDate", "Effective date of change", "date", true),
        F("employeeName", "Employee name", "text", true), F("department", "Department / position", "text"), F("division", "Division / location", "select", false, ["Columbus", "Norcross", "Kenosha"]),
        F("terminationDate", "Termination: access ends on", "date", false, null, "Terminations only."),
        F("copyFrom", "Existing or past employee to duplicate", "text", false, null, "New hire or position change only. Name, and their department and location if different."),
        F("computer", "Computer needs", "select", false, ["Existing computer", "New desktop", "New laptop", "No computer needed"]), F("existingComputer", "Existing computer (shared or previous user)", "text"),
        F("phone", "Telephone needs", "select", false, ["None", "Existing phone", "New desk phone", "New PTT / cell / smartphone", "Existing radio or cell phone", "Voice mail only"], "New devices can take up to 20 days."),
        F("extension", "Phone extension or radio / cell number", "text"),
        F("software", "Software needed", "multi", false, ["Microsoft Office", "VPN", "ERP", "Timekeeping", "Quality system", "Maintenance system (EAM)", "Other (list below)"], "Check all that apply."),
        F("softwareOther", "Other software, or EAM license type", "text"), F("hrManager", "Human resources manager", "text"), F("supervisor", "Supervisor", "text")],
      [], "Account creation and changes take 5 to 10 days to complete; new phones up to 20 days. Attach the signed form if you have it. IT checks it and makes every change by hand. The help desk never changes accounts or devices on its own."),
    t(1, "password-reset", "Password reset help", "Locked out or forgot your password. IT will verify who you are before resetting it.", "key-round", 6, "SingleEmployeeAffected",
      [F("account", "Which account?", "select", true, ["Windows / computer sign-in", "Microsoft 365 email", "ERP", "Other"]),
        F("callback", "Phone number IT can call you back on", "text", true, null, "IT confirms your identity by phone. Never put a password in a ticket.")],
      [], "IT verifies your identity by phone before helping. Never send a password in a ticket."),
    t(2, "new-employee", "New employee setup", "Accounts, computer and access for someone starting at Birchwood.", "user-plus", 6, "GeneralRequest",
      [F("employeeName", "New employee's full name", "text", true), F("startDate", "Start date", "date", true), F("jobTitle", "Job title", "text", true),
        F("needsComputer", "Needs a computer", "checkbox"), F("needsEmail", "Needs a Microsoft 365 mailbox", "checkbox"), F("systems", "Systems and shared folders they need", "textarea")],
      [MGR, { name: "IT approval", kind: "AnyAdministrator" }]),
    t(3, "offboarding", "Employee offboarding", "Someone is leaving: plan account removal and equipment return.", "user-minus", 6, "GeneralRequest",
      [F("employeeName", "Employee's full name", "text", true), F("lastDay", "Last working day", "date", true),
        F("mailbox", "What should happen to their email?", "select", true, ["Forward to their manager", "Keep for 30 days, then remove", "Ask HR"]), F("equipment", "Equipment to collect", "textarea")],
      [MGR, { name: "IT approval", kind: "AnyAdministrator" }], "IT disables accounts and collects equipment by hand on the agreed date. Nothing is changed automatically."),
    t(4, "computer-replacement", "Computer replacement", "Your computer is old, broken or too slow for your work.", "monitor", 1, "SingleEmployeeAffected",
      [F("assetTag", "Current computer name or asset tag", "text", true), F("reason", "Why does it need replacing?", "textarea", true)], [MGR]),
    t(5, "software-install", "Software installation", "Install an approved program on your computer.", "package", 12, "GeneralRequest",
      [F("software", "Software name and version", "text", true), F("computer", "Computer name or asset tag", "text", true), F("reason", "What do you need it for?", "textarea", true)], [MGR]),
    t(6, "hardware-request", "Hardware request", "Monitor, keyboard, headset, label printer or other equipment.", "hard-drive", 11, "GeneralRequest",
      [F("item", "What do you need?", "text", true), F("quantity", "How many?", "text"), F("reason", "Why?", "textarea", true)], [MGR]),
    t(7, "printer-setup", "Printer setup", "Connect your computer to an office or label printer.", "printer", 2, "SingleEmployeeAffected",
      [F("printer", "Printer name or location", "text", true), F("computer", "Your computer name or asset tag", "text")], []),
    t(8, "shared-folder", "Shared folder access", "Get access to a department's shared folder.", "folder-lock", 6, "GeneralRequest",
      [F("folder", "Folder path or name", "text", true), F("access", "Access needed", "select", true, ["Read only", "Read and change"]), F("reason", "Why do you need it?", "textarea", true)],
      [MGR, { name: "Data owner / IT approval", kind: "AnyAdministrator" }]),
    t(9, "m365-access", "Microsoft 365 access", "Teams, SharePoint, a shared mailbox or another Microsoft 365 app.", "mail", 5, "GeneralRequest",
      [F("service", "What do you need access to?", "text", true), F("reason", "Why?", "textarea", true)], [MGR]),
    t(10, "distribution-group", "Distribution list membership", "Join or leave an email distribution list.", "users", 5, "GeneralRequest",
      [F("group", "Distribution list name", "text", true), F("action", "Join or leave?", "select", true, ["Join", "Leave"])], [MGR]),
    t(11, "network-access", "Network access", "Wi-Fi, VPN or a network port for a device.", "wifi", 7, "GeneralRequest",
      [F("accessType", "Type of access", "select", true, ["Wi-Fi", "VPN (remote access)", "Network port for a device"]), F("device", "Device name or asset tag", "text"),
        F("reason", "Why do you need it?", "textarea", true)], [MGR, { name: "IT security approval", kind: "AnyAdministrator" }]),
    t(12, "mobile-device", "Mobile device setup", "Set up a company phone, tablet or handheld scanner.", "smartphone", 10, "GeneralRequest",
      [F("device", "Device type", "select", true, ["Company phone", "Tablet", "Handheld scanner"]), F("apps", "Apps or email needed", "textarea")], [MGR]),
  ];
}

function seedP3(tickets: DTicket[]): P3 {
  const by = (n: number) => tickets.find((t) => t.number === n)!;
  by(1048).tags = ["zebra", "line-2", "after-sanitation"];
  by(1047).tags = ["wifi", "dc-docks"]; by(1047).incident = 1002; by(1047).watchers = [1];
  by(1045).tags = ["slow-pc"]; by(1044).tags = ["hmi", "recipe-server"]; by(1044).related = [1048]; by(1048).related = [1044];
  by(1046).tags = ["m365"]; by(1042).tags = ["cameras"];
  // Two service requests waiting on approvals (fictional managers).
  const now = Date.now();
  const req = (n: number, requesterId: number, typeId: number, subject: string, answers: Record<string, string | null>, approvals: DApproval[], age: number, categoryId: number): DTicket => ({
    number: n, subject, description: Object.entries(answers).map(([k, v]) => `${k}: ${v}`).join("\n"), status: "Open", priority: "P4Low", impact: "GeneralRequest",
    categoryId, locationId: requesterId === 5 ? 3 : 1, departmentId: requesterId === 5 ? 2 : 1, productionLine: null, asset: null, contact: null, requesterId, assigneeId: null,
    resolutionNotes: null, createdAt: iso(age), updatedAt: iso(age), firstResponseAt: null, resolvedAt: null, version: 1, comments: [], files: [],
    activity: [{ id: n * 10, type: "Created", text: "Service request submitted", actorId: requesterId, internal: false, at: iso(age) }],
    request: { typeId, answers, approvals },
  });
  tickets.push(
    req(1049, 4, 5, "Software installation: Minitab 22 for Line 2 SPC charts", { software: "Minitab 22", computer: "BW-COL-WS-014", reason: "Statistical process control charts for Line 2 fill weights." },
      [{ id: 1, stage: 1, name: "Manager approval", approverId: 7, decision: "Pending", comment: null, decidedAt: null, at: iso(3 * HOUR) }], 3 * HOUR, 12),
    req(1050, 5, 2, "New employee setup: Jamie Ortiz, shipping clerk", { employeeName: "Jamie Ortiz", startDate: new Date(now + 5 * DAY).toISOString().slice(0, 10), jobTitle: "Shipping Clerk",
      needsComputer: "true", needsEmail: "true", systems: "ERP order entry, dock label printer" },
      [{ id: 2, stage: 1, name: "Manager approval", approverId: 8, decision: "Approved", comment: "Approved, starts next week.", decidedAt: iso(20 * HOUR), at: iso(26 * HOUR) },
        { id: 3, stage: 2, name: "IT approval", approverId: 1, decision: "Pending", comment: null, decidedAt: null, at: iso(20 * HOUR) }], 26 * HOUR, 6),
  );
  const upd = (id: number, kind: IncidentUpdate["kind"], body: string, isPublic: boolean, author: number | null, ago: number): IncidentUpdate =>
    ({ id, kind, body, isPublic, author: author ? { id: author, name: ["", "Alex Morgan", "Jordan Lee", "Sam Patel"][author] ?? "" } : null, createdAt: iso(ago) });
  const incidents: DIncident[] = [
    { number: 1002, title: "Kenosha: handheld scanners losing Wi-Fi at docks 4–6", status: "Identified", isMajor: true, priority: "P2High", ownerId: 3,
      description: "Several CT45 handhelds at docks 4–6 drop off the warehouse Wi-Fi. Pallet scanning is being done by hand.", impact: "Outbound shipping slowed; scanning by hand at three docks.",
      locationIds: [3], lines: "Docks 4–6", startedAt: iso(75 * MIN), eta: new Date(now + 90 * MIN).toISOString(), resolvedAt: null, rootCause: null, resolution: null, review: null, reviewAt: null,
      version: 3, updatedAt: iso(20 * MIN), categoryId: 7,
      timeline: [upd(1, "StatusChanged", "Incident opened (Investigating)", false, 3, 75 * MIN), upd(2, "TicketLinked", "BW-1047 linked", false, 3, 70 * MIN),
        upd(3, "Update", "One wireless access point near dock 5 is offline. A replacement is on its way from IT stores.", true, 3, 40 * MIN),
        upd(4, "Update", "AP-KEN-05 shows PoE fault on switch port 14. Swapping the AP first; will not touch the switch config.", false, 3, 35 * MIN),
        upd(5, "StatusChanged", "Status changed to Identified", false, 3, 20 * MIN)] },
    { number: 1001, title: "ERP order entry unavailable for all sites", status: "Closed", isMajor: true, priority: "P1Critical", ownerId: 1,
      description: "Order entry screens timed out at all three sites.", impact: "No new orders entered for 50 minutes; shipping used the paper fallback.",
      locationIds: [1, 2, 3], lines: null, startedAt: iso(9 * DAY), eta: null, resolvedAt: iso(9 * DAY - 50 * MIN), rootCause: "Database log volume full on the ERP server after a failed backup job.",
      resolution: "Freed log space and re-ran the backup. Order entry restored.", review: "Add disk-space alerting for the ERP log volume. Confirm backup job failure alerts reach IT.",
      reviewAt: iso(7 * DAY), version: 6, updatedAt: iso(7 * DAY), categoryId: 9,
      timeline: [upd(10, "StatusChanged", "Incident opened (Investigating)", false, 1, 9 * DAY), upd(11, "Update", "Order entry is down at all sites. Please use the paper order form.", true, 1, 9 * DAY - 5 * MIN),
        upd(12, "StatusChanged", "Status changed to Resolved", false, 1, 9 * DAY - 50 * MIN), upd(13, "Update", "Order entry is working again.", true, 1, 9 * DAY - 50 * MIN),
        upd(14, "StatusChanged", "Status changed to Closed", false, 1, 7 * DAY)] },
  ];
  const tt = (id: number, name: string, subject: string, description: string, categoryId: number, impact: BusinessImpact, priority: TicketPriority | null, tags: string): TicketTemplate =>
    ({ id, name, subject, description, categoryId, category: null, businessImpact: impact, priority, tags, isActive: true });
  return {
    incidents, types: catalogTypes(), notes: [],
    ticketTemplates: [
      tt(1, "Zebra printer not printing", "Zebra label printer not printing", "Printer: \nLine / area: \nWhat it does (blank labels, error light, not feeding): \nTried power-cycling: yes / no", 2, "MultipleEmployeesAffected", null, "zebra"),
      tt(2, "Handheld scanner problem", "Handheld scanner problem", "Scanner asset tag: \nWhat happens: \nWi-Fi icon showing: yes / no", 3, "SingleEmployeeAffected", null, "scanner"),
      tt(3, "Password / account locked (phone call)", "Account locked out", "Caller verified by: \nAccount: ", 6, "SingleEmployeeAffected", "P3Medium", "account"),
    ],
    replyTemplates: [
      { id: 1, name: "On my way", body: "I'm on my way to you now. Please leave the device powered on.", isInternal: false, isShared: true, isMine: false, useCount: 14, ownerId: null },
      { id: 2, name: "Please restart", body: "Could you restart the computer (Start > Power > Restart) and let me know if the problem is still there?", isInternal: false, isShared: true, isMine: false, useCount: 22, ownerId: null },
      { id: 3, name: "Need asset tag", body: "Could you send me the asset tag from the sticker on the device? It starts with BW-.", isInternal: false, isShared: true, isMine: false, useCount: 9, ownerId: null },
      { id: 4, name: "Vendor case opened", body: "Vendor case opened. Case number: \nExpected response: ", isInternal: true, isShared: true, isMine: false, useCount: 3, ownerId: null },
    ],
    favorites: { 2: [1048] }, recent: {},
    schedules: [{ id: 1, name: "Standard office hours (demonstration default)", timeZone: "America/Chicago", isDefault: true,
      days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => ({ dayOfWeek: d, startMinute: 7 * 60, endMinute: 17 * 60 })),
      holidays: [{ id: 1, date: "2026-12-25", name: "Christmas Day (example)" }, { id: 2, date: "2027-01-01", name: "New Year's Day (example)" }], locations: [] }],
    rules: [{ id: 1, name: "Demo default: P1 still unassigned after 10 minutes", priority: "P1Critical", trigger: "UnassignedMinutes", threshold: 10, notifyContact: "IT Manager", notifyAssignee: false, isActive: true }],
    slaEvents: [{ id: 1, ticketNumber: 1046, displayNumber: "BW-1046", kind: "Paused", target: null, detail: "Waiting on requester", occurredAt: iso(20 * HOUR) }],
    autoAssign: false, locSchedule: {},
  };
}

function applySla(s: State, t: DTicket, from = Date.now()) {
  const p = s.sla.find((x) => x.priority === t.priority)!;
  (t as DTicket & { frDue?: string; resDue?: string }).frDue = new Date(from + p.firstResponseMinutes * MIN).toISOString();
  (t as DTicket & { frDue?: string; resDue?: string }).resDue = new Date(from + p.resolutionMinutes * MIN).toISOString();
}
const due = (t: DTicket) => t as DTicket & { frDue?: string; resDue?: string };
function approvalState(t: DTicket): "None" | "Pending" | "Approved" | "Rejected" {
  const a = t.request?.approvals ?? [];
  if (a.length === 0) return "None";
  if (a.some((x) => x.decision === "Rejected")) return "Rejected";
  return a.every((x) => x.decision === "Approved") ? "Approved" : "Pending";
}
function csvCell(v: unknown): string {
  let x = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r\n|%]/.test(x)) x = "'" + x;   // spreadsheet formula injection
  return `"${x.replace(/"/g, '""')}"`;
}

export function demoAccounts(): DevAccount[] {
  const s = load();
  return s.users.filter((u) => u.active && [1, 2, 4, 5, 7].includes(u.id)).map((u) => ({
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
    const at = new Date().toISOString();
    t.activity.push({ id: Date.now() + Math.random(), type, text, actorId, internal, at });
    t.updatedAt = at; if (!internal) t.publicAt = at; t.version++;
  }
  private notify(s: State, userId: number | null | undefined, kind: InAppKind, title: string, body: string | null, link: string | null, exceptId?: number) {
    if (!userId || userId === exceptId) return;
    s.p3.notes.unshift({ id: ++s.seq, userId, kind, title, body, link, createdAt: new Date().toISOString(), isRead: false });
  }
  private find(s: State, n: number, me: DUser, staff: boolean) {
    const t = s.tickets.find((x) => x.number === n);
    if (!t || (!staff && t.requesterId !== me.id)) fail(404, "Ticket not found.");
    return t!;
  }

  private paused(s: State, t: DTicket) {
    const p = s.sla.find((x) => x.priority === t.priority)!;
    return OPEN.includes(t.status) && ((t.status === "WaitingOnRequester" && !!p.pauseWhileWaitingOnRequester)
      || (approvalState(t) === "Pending" && p.pauseWhilePendingApproval !== false));
  }
  private summary(s: State, t: DTicket, staff = true): TicketSummary {
    const cat = s.categories.find((c) => c.id === t.categoryId)!;
    const paused = this.paused(s, t);
    return {
      isPaused: paused, approvalState: approvalState(t), incidentNumber: staff ? t.incident ?? null : null, escalationLevel: staff ? t.escalation ?? 0 : 0,
      tags: staff ? t.tags ?? [] : null, isMerged: !!t.mergedInto,
      number: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, status: t.status, statusLabel: STATUS_LABEL[t.status],
      priority: t.priority, priorityLabel: PRIORITY_LABEL[t.priority], category: cat.name, isProductionRelated: cat.isProductionRelated,
      location: s.locations.find((l) => l.id === t.locationId)!.name, department: s.departments.find((d) => d.id === t.departmentId)?.name ?? null,
      requester: this.person(s, t.requesterId)!, assignee: this.person(s, t.assigneeId), createdAt: t.createdAt,
      updatedAt: staff ? t.updatedAt : t.publicAt ?? t.createdAt,
      resolutionDueAt: due(t).resDue ?? null, isOverdue: !paused && OPEN.includes(t.status) && !!due(t).resDue && new Date(due(t).resDue!).getTime() < Date.now(),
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
      ...this.summary(s, t, staff), description: t.description, businessImpact: t.impact, categoryId: t.categoryId, locationId: t.locationId, departmentId: t.departmentId,
      productionLine: t.productionLine, computerNameOrAssetTag: t.asset, contactInfo: t.contact, requesterEmail: r.email, requesterPhone: r.phone,
      requesterJobTitle: r.jobTitle, resolutionNotes: t.resolutionNotes, firstResponseAt: t.firstResponseAt, resolvedAt: t.resolvedAt,
      firstResponseDueAt: due(t).frDue ?? null, canReopen: !staff && t.status === "Resolved" && !!t.resolvedAt && Date.now() - new Date(t.resolvedAt).getTime() < 14 * DAY,
      rowVersion: String(t.version), asset: null, comments, activity, attachments, extras: this.extras(s, t, staff),
    };
  }
  private ref(s: State, n: number): TicketRef | null {
    const t = s.tickets.find((x) => x.number === n);
    return t ? { number: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, status: t.status, statusLabel: STATUS_LABEL[t.status] } : null;
  }
  private extras(s: State, t: DTicket, staff: boolean): TicketExtras {
    const meId = s.users.find((u) => u.email === this.currentEmail())?.id ?? 0;
    const refs = (ns: number[]) => ns.map((n) => this.ref(s, n)).filter((x): x is TicketRef => !!x);
    const inc = t.incident ? s.p3.incidents.find((i) => i.number === t.incident) : undefined;
    const type = t.request ? s.p3.types.find((x) => x.id === t.request!.typeId) : undefined;
    const p = s.sla.find((x) => x.priority === t.priority)!;
    return {
      createdBy: this.person(s, t.createdById ?? t.requesterId), tags: staff ? t.tags ?? [] : [],
      isWatching: staff && (t.watchers ?? []).includes(meId), isFavorite: staff && (s.p3.favorites[meId] ?? []).includes(t.number),
      watchers: staff ? (t.watchers ?? []).map((id) => this.person(s, id)!).filter(Boolean) : [],
      related: staff ? refs(t.related ?? []) : [], parent: staff && t.parent ? this.ref(s, t.parent) : null,
      children: staff ? refs(s.tickets.filter((x) => x.parent === t.number).map((x) => x.number)) : [],
      isMerged: !!t.mergedInto, mergedInto: staff && t.mergedInto ? this.ref(s, t.mergedInto) : null,
      mergedFrom: staff ? refs(s.tickets.filter((x) => x.mergedInto === t.number).map((x) => x.number)) : [],
      incident: inc ? {
        number: inc.number, displayNumber: `INC-${inc.number}`, title: inc.title, status: inc.status, statusLabel: inc.status, isMajor: inc.isMajor,
        startedAt: inc.startedAt, estimatedRestorationAt: inc.eta,
        publicUpdates: inc.timeline.filter((u) => u.isPublic && u.kind === "Update").map((u) => ({ body: u.body, createdAt: u.createdAt })).reverse(),
      } : null,
      request: t.request && type ? {
        typeId: type.id, typeName: type.name, fulfilmentNote: type.fulfilment,
        answers: type.fields.map((f) => ({ key: f.key, label: f.label, value: t.request!.answers[f.key] ?? null })),
        approvalState: approvalState(t),
        approvals: t.request.approvals.map((a) => ({ id: a.id, stageOrder: a.stage, stageName: a.name, approver: this.person(s, a.approverId)!, decision: a.decision,
          comment: a.comment, decidedAt: a.decidedAt, canDecide: a.decision === "Pending" && a.approverId === meId })),
      } : null,
      sla: {
        calendarMode: p.calendarMode ?? "Continuous", isPaused: this.paused(s, t), pausedAt: this.paused(s, t) ? t.updatedAt : null, escalationLevel: staff ? t.escalation ?? 0 : 0,
        firstResponseBreached: !t.firstResponseAt && !!due(t).frDue && new Date(due(t).frDue!).getTime() < Date.now(),
        resolutionBreached: !t.resolvedAt && !!due(t).resDue && new Date(due(t).resDue!).getTime() < Date.now(),
        events: staff ? s.p3.slaEvents.filter((e) => e.ticketNumber === t.number) : [],
      },
      assignmentHistory: staff ? t.activity.filter((a) => a.type === "Assigned" || a.type === "Unassigned").map((a) => ({
        at: a.at, from: null, to: a.type === "Assigned" ? a.text.replace(/^Assigned to /, "").replace(/ by .*/, "") : null, by: this.person(s, a.actorId),
      })) : [],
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
      locationId: me.loc, location: loc?.name ?? null, jobTitle: me.jobTitle, phone: me.phone, authMode: "Demo", permissions: perms[me.role],
      availability: me.availability ?? "Available", hasApprovals: s.tickets.some((t) => t.request?.approvals.some((a) => a.approverId === me.id)) };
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
    const staffOnly = [q.tag, q.incident, q.requesterId, q.watching, q.favorites, q.sla, q.parent].some((x) => x !== undefined && x !== "");
    if (!staff && staffOnly) fail(400, "That filter is only available to IT.");
    if (q.tag) list = list.filter((t) => (t.tags ?? []).includes(q.tag!.toLowerCase()));
    if (q.incident) list = list.filter((t) => t.incident === Number(String(q.incident).replace(/^inc-/i, "")));
    if (q.requesterId) list = list.filter((t) => t.requesterId === Number(q.requesterId));
    if (q.watching) list = list.filter((t) => (t.watchers ?? []).includes(me.id));
    if (q.favorites) list = list.filter((t) => (s.p3.favorites[me.id] ?? []).includes(t.number));
    if (q.approval) list = list.filter((t) => approvalState(t).toLowerCase() === q.approval!.toLowerCase());
    if (q.sla === "paused") list = list.filter((t) => this.paused(s, t));
    if (q.sla === "breached") list = list.filter((t) => OPEN.includes(t.status) && new Date(due(t).resDue ?? 0).getTime() < now);
    if (q.sla === "escalated") list = list.filter((t) => (t.escalation ?? 0) > 0);
    if (q.parent) list = list.filter((t) => t.parent === Number(q.parent));
    if (q.productionLine) list = list.filter((t) => (t.productionLine ?? "").toLowerCase().includes(q.productionLine!.toLowerCase()));
    if (q.updatedFrom) list = list.filter((t) => t.updatedAt >= q.updatedFrom!);
    if (q.updatedTo) list = list.filter((t) => t.updatedAt <= q.updatedTo!);
    if (q.createdFrom) list = list.filter((t) => t.createdAt >= q.createdFrom!);
    if (q.createdTo) list = list.filter((t) => t.createdAt.slice(0, 10) <= q.createdTo!);
    const search = q.q?.trim().toLowerCase();
    if (search) {
      const n = Number(search.replace(/^bw-/, ""));
      list = list.filter((t) => t.number === n || [t.subject, t.description, s.users.find((u) => u.id === t.requesterId)!.name, t.asset ?? ""].some((x) => x.toLowerCase().includes(search)));
    }
    const sums = list.map((t) => this.summary(s, t, staff));
    const key = q.sort ?? "updated";
    const asc = q.dir ? q.dir === "asc" : ["subject", "requester", "location", "assignee", "due", "priority"].includes(key);
    const val = (t: TicketSummary): string | number => ({
      updated: t.updatedAt, created: t.createdAt, number: t.number, priority: PRIORITY_RANK[t.priority], status: t.status, subject: t.subject.toLowerCase(),
      requester: t.requester.name, location: t.location, assignee: t.assignee?.name ?? "", due: t.resolutionDueAt ?? "9999", updatedPublic: t.updatedAt,
    } as Record<string, string | number>)[key] ?? t.updatedAt;
    sums.sort((a, b) => { const x = val(a), y = val(b); const c = x < y ? -1 : x > y ? 1 : b.number - a.number; return x === y ? b.number - a.number : asc ? c : -c; });
    const size = Math.min(Math.max(q.pageSize ?? 25, 1), 100), page = Math.max(q.page ?? 1, 1);
    return { items: sums.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: sums.length };
  }
  async createTicket(c: CreateTicket) {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = await this.createTicketFor(s, me, c);
    save(s);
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
    if (t.mergedInto) fail(400, "This ticket was merged into another one.");
    if (t.assigneeId !== assigneeId) {
      t.assigneeId = assigneeId;
      this.act(t, assigneeId ? "Assigned" : "Unassigned", assigneeId ? `Assigned to ${s.users.find((x) => x.id === assigneeId)!.name} by ${me.name}` : `Unassigned by ${me.name}`, me.id);
      if (assigneeId && t.status === "Open") t.status = "InProgress";
      this.notify(s, assigneeId, "TicketAssigned", `BW-${t.number} assigned to you`, t.subject, `/desk/tickets/${t.number}`, me.id);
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
    if (staff && !isInternal) this.notify(s, t.requesterId, "TicketReply", `IT replied on BW-${t.number}`, t.subject, `/tickets/${t.number}`, me.id);
    if (!staff) this.notify(s, t.assigneeId, "TicketReply", `${me.name} replied on BW-${t.number}`, t.subject, `/desk/tickets/${t.number}`, me.id);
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
  async closeTicket(n: number, reason?: string) {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = this.find(s, n, me, staff);
    if (t.requesterId !== me.id) fail(403, "Only the person who submitted the ticket can close it here. IT can change the status instead.");
    if (t.status === "Closed") fail(400, `BW-${n} is already closed.`);
    t.status = "Closed";
    const why = reason?.trim();
    t.comments.push({ id: Date.now(), authorId: me.id, body: why ? `Closed by the requester: ${why}` : "Closed by the requester.", internal: false, at: new Date().toISOString() });
    this.act(t, "StatusChanged", `Closed by ${me.name}`, me.id);
    this.notify(s, t.assigneeId, "StatusChanged", `${me.name} closed BW-${t.number}`, t.subject, `/desk/tickets/${t.number}`, me.id);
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
    const isOverdue = (t: DTicket) => !this.paused(s, t) && overdue(t);
    return {
      assignedToMe: open.filter((t) => t.assigneeId === me.id).length, unassigned: open.filter((t) => !t.assigneeId).length, allOpen: open.length,
      critical: open.filter((t) => t.priority === "P1Critical").length, waitingOnRequester: open.filter((t) => t.status === "WaitingOnRequester").length,
      overdue: open.filter((t) => isOverdue(t)).length, resolvedToday: s.tickets.filter((t) => t.resolvedAt && new Date(t.resolvedAt) >= today).length,
      recentlyUpdated: s.tickets.filter((t) => now - new Date(t.updatedAt).getTime() < DAY).length,
      criticalTickets: open.filter((t) => t.priority === "P1Critical").map((t) => this.summary(s, t)),
      workload: techs.map((u) => {
        const mine = open.filter((t) => t.assigneeId === u.id);
        return { technicianId: u.id, name: u.name, open: mine.length, critical: mine.filter((t) => t.priority === "P1Critical").length, overdue: mine.filter((t) => isOverdue(t)).length, availability: u.availability ?? "Available" };
      }),
      recentActivity: recent.map(({ t, a }) => ({ id: a.id, ticketNumber: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, type: a.type, description: a.text,
        actor: this.person(s, a.actorId), isInternal: a.internal, createdAt: a.at })),
    };
  }

  async savedViews() {
    const { s, me } = this.staffOnly();
    return s.views.filter((v) => v.ownerId === me.id || v.isShared).map(({ ownerId, ...v }) => ({ ...v, isMine: ownerId === me.id, owner: this.person(s, ownerId)?.name ?? "" }));
  }
  async saveView(name: string, query: string, isShared = false) {
    const { s, me } = this.staffOnly();
    if (s.views.some((v) => v.ownerId === me.id && v.name.toLowerCase() === name.trim().toLowerCase())) fail(409, "You already have a view with that name.");
    const v = { id: ++s.seq, name: name.trim(), query, createdAt: new Date().toISOString(), ownerId: me.id, isShared };
    s.views.push(v); save(s);
    return { id: v.id, name: v.name, query: v.query, createdAt: v.createdAt, isShared, isMine: true, owner: me.name };
  }
  async deleteView(id: number) {
    const { s, me, admin } = this.staffOnly();
    s.views = s.views.filter((v) => !(v.id === id && (v.ownerId === me.id || (admin && v.isShared)))); save(s);
  }

  private adminUser(s: State, u: DUser): AdminUser {
    return {
      id: u.id, email: u.email, displayName: u.name, role: u.role, roleLabel: ROLE_LABEL[u.role], isActive: u.active,
      departmentId: u.dept, department: s.departments.find((d) => d.id === u.dept)?.name ?? null, locationId: u.loc, location: s.locations.find((l) => l.id === u.loc)?.name ?? null,
      createdAt: u.createdAt, lastSignInAt: u.lastSignIn, linkedToEntra: false, directoryRole: null, effectiveRole: u.role, effectiveRoleLabel: ROLE_LABEL[u.role],
      phone: u.phone, jobTitle: u.jobTitle, manager: this.person(s, u.managerId ?? null), availability: u.availability ?? "Available", maxLocalRole: "Administrator",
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

  // ======================= Phase 3 =======================
  async hubToken() { return null; }   // the demo has no server, so no real-time connection
  async team(): Promise<Technician[]> {
    const { s } = this.staffOnly();
    const open = s.tickets.filter((t) => OPEN.includes(t.status));
    return s.users.filter((u) => u.active && u.role !== "Requester").map((u) => {
      const mine = open.filter((t) => t.assigneeId === u.id);
      return { id: u.id, name: u.name, availability: u.availability ?? "Available", locationId: u.loc, location: s.locations.find((l) => l.id === u.loc)?.name ?? null,
        skillCategoryIds: u.skills ?? [], openTickets: mine.length, criticalTickets: mine.filter((t) => t.priority === "P1Critical").length,
        overdueTickets: mine.filter((t) => this.summary(s, t).isOverdue).length };
    });
  }
  async people(q: string): Promise<PersonSearch[]> {
    const { s } = this.staffOnly();
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return s.users.filter((u) => u.active && `${u.name} ${u.email}`.toLowerCase().includes(t)).slice(0, 20).map((u) => ({
      id: u.id, name: u.name, email: u.email, department: s.departments.find((d) => d.id === u.dept)?.name ?? null,
      location: s.locations.find((l) => l.id === u.loc)?.name ?? null, locationId: u.loc, departmentId: u.dept }));
  }
  async setAvailability(a: Availability) { const { s, me } = this.staffOnly(); s.users.find((u) => u.id === me.id)!.availability = a; save(s); }
  async recent(): Promise<RecentTicket[]> {
    const { s, me } = this.staffOnly();
    return (s.p3.recent[me.id] ?? []).map((r) => ({ r, t: s.tickets.find((x) => x.number === r.n) })).filter((x) => x.t)
      .map(({ r, t }) => ({ ticket: this.summary(s, t!), viewedAt: r.at }));
  }
  async getTicket(n: number) {
    await pause();
    const { s, me, staff } = this.ctx();
    const t = this.find(s, n, me, staff);
    if (staff) {
      const list = (s.p3.recent[me.id] ?? []).filter((r) => r.n !== n);
      s.p3.recent[me.id] = [{ n, at: new Date().toISOString() }, ...list].slice(0, 10); save(s);
    }
    return this.detail(s, t, staff);
  }
  async notifications(): Promise<NotificationPage> {
    const { s, me } = this.ctx();
    const mine = s.p3.notes.filter((x) => x.userId === me.id);
    return { items: mine.slice(0, 50).map(({ userId: _u, ...x }) => x), unread: mine.filter((x) => !x.isRead).length };
  }
  async markNotificationRead(id: number) { const { s, me } = this.ctx(); const n = s.p3.notes.find((x) => x.id === id && x.userId === me.id); if (!n) fail(404, "Not found."); n!.isRead = true; save(s); }
  async markAllNotificationsRead() { const { s, me } = this.ctx(); s.p3.notes.filter((x) => x.userId === me.id).forEach((x) => (x.isRead = true)); save(s); }

  async duplicates(c: DuplicateCheck): Promise<DuplicateCandidate[]> {
    const { s, me, staff } = this.ctx();
    const words = (x: string) => new Set(x.toLowerCase().split(/[^a-z0-9-]+/).filter((w) => w.length >= 4));
    const mine = words(`${c.subject ?? ""} ${c.description ?? ""}`);
    if (mine.size === 0) return [];
    const score = (text: string) => { const w = words(text); let hit = 0; for (const x of mine) if (w.has(x)) hit++; return hit / Math.max(3, mine.size); };
    const out: DuplicateCandidate[] = [];
    for (const t of s.tickets) {
      if (t.number === c.excludeNumber || !OPEN.includes(t.status) || (!staff && t.requesterId !== me.id)) continue;
      let sc = score(`${t.subject} ${t.description}`);
      if (c.computerNameOrAssetTag && t.asset && t.asset.toLowerCase() === c.computerNameOrAssetTag.toLowerCase()) sc += 0.5;
      if (c.categoryId === t.categoryId) sc += 0.1;
      if (sc >= 0.35) out.push({ kind: "ticket", number: t.number, displayNumber: `BW-${t.number}`, title: t.subject, statusLabel: STATUS_LABEL[t.status], score: Math.min(1, sc),
        reason: staff ? "Similar words" : "One of your open tickets looks similar", createdAt: t.createdAt, requester: staff ? this.person(s, t.requesterId)!.name : null });
    }
    for (const i of s.p3.incidents) {
      if (i.status === "Resolved" || i.status === "Closed") continue;
      const sc = score(`${i.title} ${i.description}`) + (c.locationId && i.locationIds.includes(c.locationId) ? 0.2 : 0);
      if (sc >= 0.3) out.push({ kind: "incident", number: i.number, displayNumber: `INC-${i.number}`, title: i.title, statusLabel: i.status, score: Math.min(1, sc),
        reason: "IT is already working on a known problem", createdAt: staff ? i.startedAt : null, requester: null });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 5);
  }
  async bulkUpdate(u: BulkUpdate) {
    const { s, me } = this.staffOnly();
    for (const n of u.ticketNumbers) {
      const t = this.find(s, n, me, true);
      if (u.status && u.status !== t.status) {
        if (t.status === "Closed") fail(400, `BW-${n} is closed. Nothing was changed.`);
        if (u.status === "Resolved" && !(u.resolutionNotes ?? t.resolutionNotes)) fail(400, "Add resolution notes to resolve several tickets at once.");
      }
    }
    for (const n of u.ticketNumbers) {
      const t = this.find(s, n, me, true);
      if (u.status && u.status !== t.status) {
        if (u.status === "Resolved") { t.resolutionNotes = t.resolutionNotes ?? u.resolutionNotes ?? null; t.resolvedAt = new Date().toISOString(); }
        this.act(t, u.status === "Resolved" ? "Resolved" : "StatusChanged", `Status changed to ${STATUS_LABEL[u.status]} by ${me.name} (bulk)`, me.id); t.status = u.status;
      }
      if (u.priority && u.priority !== t.priority) { this.act(t, "PriorityChanged", `Priority changed to ${PRIORITY_LABEL[u.priority]} by ${me.name} (bulk)`, me.id); t.priority = u.priority; applySla(s, t, new Date(t.createdAt).getTime()); }
      if (u.categoryId && u.categoryId !== t.categoryId) { t.categoryId = u.categoryId; this.act(t, "FieldChanged", `Category changed by ${me.name} (bulk)`, me.id); }
    }
    save(s);
    return u.ticketNumbers.length;
  }
  async exportTickets(q: TicketQuery): Promise<Blob> {
    this.staffOnly();
    const page = await this.listTickets({ ...q, page: 1, pageSize: 100 });
    const head = ["Ticket", "Subject", "Status", "Priority", "Category", "Location", "Department", "Requester", "Assigned to", "Created", "Updated", "Resolution due", "Overdue", "Tags"];
    const rows = page.items.map((t) => [t.displayNumber, t.subject, t.statusLabel, t.priorityLabel, t.category, t.location, t.department, t.requester.name, t.assignee?.name,
      t.createdAt, t.updatedAt, t.resolutionDueAt, t.isOverdue ? "Yes" : "No", (t.tags ?? []).join(" ")]);
    return new Blob(["﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" });
  }
  async createOnBehalf(r: OnBehalf) {
    const { s, me } = this.staffOnly();
    const requester = s.users.find((u) => u.id === r.requesterId && u.active) ?? fail(400, "Choose an active employee.");
    const t = await this.createTicketFor(s, requester, r.ticket);
    t.createdById = me.id;
    t.activity[0]!.text = `Ticket logged by ${me.name} on behalf of ${requester.name}`;
    if (r.priority) { t.priority = r.priority; applySla(s, t); }
    if (r.templateId) t.tags = (s.p3.ticketTemplates.find((x) => x.id === r.templateId)?.tags ?? "").split(/[ ,]+/).filter(Boolean);
    if (r.assignToMe) { t.assigneeId = me.id; t.status = "InProgress"; this.act(t, "Assigned", `Assigned to ${me.name} by ${me.name}`, me.id); }
    save(s);
    return this.detail(s, t, true);
  }
  private async createTicketFor(s: State, who: DUser, c: CreateTicket): Promise<DTicket> {
    if (!c.subject?.trim() || !c.description?.trim()) fail(400, "Please fill in the subject and description.");
    const rule = s.rules.find((r) => r.impact === c.businessImpact);
    const t: DTicket = {
      number: Math.max(...s.tickets.map((x) => x.number)) + 1, subject: c.subject.trim(), description: c.description.trim(), status: "Open",
      priority: rule?.priority ?? "P3Medium", impact: c.businessImpact, categoryId: c.categoryId, locationId: c.locationId, departmentId: c.departmentId ?? who.dept,
      productionLine: c.productionLine || null, asset: c.computerNameOrAssetTag || null, contact: c.contactInfo || null, requesterId: who.id, assigneeId: null,
      resolutionNotes: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), firstResponseAt: null, resolvedAt: null, version: 1,
      comments: [], activity: [], files: [],
    };
    applySla(s, t);
    this.act(t, "Created", `Ticket submitted by ${who.name}`, who.id);
    s.tickets.push(t);
    if (s.p3.autoAssign) {
      const top = (await this.suggestFor(s, t))[0];
      if (top) { t.assigneeId = top.technician.id; this.act(t, "Assigned", `Assigned to ${top.technician.name} automatically`, null); }
    }
    return t;
  }
  private async suggestFor(s: State, t: DTicket): Promise<AssignmentSuggestion[]> {
    const open = s.tickets.filter((x) => OPEN.includes(x.status));
    const avail: Record<Availability, number> = { Available: 30, Busy: 10, Away: -40, Offline: -100 };
    return s.users.filter((u) => u.active && u.role !== "Requester").map((u) => {
      const mine = open.filter((x) => x.assigneeId === u.id);
      const a = u.availability ?? "Available", sameLocation = u.loc === t.locationId, hasSkill = (u.skills ?? []).includes(t.categoryId);
      const crit = mine.filter((x) => x.priority === "P1Critical").length;
      const reasons = [`${a}`, `${mine.length} open ticket${mine.length === 1 ? "" : "s"}`];
      if (sameLocation) reasons.push("Same site"); if (hasSkill) reasons.push("Knows this category"); if (crit) reasons.push(`${crit} critical`);
      return { technician: { id: u.id, name: u.name }, availability: a, openTickets: mine.length, criticalTickets: crit, sameLocation, hasSkill,
        score: avail[a] - mine.length * 6 - crit * 10 + (sameLocation ? 15 : 0) + (hasSkill ? 20 : 0), reasons };
    }).sort((x, y) => y.score - x.score);
  }
  async suggestions(n: number) { const { s, me } = this.staffOnly(); return this.suggestFor(s, this.find(s, n, me, true)); }
  private mutate(n: number, fn: (s: State, t: DTicket, me: DUser) => void) {
    const { s, me } = this.staffOnly();
    const t = this.find(s, n, me, true);
    fn(s, t, me); save(s);
    return this.detail(s, t, true);
  }
  async link(n: number, related: number) {
    return this.mutate(n, (s, t, me) => {
      const o = this.find(s, related, me, true);
      if (o === t) fail(400, "A ticket can't be related to itself.");
      t.related = [...new Set([...(t.related ?? []), related])]; o.related = [...new Set([...(o.related ?? []), n])];
      this.act(t, "FieldChanged", `Linked to BW-${related} by ${me.name}`, me.id, true);
    });
  }
  async unlink(n: number, related: number) {
    return this.mutate(n, (s, t, me) => {
      t.related = (t.related ?? []).filter((x) => x !== related);
      const o = s.tickets.find((x) => x.number === related); if (o) o.related = (o.related ?? []).filter((x) => x !== n);
      this.act(t, "FieldChanged", `Unlinked from BW-${related} by ${me.name}`, me.id, true);
    });
  }
  async setParent(n: number, parent: number | null) {
    return this.mutate(n, (s, t, me) => {
      if (parent !== null) {
        let p: DTicket | undefined = this.find(s, parent, me, true);
        for (let i = 0; p && i < 20; i++) { if (p.number === n) fail(400, "That would make a loop of parent tickets."); p = p.parent ? s.tickets.find((x) => x.number === p!.parent) : undefined; }
      }
      t.parent = parent;
      this.act(t, "FieldChanged", parent ? `Made a child of BW-${parent} by ${me.name}` : `Detached from its parent by ${me.name}`, me.id, true);
    });
  }
  async merge(n: number, r: MergeRequest) {
    return this.mutate(n, (s, t, me) => {
      const target = this.find(s, r.targetNumber, me, true);
      if (target === t) fail(400, "A ticket can't be merged into itself.");
      if (t.mergedInto) fail(400, "This ticket was already merged.");
      if (target.status === "Closed" || target.mergedInto) fail(400, "Merge into an open ticket.");
      if (t.requesterId !== target.requesterId && !r.confirmDifferentRequesters) fail(409, "These tickets are from different people.", "Confirm to merge: each person keeps their own ticket and only IT sees the link.");
      t.mergedInto = target.number; t.status = "Closed";
      this.act(t, "StatusChanged", "Closed: IT is handling this together with a related ticket. Replies here won't be seen; please contact IT if you need more help.", me.id);
      this.act(t, "FieldChanged", `Merged into BW-${target.number} by ${me.name}${r.note ? `: ${r.note}` : ""}`, me.id, true);
      this.act(target, "FieldChanged", `BW-${t.number} merged into this ticket by ${me.name}`, me.id, true);
      this.notify(s, t.requesterId, "StatusChanged", `BW-${t.number} closed`, "IT is handling it together with a related ticket.", `/tickets/${t.number}`, me.id);
    });
  }
  async watch(n: number, userId: number, on: boolean) {
    return this.mutate(n, (s, t) => {
      if (!s.users.some((u) => u.id === userId && u.active && u.role !== "Requester")) fail(400, "Only IT staff can watch tickets.");
      t.watchers = on ? [...new Set([...(t.watchers ?? []), userId])] : (t.watchers ?? []).filter((x) => x !== userId);
    });
  }
  async setTags(n: number, tags: string[]) {
    return this.mutate(n, (_s, t) => {
      const clean = [...new Set(tags.map((x) => x.trim().toLowerCase()).filter(Boolean))];
      if (clean.some((x) => !/^[a-z0-9][a-z0-9 -]{0,29}$/.test(x))) fail(400, "Tags are 1–30 letters, numbers, spaces or hyphens.");
      t.tags = clean;
    });
  }
  async favorite(n: number, on: boolean) {
    const { s, me } = this.staffOnly();
    this.find(s, n, me, true);
    const f = new Set(s.p3.favorites[me.id] ?? []); if (on) f.add(n); else f.delete(n);
    s.p3.favorites[me.id] = [...f]; save(s);
  }
  async escalate(n: number, reason: string, priority?: TicketPriority | null) {
    return this.mutate(n, (s, t, me) => {
      if (reason.trim().length < 3) fail(400, "Say why it's being escalated.");
      t.escalation = (t.escalation ?? 0) + 1;
      if (priority && priority !== t.priority) { t.priority = priority; applySla(s, t, new Date(t.createdAt).getTime()); }
      s.p3.slaEvents.unshift({ id: ++s.seq, ticketNumber: n, displayNumber: `BW-${n}`, kind: "ManualEscalation", target: null, detail: `${me.name}: ${reason.trim()}`, occurredAt: new Date().toISOString() });
      this.act(t, "FieldChanged", `Escalated to level ${t.escalation} by ${me.name}: ${reason.trim()}`, me.id, true);
      for (const u of s.users.filter((x) => x.role === "Administrator" && x.active)) this.notify(s, u.id, "Escalated", `BW-${n} escalated`, reason.trim(), `/desk/tickets/${n}`, me.id);
    });
  }
  async allTags() { const { s } = this.staffOnly(); return [...new Set(s.tickets.flatMap((t) => t.tags ?? []))].sort(); }
  async slaEvents(q: { kind?: string; ticket?: number; page?: number }) {
    const { s } = this.staffOnly();
    const items = s.p3.slaEvents.filter((e) => (!q.kind || e.kind === q.kind) && (!q.ticket || e.ticketNumber === q.ticket));
    return { items: items.slice(0, 50), page: 1, pageSize: 50, totalCount: items.length };
  }

  // ---- Incidents ----
  private incSummary(s: State, i: DIncident): IncidentSummary {
    return { number: i.number, displayNumber: `INC-${i.number}`, title: i.title, status: i.status, statusLabel: i.status, isMajor: i.isMajor, priority: i.priority,
      priorityLabel: PRIORITY_LABEL[i.priority], owner: this.person(s, i.ownerId), locations: i.locationIds.map((id) => s.locations.find((l) => l.id === id)?.name ?? "").filter(Boolean),
      affectedProductionLines: i.lines, startedAt: i.startedAt, estimatedRestorationAt: i.eta, resolvedAt: i.resolvedAt,
      linkedTickets: s.tickets.filter((t) => t.incident === i.number).length, updatedAt: i.updatedAt };
  }
  private incDetail(s: State, i: DIncident): IncidentDetail {
    return { summary: this.incSummary(s, i), description: i.description, categoryId: i.categoryId, category: s.categories.find((c) => c.id === i.categoryId)?.name ?? null,
      businessImpact: i.impact, locationIds: i.locationIds, rootCause: i.rootCause, resolutionSummary: i.resolution, postIncidentReview: i.review, reviewCompletedAt: i.reviewAt,
      rowVersion: String(i.version), timeline: [...i.timeline].reverse(), tickets: s.tickets.filter((t) => t.incident === i.number).map((t) => this.summary(s, t)) };
  }
  private incAdd(s: State, i: DIncident, me: DUser, kind: IncidentUpdate["kind"], body: string, isPublic = false) {
    i.timeline.push({ id: ++s.seq, kind, body, isPublic, author: { id: me.id, name: me.name }, createdAt: new Date().toISOString() });
    i.updatedAt = new Date().toISOString(); i.version++;
  }
  async incidents(q: { status?: string; major?: boolean; q?: string; page?: number; pageSize?: number }) {
    await pause();
    const { s } = this.staffOnly();
    const active = ["Investigating", "Identified", "Monitoring"];
    let list = s.p3.incidents;
    if (q.status === "active") list = list.filter((i) => active.includes(i.status));
    else if (q.status) list = list.filter((i) => i.status === q.status);
    if (q.major) list = list.filter((i) => i.isMajor);
    if (q.q) list = list.filter((i) => `INC-${i.number} ${i.title}`.toLowerCase().includes(q.q!.toLowerCase()));
    list = [...list].sort((a, b) => (active.includes(a.status) === active.includes(b.status) ? (a.startedAt < b.startedAt ? 1 : -1) : active.includes(a.status) ? -1 : 1));
    return { items: list.map((i) => this.incSummary(s, i)), page: 1, pageSize: 25, totalCount: list.length };
  }
  async incident(n: number) { await pause(); const { s } = this.staffOnly(); return this.incDetail(s, s.p3.incidents.find((i) => i.number === n) ?? fail(404, "Incident not found.")); }
  async createIncident(r: IncidentInput) {
    const { s, me } = this.staffOnly();
    if (r.title.trim().length < 3 || r.description.trim().length < 3) fail(400, "Give the incident a title and description.");
    const i: DIncident = { number: Math.max(1000, ...s.p3.incidents.map((x) => x.number)) + 1, title: r.title.trim(), description: r.description.trim(), status: "Investigating",
      isMajor: r.isMajor, priority: r.priority, ownerId: r.ownerId ?? me.id, impact: r.businessImpact ?? null, locationIds: r.locationIds, lines: r.affectedProductionLines ?? null,
      startedAt: r.startedAt ?? new Date().toISOString(), eta: r.estimatedRestorationAt ?? null, resolvedAt: null, rootCause: null, resolution: null, review: null, reviewAt: null,
      version: 1, updatedAt: new Date().toISOString(), categoryId: r.categoryId ?? null, timeline: [] };
    this.incAdd(s, i, me, "StatusChanged", `Incident opened (Investigating)${i.isMajor ? " as a major incident" : ""}`);
    s.p3.incidents.push(i);
    for (const n of r.ticketNumbers) { const t = this.find(s, n, me, true); t.incident = i.number; this.incAdd(s, i, me, "TicketLinked", `BW-${n} linked`); }
    if (i.isMajor || i.priority === "P1Critical") for (const u of s.users.filter((x) => x.role !== "Requester" && x.active)) this.notify(s, u.id, "CriticalIncident", `INC-${i.number}: ${i.title}`, i.impact, `/desk/incidents/${i.number}`, me.id);
    save(s);
    return this.incDetail(s, i);
  }
  async updateIncident(n: number, p: IncidentPatch) {
    const { s, me } = this.staffOnly();
    const i = s.p3.incidents.find((x) => x.number === n) ?? fail(404, "Incident not found.");
    if (p.rowVersion !== String(i.version)) fail(409, "Someone else updated this incident.", "Reload it and try again.");
    if (p.status && p.status !== i.status) {
      if ((p.status === "Resolved" || p.status === "Closed") && !(p.resolutionSummary ?? i.resolution)) fail(400, "Add a resolution summary before resolving the incident.");
      this.incAdd(s, i, me, "StatusChanged", `Status changed to ${p.status}`); i.status = p.status;
      if (p.status === "Resolved") i.resolvedAt = new Date().toISOString();
    }
    const fields: [keyof IncidentPatch, keyof DIncident, string][] = [["title", "title", "Title"], ["description", "description", "Description"], ["businessImpact", "impact", "Business impact"],
      ["affectedProductionLines", "lines", "Production lines"], ["rootCause", "rootCause", "Root cause"], ["resolutionSummary", "resolution", "Resolution summary"], ["postIncidentReview", "review", "Post-incident review"]];
    for (const [k, f, label] of fields) if (p[k] !== undefined && p[k] !== i[f]) { (i as unknown as Record<string, unknown>)[f] = p[k]; this.incAdd(s, i, me, "FieldChanged", `${label} updated`); }
    if (p.isMajor !== undefined && p.isMajor !== i.isMajor) { i.isMajor = p.isMajor; this.incAdd(s, i, me, "FieldChanged", p.isMajor ? "Marked as a major incident" : "No longer a major incident"); }
    if (p.priority && p.priority !== i.priority) { i.priority = p.priority; this.incAdd(s, i, me, "FieldChanged", `Priority changed to ${PRIORITY_LABEL[p.priority]}`); }
    if (p.ownerId !== undefined) { i.ownerId = p.ownerId || null; this.incAdd(s, i, me, "FieldChanged", `Owner changed to ${this.person(s, i.ownerId)?.name ?? "nobody"}`); }
    if (p.locationIds) i.locationIds = p.locationIds;
    if (p.estimatedRestorationAt) { i.eta = p.estimatedRestorationAt; this.incAdd(s, i, me, "FieldChanged", "Estimated restoration time updated"); }
    if (p.clearEstimatedRestoration) i.eta = null;
    if (p.reviewCompleted !== undefined) i.reviewAt = p.reviewCompleted ? new Date().toISOString() : null;
    i.version++; save(s);
    return this.incDetail(s, i);
  }
  async incidentNote(n: number, body: string, isPublic: boolean) {
    const { s, me } = this.staffOnly();
    const i = s.p3.incidents.find((x) => x.number === n) ?? fail(404, "Incident not found.");
    if (body.trim().length < 2) fail(400, "Write the update first.");
    this.incAdd(s, i, me, "Update", body.trim(), isPublic);
    if (isPublic) for (const t of s.tickets.filter((x) => x.incident === n)) {
      t.publicAt = new Date().toISOString(); t.version++;
      this.notify(s, t.requesterId, "IncidentUpdate", `Update on BW-${t.number}`, body.trim(), `/tickets/${t.number}`, me.id);
    }
    save(s);
    return this.incDetail(s, i);
  }
  async incidentTickets(n: number, numbers: number[], add: boolean) {
    const { s, me } = this.staffOnly();
    const i = s.p3.incidents.find((x) => x.number === n) ?? fail(404, "Incident not found.");
    for (const x of numbers) {
      const t = this.find(s, x, me, true);
      if (add && t.incident && t.incident !== n) fail(409, `BW-${x} is already linked to INC-${t.incident}.`);
      t.incident = add ? n : t.incident === n ? null : t.incident;
      this.incAdd(s, i, me, add ? "TicketLinked" : "TicketUnlinked", `BW-${x} ${add ? "linked" : "unlinked"}`);
      this.act(t, "FieldChanged", `${add ? "Linked to" : "Unlinked from"} INC-${n} by ${me.name}`, me.id, true);
    }
    save(s);
    return this.incDetail(s, i);
  }

  // ---- Catalog & approvals ----
  private item(s: State, x: DType): CatalogItem {
    return { id: x.id, key: x.key, name: x.name, description: x.description, icon: x.icon, categoryId: x.categoryId, category: s.categories.find((c) => c.id === x.categoryId)?.name ?? "",
      fields: x.fields, approvalStages: x.stages.map((st) => st.name), fulfilmentNote: x.fulfilment, isActive: x.active };
  }
  async catalog() { await pause(); const { s } = this.ctx(); return s.p3.types.filter((x) => x.active).map((x) => this.item(s, x)); }
  async submitRequest(r: CatalogRequest) {
    await pause();
    const { s, me, staff } = this.ctx();
    const type = s.p3.types.find((x) => x.id === r.requestTypeId && x.active) ?? fail(400, "Choose a request type.");
    const answers: Record<string, string | null> = {};
    for (const f of type.fields) {
      let v = (r.answers[f.key] ?? "").toString().trim();
      if (f.type === "multi" && v) {
        const picked = [...new Set(v.split("\n").map((x) => x.trim()).filter(Boolean))];
        if (picked.some((x) => !(f.options ?? []).includes(x))) fail(400, `Choose from the options for “${f.label}”.`);
        v = picked.join(", ");
      }
      if (f.required && (!v || (f.type === "checkbox" && v !== "true"))) fail(400, `Please fill in “${f.label}”.`);
      if (f.type === "select" && v && !(f.options ?? []).includes(v)) fail(400, `Choose one of the options for “${f.label}”.`);
      if (/password|passwd|pwd/i.test(f.key) || (/\bpassword\s*[:=]/i.test(v))) fail(400, "Never put a password in a ticket.");
      answers[f.key] = v || null;
    }
    const lines = type.fields.map((f) => `${f.label}: ${answers[f.key] ?? "—"}`);
    const t = await this.createTicketFor(s, me, {
      subject: `${type.name}${answers[type.fields[0]!.key] ? `: ${answers[type.fields[0]!.key]}` : ""}`.slice(0, 200),
      description: [...lines, r.details ? `\n${r.details}` : ""].join("\n").trim(), categoryId: type.categoryId, locationId: r.locationId, departmentId: r.departmentId ?? me.dept,
      contactInfo: r.contactInfo ?? null, businessImpact: type.impact,
    });
    const admins = s.users.filter((u) => u.role === "Administrator" && u.active);
    t.request = { typeId: type.id, answers, approvals: type.stages.map((st, idx) => {
      const approverId = st.kind === "Manager" ? me.managerId ?? admins[0]!.id : st.kind === "SpecificUser" ? st.userId ?? admins[0]!.id : admins[0]!.id;
      return { id: ++s.seq, stage: idx + 1, name: st.name, approverId, decision: idx === 0 ? "Pending" : "Waiting", comment: null, decidedAt: null, at: new Date().toISOString() };
    }) };
    const first = t.request.approvals[0];
    if (first) this.notify(s, first.approverId, "ApprovalRequested", `Approval needed: ${type.name}`, `${me.name} · BW-${t.number}`, "/approvals");
    save(s);
    return this.detail(s, t, staff);
  }
  private myApproval(s: State, t: DTicket, a: DApproval): MyApproval {
    const type = s.p3.types.find((x) => x.id === t.request!.typeId)!;
    const r = s.users.find((u) => u.id === t.requesterId)!;
    return { approvalId: a.id, ticketNumber: t.number, displayNumber: `BW-${t.number}`, subject: t.subject, requestType: type.name, requester: { id: r.id, name: r.name },
      requesterDepartment: s.departments.find((d) => d.id === r.dept)?.name ?? null, stageName: a.name, decision: a.decision, comment: a.comment, createdAt: a.at, decidedAt: a.decidedAt,
      answers: type.fields.map((f) => ({ key: f.key, label: f.label, value: t.request!.answers[f.key] ?? null })), description: t.description };
  }
  async approvals(pending: boolean) {
    await pause();
    const { s, me } = this.ctx();
    return s.tickets.flatMap((t) => (t.request?.approvals ?? []).filter((a) => a.approverId === me.id && (pending ? a.decision === "Pending" : a.decision !== "Waiting" && a.decision !== "Pending"))
      .map((a) => this.myApproval(s, t, a)));
  }
  async decide(id: number, approve: boolean, comment?: string) {
    await pause();
    const { s, me } = this.ctx();
    const t = s.tickets.find((x) => x.request?.approvals.some((a) => a.id === id));
    const a = t?.request?.approvals.find((x) => x.id === id);
    if (!t || !a || a.approverId !== me.id) fail(404, "Approval not found.");
    if (a!.decision !== "Pending") fail(409, "This approval isn't waiting for a decision.");
    if (!approve && !(comment ?? "").trim()) fail(400, "Say why you're rejecting the request.");
    a!.decision = approve ? "Approved" : "Rejected"; a!.comment = comment?.trim() || null; a!.decidedAt = new Date().toISOString();
    this.act(t!, "FieldChanged", `${a!.name}: ${approve ? "approved" : "rejected"} by ${me.name}${a!.comment ? ` (“${a!.comment}”)` : ""}`, me.id);
    if (!approve) {
      for (const x of t!.request!.approvals) if (x.decision === "Waiting") x.decision = "Cancelled";
      t!.status = "Closed"; this.act(t!, "StatusChanged", "Closed: the request was not approved", me.id);
    } else {
      const next = t!.request!.approvals.find((x) => x.decision === "Waiting");
      if (next) { next.decision = "Pending"; next.at = new Date().toISOString(); this.notify(s, next.approverId, "ApprovalRequested", `Approval needed: BW-${t!.number}`, t!.subject, "/approvals"); }
    }
    this.notify(s, t!.requesterId, "ApprovalDecided", `BW-${t!.number} ${approve ? "approved" : "not approved"}`, a!.name, `/tickets/${t!.number}`);
    save(s);
    return this.myApproval(s, t!, a!);
  }

  // ---- Templates ----
  async ticketTemplates(all = false) {
    const { s } = this.staffOnly();
    return s.p3.ticketTemplates.filter((t) => all || t.isActive).map((t) => ({ ...t, category: s.categories.find((c) => c.id === t.categoryId)?.name ?? null }));
  }
  async replyTemplates() {
    const { s, me } = this.staffOnly();
    return s.p3.replyTemplates.filter((t) => t.isShared || t.ownerId === me.id).map(({ ownerId, ...t }) => ({ ...t, isMine: ownerId === me.id }));
  }
  async saveReplyTemplate(id: number | null, t: ReplyTemplateInput) {
    const { s, me, admin } = this.staffOnly();
    if (t.shared && !admin) fail(403, "Only administrators can share templates with all of IT.");
    if (id === null) {
      const x = { id: ++s.seq, name: t.name, body: t.body, isInternal: t.isInternal, isShared: t.shared, isMine: true, useCount: 0, ownerId: t.shared ? null : me.id };
      s.p3.replyTemplates.push(x); save(s); return x;
    }
    const x = s.p3.replyTemplates.find((r) => r.id === id && (r.ownerId === me.id || (admin && r.isShared))) ?? fail(404, "Template not found.");
    Object.assign(x, { name: t.name, body: t.body, isInternal: t.isInternal, isShared: t.shared }); save(s); return x;
  }
  async deleteReplyTemplate(id: number) {
    const { s, me, admin } = this.staffOnly();
    s.p3.replyTemplates = s.p3.replyTemplates.filter((r) => !(r.id === id && (r.ownerId === me.id || (admin && r.isShared)))); save(s);
  }
  async replyTemplateUsed(id: number) { const { s } = this.staffOnly(); const x = s.p3.replyTemplates.find((r) => r.id === id); if (x) { x.useCount++; save(s); } }

  // ---- Administration ----
  async adminSaveTicketTemplate(id: number | null, t: TicketTemplateInput) {
    const { s } = this.adminOnly();
    if (id === null) { const x = { ...t, id: ++s.seq, category: null }; s.p3.ticketTemplates.push(x); save(s); return x; }
    const x = s.p3.ticketTemplates.find((r) => r.id === id) ?? fail(404, "Template not found.");
    Object.assign(x, t); save(s); return x;
  }
  async adminRequestTypes(): Promise<RequestTypeAdmin[]> {
    const { s } = this.adminOnly();
    return s.p3.types.map((x) => ({ item: this.item(s, x), stages: x.stages.map((st, i) => ({ stageOrder: i + 1, name: st.name, approverKind: st.kind, approverUser: this.person(s, st.userId ?? null) })) }));
  }
  async adminSaveRequestType(id: number, t: RequestTypeInput) {
    const { s, me } = this.adminOnly();
    const x = s.p3.types.find((r) => r.id === id) ?? fail(404, "Request type not found.");
    if (t.stages.some((st) => st.approverKind === "SpecificUser" && !st.approverUserId)) fail(400, "Choose the approver for each “specific person” stage.");
    Object.assign(x, { name: t.name, description: t.description, categoryId: t.categoryId, active: t.isActive, fulfilment: t.fulfilmentNote ?? "", fields: t.fields,
      stages: t.stages.map((st) => ({ name: st.name, kind: st.approverKind, userId: st.approverUserId ?? null })) });
    this.audit(s, me, "Modified", "ServiceRequestType", String(id), { name: t.name, stages: t.stages.length }); save(s);
    return (await this.adminRequestTypes()).find((r) => r.item.id === id)!;
  }
  async adminAppSettings() { const { s } = this.adminOnly(); return { autoAssign: s.p3.autoAssign }; }
  async adminSaveAppSettings(v: Partial<AppSettingsV>) {
    const { s, me } = this.adminOnly();
    if (v.autoAssign !== undefined) { s.p3.autoAssign = v.autoAssign; this.audit(s, me, "Modified", "AppSetting", "Assignment.AutoAssign", { value: v.autoAssign }); }
    save(s); return { autoAssign: s.p3.autoAssign };
  }
  async adminSetSkills(userId: number, categoryIds: number[]) { const { s } = this.adminOnly(); (s.users.find((u) => u.id === userId) ?? fail(404, "User not found.")).skills = categoryIds; save(s); }
  async adminSetManager(userId: number, managerId: number | null) {
    const { s } = this.adminOnly();
    if (managerId === userId) fail(400, "A person can't be their own manager.");
    (s.users.find((u) => u.id === userId) ?? fail(404, "User not found.")).managerId = managerId; save(s);
  }
  async adminSchedules() {
    const { s } = this.adminOnly();
    return s.p3.schedules.map((x) => ({ ...x, locations: s.locations.filter((l) => (s.p3.locSchedule[l.id] ?? s.p3.schedules.find((y) => y.isDefault)?.id) === x.id).map((l) => ({ id: l.id, name: l.name })) }));
  }
  async adminSaveSchedule(id: number | null, v: ScheduleInput) {
    const { s } = this.adminOnly();
    if (v.days.some((d) => d.endMinute <= d.startMinute)) fail(400, "Each day must end after it starts.");
    if (v.isDefault) s.p3.schedules.forEach((x) => (x.isDefault = false));
    if (id === null) { const x: Schedule = { id: ++s.seq, ...v, holidays: [], locations: [] }; s.p3.schedules.push(x); save(s); return x; }
    const x = s.p3.schedules.find((y) => y.id === id) ?? fail(404, "Schedule not found.");
    Object.assign(x, v); if (!s.p3.schedules.some((y) => y.isDefault)) x.isDefault = true; save(s); return x;
  }
  async adminAddHoliday(scheduleId: number, date: string, name: string) {
    const { s } = this.adminOnly();
    const x = s.p3.schedules.find((y) => y.id === scheduleId) ?? fail(404, "Schedule not found.");
    if (x.holidays.some((h) => h.date === date)) fail(409, "That date is already a holiday.");
    x.holidays.push({ id: ++s.seq, date, name }); x.holidays.sort((a, b) => (a.date < b.date ? -1 : 1)); save(s);
  }
  async adminDeleteHoliday(id: number) { const { s } = this.adminOnly(); s.p3.schedules.forEach((x) => (x.holidays = x.holidays.filter((h) => h.id !== id))); save(s); }
  async adminSetLocationSchedule(locationId: number, scheduleId: number | null) { const { s } = this.adminOnly(); s.p3.locSchedule[locationId] = scheduleId; save(s); }
  async adminEscalationRules() { return this.adminOnly().s.p3.rules; }
  async adminSaveEscalationRule(id: number | null, r: EscalationRuleInput) {
    const { s } = this.adminOnly();
    if (r.trigger !== "UnassignedMinutes" && (r.threshold < 1 || r.threshold > 500)) fail(400, "Percent thresholds are between 1 and 500.");
    if (id === null) { const x = { id: ++s.seq, ...r }; s.p3.rules.push(x); save(s); return x; }
    const x = s.p3.rules.find((y) => y.id === id) ?? fail(404, "Rule not found.");
    Object.assign(x, r); save(s); return x;
  }
}
