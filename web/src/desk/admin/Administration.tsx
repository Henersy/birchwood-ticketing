import { Lock, Pencil, Plus, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router";
import { api, ApiError, displayMessage } from "../../api/api";
import type {
  AdminUser, AuditEntry, CalendarMode, ImpactRule, ReferenceItem, ReferenceKind, Role, SlaPolicy, TicketPriority,
} from "../../api/types";
import { useSession } from "../../auth/session";
import { Dialog, useConfirm, useToast } from "../../components/feedback";
import {
  Banner, Button, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Panel, PriorityBadge, SearchBox, Select, SkeletonRows,
} from "../../components/ui";
import { formatDateTime, formatMinutes } from "../../lib/format";
import { useAsync, useDebounced, useDocumentTitle } from "../../lib/hooks";
import { AutomationAdmin, CalendarsAdmin, DemoDefaults, EscalationAdmin, PersonPicker, RequestTypesAdmin, TemplatesAdmin } from "./ServiceDeskAdmin";

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "Requester", label: "Requester" }, { value: "ITStaff", label: "IT Staff" }, { value: "Administrator", label: "Administrator" },
];
const roleLabel = (r: Role | null | undefined) => ROLE_OPTIONS.find((o) => o.value === r)?.label ?? "—";

const TABS = [
  { to: "users", label: "Users" }, { to: "roles", label: "Roles" }, { to: "locations", label: "Locations" },
  { to: "departments", label: "Departments" }, { to: "categories", label: "Categories" }, { to: "sla", label: "SLA & priority" },
  { to: "calendars", label: "Business hours" }, { to: "escalation", label: "Escalation" }, { to: "requests", label: "Request types" },
  { to: "templates", label: "Templates" }, { to: "automation", label: "Automation" }, { to: "audit", label: "Audit log" },
];

/** Administrator screens. The route is wrapped in RequireRole("admin"); the server independently rejects non-admins (403). */
export function Administration() {
  useDocumentTitle("Administration");
  return (
    <div className="page">
      <PageHeader title="Administration" description="People, roles, reference data, service levels and the audit trail." />
      <nav className="view-tabs" aria-label="Administration sections" style={{ marginBottom: 16, overflowX: "auto" }}>
        {TABS.map((t) => (
          <NavLink key={t.to} to={`/desk/admin/${t.to}`} className="view-tab">{t.label}</NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersAdmin />} />
        <Route path="roles" element={<RolesAdmin />} />
        <Route path="locations" element={<ReferenceAdmin kind="locations" title="Locations" noun="location" />} />
        <Route path="departments" element={<ReferenceAdmin kind="departments" title="Departments" noun="department" />} />
        <Route path="categories" element={<ReferenceAdmin kind="categories" title="Ticket categories" noun="category" />} />
        <Route path="sla" element={<SlaAdmin />} />
        <Route path="calendars" element={<CalendarsAdmin />} />
        <Route path="escalation" element={<EscalationAdmin />} />
        <Route path="requests" element={<RequestTypesAdmin />} />
        <Route path="templates" element={<TemplatesAdmin />} />
        <Route path="automation" element={<AutomationAdmin />} />
        <Route path="audit" element={<AuditAdmin />} />
      </Routes>
    </div>
  );
}

// ---------------- Users ----------------
function UsersAdmin() {
  const { me, lookups } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const settings = useAsync(() => api().adminSettings(), []);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [active, setActive] = useState<"" | "true" | "false">("true");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const users = useAsync(() => api().adminUsers({ q: dq, role, active: active === "" ? undefined : active === "true", page, pageSize: 25 }), [dq, role, active, page]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const editable = settings.data?.rolesEditableInApp ?? true;

  const update = async (u: AdminUser, change: { role?: Role; isActive?: boolean }, message: string) => {
    try { await api().adminUpdateUser(u.id, change); toast.success(message); await users.reload(); }
    catch (e) { toast.error(displayMessage(e)); }
  };
  const toggleActive = async (u: AdminUser) => {
    if (u.isActive) {
      const ok = await confirm({
        title: `Deactivate ${u.displayName}?`, confirmLabel: "Deactivate", danger: true,
        body: <>They will be signed out of the help desk at their next request and can't sign in again. Their tickets, replies and history are kept. You can reactivate them later.</>,
      });
      if (!ok) return;
      await update(u, { isActive: false }, `${u.displayName} deactivated.`);
    } else await update(u, { isActive: true }, `${u.displayName} reactivated.`);
  };

  return (
    <div className="stack-lg">
      {!editable && (
        <Banner kind="info" icon={<Lock aria-hidden />} title="Roles come from Microsoft Entra ID.">
          The server is set to take roles only from Entra ID security groups. Change a person's role by changing their group membership. You can still deactivate accounts here.
        </Banner>
      )}
      <Panel flush title="Users" actions={<Button size="sm" variant="primary" icon={<UserPlus />} onClick={() => setAdding(true)}>Add user</Button>}>
        <div className="toolbar" style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search users" placeholder="Name or email" />
          <Select className="filter-select" aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value as Role | ""); setPage(1); }}>
            <option value="">All roles</option>{ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
          <Select className="filter-select" aria-label="Account status" value={active} onChange={(e) => { setActive(e.target.value as typeof active); setPage(1); }}>
            <option value="true">Active</option><option value="false">Deactivated</option><option value="">All accounts</option>
          </Select>
        </div>
        {users.initialLoading ? <SkeletonRows cols={6} /> : users.error ? <ErrorState error={users.error} onRetry={users.reload} /> :
          users.data!.items.length === 0 ? <EmptyState title="No users match">Try a different search or filter.</EmptyState> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Role</th><th className="hide-sm">Directory group</th><th className="hide-sm">Department / location</th><th className="hide-sm">Last sign-in</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {users.data!.items.map((u) => (
                    <tr key={u.id} data-testid={`user-${u.email}`}>
                      <td><strong>{u.displayName}</strong><div className="muted xsmall">{u.email}</div></td>
                      <td>
                        {editable && u.id !== me?.id ? (
                          <Select className="select-sm" aria-label={`Role for ${u.displayName}`} value={u.role} disabled={!u.isActive}
                            onChange={(e) => void update(u, { role: e.target.value as Role }, `${u.displayName} is now ${roleLabel(e.target.value as Role)}.`)}>
                            {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                          </Select>
                        ) : <span>{u.roleLabel}{u.id === me?.id && <span className="muted xsmall"> (you)</span>}</span>}
                        {u.effectiveRole !== u.role && <div className="xsmall" style={{ color: "var(--warning)" }}>Effective: {u.effectiveRoleLabel}</div>}
                      </td>
                      <td className="hide-sm">{u.directoryRole ? roleLabel(u.directoryRole) : <span className="muted">None</span>}</td>
                      <td className="hide-sm">{u.department ?? "—"}<div className="muted xsmall">{u.location ?? ""}</div></td>
                      <td className="hide-sm nowrap">{u.lastSignInAt ? formatDateTime(u.lastSignInAt) : <span className="muted">Never</span>}</td>
                      <td>{u.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Deactivated</span>}</td>
                      <td className="nowrap">
                        <Button size="sm" variant="ghost" icon={<Pencil />} aria-label={`Edit ${u.displayName}`} onClick={() => setEditing(u)} />
                        {u.id !== me?.id && (
                          <Button size="sm" variant="ghost" icon={u.isActive ? <UserMinus /> : <UserPlus />} onClick={() => void toggleActive(u)}>
                            {u.isActive ? "Deactivate" : "Reactivate"}</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {users.data && <div style={{ padding: "8px 14px" }}><Pagination page={page} pageSize={25} total={users.data.totalCount} onPage={setPage} /></div>}
      </Panel>
      <p className="muted small">Effective role is what the person can actually do. When an Entra ID group grants a higher role than the one set here, the group wins; remove them from the group to take that access away.</p>

      <AddUserDialog open={adding} editable={editable} onClose={() => setAdding(false)} onSaved={async () => { setAdding(false); await users.reload(); }} />
      <EditUserDialog user={editing} lookups={lookups} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await users.reload(); }} />
    </div>
  );
}

function AddUserDialog({ open, editable, onClose, onSaved }: { open: boolean; editable: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const { lookups } = useSession();
  const toast = useToast();
  const [form, setForm] = useState({ email: "", displayName: "", role: "Requester" as Role, departmentId: "", locationId: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
    if (form.displayName.trim().length < 2) e.displayName = "Enter the person's name.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api().adminCreateUser({
        email: form.email.trim(), displayName: form.displayName.trim(), role: form.role,
        departmentId: form.departmentId ? Number(form.departmentId) : null, locationId: form.locationId ? Number(form.locationId) : null,
      });
      toast.success(`${form.displayName.trim()} added.`);
      setForm({ email: "", displayName: "", role: "Requester", departmentId: "", locationId: "" });
      await onSaved();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length)
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k.charAt(0).toLowerCase() + k.slice(1), v[0] ?? ""])));
      else toast.error(displayMessage(err));
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Add user" labelledBy="add-user-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void submit()}>Add user</Button></>}>
      <div className="stack">
        <p className="muted small">Pre-register someone so you can set their role before their first sign-in. Their account links to Microsoft 365 when they sign in with this email.</p>
        <Field label="Work email" error={errors.email}>{(id, d) => <Input id={id} aria-describedby={d} type="email" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
        <Field label="Full name" error={errors.displayName}>{(id, d) => <Input id={id} aria-describedby={d} value={form.displayName} invalid={!!errors.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />}</Field>
        <Field label="Role" hint={editable ? undefined : "Roles come from Entra ID groups, so new accounts start as Requester."}>
          {(id, d) => <Select id={id} aria-describedby={d} value={form.role} disabled={!editable} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>}
        </Field>
        <div className="form-grid">
          <Field label="Department" optional>{(id) => <Select id={id} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
            <option value="">—</option>{lookups?.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
          <Field label="Location" optional>{(id) => <Select id={id} value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })}>
            <option value="">—</option>{lookups?.locations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
        </div>
      </div>
    </Dialog>
  );
}

function EditUserDialog({ user, lookups, onClose, onSaved }: { user: AdminUser | null; lookups: ReturnType<typeof useSession>["lookups"]; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [dept, setDept] = useState("");
  const [loc, setLoc] = useState("");
  const [manager, setManager] = useState<{ id: number; name: string } | null>(null);
  const [skills, setSkills] = useState<number[]>([]);
  const [key, setKey] = useState<number | null>(null);
  const isTech = user?.effectiveRole === "ITStaff" || user?.effectiveRole === "Administrator";
  const team = useAsync(() => (user && isTech ? api().team() : Promise.resolve(null)), [user?.id, isTech]);
  const [skillsLoadedFor, setSkillsLoadedFor] = useState<number | null>(null);
  if (user && key !== user.id) {
    setKey(user.id); setDept(user.departmentId?.toString() ?? ""); setLoc(user.locationId?.toString() ?? "");
    setManager(user.manager ? { id: user.manager.id, name: user.manager.name } : null); setSkills([]); setSkillsLoadedFor(null);
  }
  if (user && team.data && skillsLoadedFor !== user.id) { setSkillsLoadedFor(user.id); setSkills(team.data.find((t) => t.id === user.id)?.skillCategoryIds ?? []); }
  const [busy, setBusy] = useState(false);
  if (!user) return <Dialog open={false} onClose={onClose} title=""><span /></Dialog>;
  return (
    <Dialog open onClose={onClose} title={`Edit ${user.displayName}`} labelledBy="edit-user-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={async () => {
        setBusy(true);
        try {
          await api().adminUpdateUser(user.id, { departmentId: dept ? Number(dept) : undefined, locationId: loc ? Number(loc) : undefined });
          if ((manager?.id ?? null) !== (user.manager?.id ?? null)) await api().adminSetManager(user.id, manager?.id ?? null);
          if (isTech && skillsLoadedFor === user.id) await api().adminSetSkills(user.id, skills);
          toast.success("Saved."); await onSaved();
        } catch (e) { toast.error(displayMessage(e)); } finally { setBusy(false); }
      }}>Save</Button></>}>
      <div className="stack">
        <dl className="props">
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Microsoft 365</dt><dd>{user.linkedToEntra ? "Linked" : "Not signed in yet"}</dd>
          <dt>Created</dt><dd>{formatDateTime(user.createdAt)}</dd>
          {user.maxLocalRole && user.maxLocalRole !== "Administrator" && <><dt>Highest role set here</dt><dd>{roleLabel(user.maxLocalRole)} <span className="muted xsmall">(limited by Entra ID)</span></dd></>}
        </dl>
        <div className="form-grid">
          <Field label="Department">{(id) => <Select id={id} value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="" disabled>—</option>{lookups?.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
          <Field label="Location">{(id) => <Select id={id} value={loc} onChange={(e) => setLoc(e.target.value)}>
            <option value="" disabled>—</option>{lookups?.locations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <span className="small" style={{ fontWeight: 600 }}>Manager (approves their requests)</span>
          <div><PersonPicker label="Manager" value={manager} onChange={setManager} /></div>
        </div>
        {isTech && (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Category skills (used for assignment suggestions)</legend>
            {!team.data ? <SkeletonRows rows={2} cols={2} /> : (
              <div className="tile-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 4 }}>
                {lookups?.categories.map((c) => (
                  <label key={c.id} className="check small"><input type="checkbox" checked={skills.includes(c.id)}
                    onChange={(e) => setSkills(e.target.checked ? [...skills, c.id] : skills.filter((x) => x !== c.id))} />{c.name}</label>
                ))}
              </div>
            )}
          </fieldset>
        )}
      </div>
    </Dialog>
  );
}

// ---------------- Roles ----------------
function RolesAdmin() {
  const roles = useAsync(() => api().adminRoles(), []);
  const settings = useAsync(() => api().adminSettings(), []);
  if (roles.initialLoading) return <div className="panel"><SkeletonRows rows={3} cols={3} /></div>;
  if (roles.error) return <div className="panel"><ErrorState error={roles.error} onRetry={roles.reload} /></div>;
  return (
    <div className="stack-lg">
      <Banner kind="info" icon={<ShieldCheck aria-hidden />}>
        Role source: <strong>{settings.data?.roleSource === "Directory" ? "Entra ID groups only" : "Help desk roles and Entra ID groups (higher wins)"}</strong>.
        Permissions are fixed per role and enforced by the server on every request. Assign roles on the Users tab.
      </Banner>
      <div className="tile-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
        {roles.data!.map((r) => (
          <Panel key={r.value} title={r.label} actions={<span className="badge badge-neutral" data-testid={`role-count-${r.value}`}>{r.activeUsers} active</span>}>
            <p className="text-2 small" style={{ marginBottom: 10 }}>{r.description}</p>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{r.permissions.map((p) => <li key={p}>{p}</li>)}</ul>
          </Panel>
        ))}
      </div>
    </div>
  );
}

// ---------------- Locations / departments / categories ----------------
function ReferenceAdmin({ kind, title, noun }: { kind: ReferenceKind; title: string; noun: string }) {
  const items = useAsync(() => api().adminReference(kind), [kind]);
  const { refreshMe } = useSession();
  const [editing, setEditing] = useState<ReferenceItem | "new" | null>(null);
  return (
    <Panel flush title={title} actions={<Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing("new")}>Add {noun}</Button>}>
      {items.initialLoading ? <SkeletonRows cols={4} /> : items.error ? <ErrorState error={items.error} onRetry={items.reload} /> :
        items.data!.length === 0 ? <EmptyState title={`No ${title.toLowerCase()} yet`} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th>{kind !== "categories" && <th>Code</th>}{kind === "categories" && <th>Production-related</th>}<th>Order</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {items.data!.map((x) => (
                  <tr key={x.id}>
                    <td><strong>{x.name}</strong></td>
                    {kind !== "categories" && <td className="mono">{x.code ?? "—"}</td>}
                    {kind === "categories" && <td>{x.isProductionRelated ? "Yes" : "No"}</td>}
                    <td>{x.sortOrder}</td>
                    <td>{x.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Hidden</span>}</td>
                    <td><Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(x)}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div className="panel-footer muted small">Hidden items stay on existing tickets but can't be chosen for new ones. Nothing is deleted, so reports stay accurate.</div>
      <ReferenceDialog kind={kind} noun={noun} item={editing} onClose={() => setEditing(null)}
        onSaved={async () => { setEditing(null); await items.reload(); await refreshMe(); }} />
    </Panel>
  );
}

function ReferenceDialog({ kind, noun, item, onClose, onSaved }: { kind: ReferenceKind; noun: string; item: ReferenceItem | "new" | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const blank = { name: "", code: "", isActive: true, sortOrder: 100, isProductionRelated: false };
  const [form, setForm] = useState(blank);
  const [loaded, setLoaded] = useState<unknown>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (item !== loaded) {
    setLoaded(item); setError(undefined);
    setForm(item && item !== "new" ? { name: item.name, code: item.code ?? "", isActive: item.isActive, sortOrder: item.sortOrder, isProductionRelated: item.isProductionRelated } : blank);
  }
  const save = async () => {
    if (!form.name.trim()) { setError("Enter a name."); return; }
    setBusy(true);
    try {
      await api().adminSaveReference(kind, item && item !== "new" ? item.id : null, { ...form, name: form.name.trim(), code: form.code.trim() || null });
      toast.success("Saved."); await onSaved();
    } catch (e) { toast.error(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={item !== null} onClose={onClose} title={item === "new" ? `Add ${noun}` : `Edit ${noun}`} labelledBy="ref-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        <Field label="Name" error={error}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={100} value={form.name} invalid={!!error} onChange={(e) => { setForm({ ...form, name: e.target.value }); setError(undefined); }} />}</Field>
        <div className="form-grid">
          {kind !== "categories" && <Field label="Code" optional>{(id) => <Input id={id} maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />}</Field>}
          <Field label="Sort order">{(id) => <Input id={id} type="number" min={0} max={10000} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />}</Field>
        </div>
        {kind === "categories" && <label className="check"><input type="checkbox" checked={form.isProductionRelated} onChange={(e) => setForm({ ...form, isProductionRelated: e.target.checked })} />Production-related (flags tickets and reports)</label>}
        <label className="check"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />Active (can be chosen on new tickets)</label>
      </div>
    </Dialog>
  );
}

// ---------------- SLA policies and impact → priority rules ----------------
function SlaAdmin() {
  const sla = useAsync(() => api().adminSla(), []);
  const rules = useAsync(() => api().adminImpactRules(), []);
  const { lookups, refreshMe } = useSession();
  const toast = useToast();
  const [editing, setEditing] = useState<SlaPolicy | null>(null);
  return (
    <div className="stack-lg">
      <DemoDefaults what="SLA targets" />
      <Panel flush title="SLA policies">
        {sla.initialLoading ? <SkeletonRows rows={4} cols={6} /> : sla.error ? <ErrorState error={sla.error} onRetry={sla.reload} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Priority</th><th>First response</th><th>Resolution</th><th className="hide-sm">Warn at</th><th className="hide-sm">Escalate if unassigned</th><th className="hide-sm">Clock</th><th className="hide-sm">Immediate alert</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {sla.data!.map((p) => (
                  <tr key={p.priority} data-testid={`sla-${p.priority}`}>
                    <td><PriorityBadge priority={p.priority} /><div className="muted xsmall">{p.name}</div></td>
                    <td>{formatMinutes(p.firstResponseMinutes)}</td>
                    <td>{formatMinutes(p.resolutionMinutes)}</td>
                    <td className="hide-sm">{p.warningAtPercent}%</td>
                    <td className="hide-sm">{p.escalateIfUnassignedMinutes ? formatMinutes(p.escalateIfUnassignedMinutes) : "—"}{p.escalationContact && <div className="muted xsmall">{p.escalationContact}</div>}</td>
                    <td className="hide-sm small">{p.calendarMode === "BusinessHours" ? "Business hours" : "24/7"}
                      <div className="muted xsmall">{[p.pauseWhileWaitingOnRequester && "Pauses when waiting on requester", p.pauseWhilePendingApproval && "Pauses during approval"].filter(Boolean).join("; ") || "Never pauses"}</div></td>
                    <td className="hide-sm">{p.notifyImmediately ? "Yes" : "No"}</td>
                    <td><Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(p)}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel flush title="Business impact → starting priority">
        {rules.initialLoading ? <SkeletonRows rows={5} cols={2} /> : rules.error ? <ErrorState error={rules.error} onRetry={rules.reload} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When the employee says…</th><th>Start the ticket at</th></tr></thead>
              <tbody>
                {rules.data!.map((r) => (
                  <tr key={r.impact}>
                    <td>{r.label}</td>
                    <td>
                      <Select className="select-sm" aria-label={`Priority for ${r.label}`} value={r.priority} onChange={async (e) => {
                        try {
                          await api().adminSaveImpactRule({ ...r, priority: e.target.value as TicketPriority } as ImpactRule);
                          toast.success("Priority rule saved."); await rules.reload(); await refreshMe();
                        } catch (err) { toast.error(displayMessage(err)); }
                      }}>
                        {lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-footer muted small">IT can still change any ticket's priority by hand.</div>
      </Panel>
      <SlaDialog policy={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await sla.reload(); }} />
    </div>
  );
}

function SlaDialog({ policy, onClose, onSaved }: { policy: SlaPolicy | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [f, setF] = useState<SlaPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (policy && f?.priority !== policy.priority) { setF(policy); setError(undefined); }
  if (!policy && f) setF(null);
  const num = (label: string, key: "firstResponseMinutes" | "resolutionMinutes" | "warningAtPercent", hint?: ReactNode) => (
    <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} value={f?.[key] ?? 0} onChange={(e) => f && setF({ ...f, [key]: Number(e.target.value) })} />}</Field>
  );
  return (
    <Dialog open={!!policy} onClose={onClose} title={`Edit ${policy?.priorityLabel ?? ""} SLA`} labelledBy="sla-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={async () => {
        if (!f) return;
        if (f.firstResponseMinutes < 1 || f.resolutionMinutes < f.firstResponseMinutes) { setError("Resolution time must be at least the first-response time."); return; }
        setBusy(true);
        try {
          const { priority, priorityLabel: _l, ...rest } = f;
          await api().adminSaveSla(priority, rest); toast.success("SLA policy saved."); await onSaved();
        } catch (e) { toast.error(displayMessage(e)); } finally { setBusy(false); }
      }}>Save</Button></>}>
      {f && (
        <div className="stack">
          {error && <Banner kind="error">{error}</Banner>}
          <Field label="Name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <div className="form-grid">
            {num("First response (minutes)", "firstResponseMinutes")}
            {num("Resolution (minutes)", "resolutionMinutes")}
            {num("Warn at (% of time used)", "warningAtPercent")}
            <Field label="Escalate if unassigned (minutes)" optional>{(id) => <Input id={id} type="number" min={1} value={f.escalateIfUnassignedMinutes ?? ""}
              onChange={(e) => setF({ ...f, escalateIfUnassignedMinutes: e.target.value ? Number(e.target.value) : null })} />}</Field>
          </div>
          <Field label="Escalation contact" optional hint="A role or shared mailbox, e.g. IT Manager. Notifications stay off until Microsoft 365 is approved.">
            {(id, d) => <Input id={id} aria-describedby={d} maxLength={200} value={f.escalationContact ?? ""} onChange={(e) => setF({ ...f, escalationContact: e.target.value || null })} />}</Field>
          <Field label="SLA clock" hint="24/7 keeps counting overnight and at weekends, which suits production-stopping incidents.">
            {(id, d) => <Select id={id} aria-describedby={d} value={f.calendarMode ?? "Continuous"} onChange={(e) => setF({ ...f, calendarMode: e.target.value as CalendarMode })}>
              <option value="Continuous">24/7 (continuous)</option><option value="BusinessHours">Business hours only (site schedule)</option></Select>}</Field>
          <label className="check"><input type="checkbox" checked={!!f.pauseWhileWaitingOnRequester} onChange={(e) => setF({ ...f, pauseWhileWaitingOnRequester: e.target.checked })} />Pause the clock while waiting on the requester</label>
          <label className="check"><input type="checkbox" checked={!!f.pauseWhilePendingApproval} onChange={(e) => setF({ ...f, pauseWhilePendingApproval: e.target.checked })} />Pause the clock while a request waits for approval</label>
          <label className="check"><input type="checkbox" checked={f.notifyImmediately} onChange={(e) => setF({ ...f, notifyImmediately: e.target.checked })} />Send a critical-incident alert as soon as a ticket gets this priority</label>
        </div>
      )}
    </Dialog>
  );
}

// ---------------- Audit log ----------------
function AuditAdmin() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const da = useDebounced(action);
  const audit = useAsync(() => api().adminAudit({ action: da || undefined, entityType: entityType || undefined, from: from || undefined, to: to || undefined, page, pageSize: 50 }),
    [da, entityType, from, to, page]);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  return (
    <Panel flush title="Audit log" actions={<span className="muted xsmall row"><Lock size={13} aria-hidden />Read-only. The app's database account can't change or delete entries.</span>}>
      <div className="toolbar" style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <SearchBox value={action} onChange={(v) => { setAction(v); setPage(1); }} label="Filter by action" placeholder="Action, e.g. RoleChanged" />
        <Select className="filter-select" aria-label="Record type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
          <option value="">All record types</option>
          {["Ticket", "User", "Attachment", "SlaPolicy", "ImpactPriorityRule", "Location", "Department", "TicketCategory", "TicketComment"].map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
        <label className="row small">From <Input type="date" className="input-sm" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
        <label className="row small">To <Input type="date" className="input-sm" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
      </div>
      {audit.initialLoading ? <SkeletonRows cols={5} /> : audit.error ? <ErrorState error={audit.error} onRetry={audit.reload} /> :
        audit.data!.items.length === 0 ? <EmptyState title="No audit entries match" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th className="hide-sm">Details</th></tr></thead>
              <tbody>
                {audit.data!.items.map((a) => (
                  <tr key={a.id} onClick={() => setOpen(a)} style={{ cursor: "pointer" }}>
                    <td className="nowrap">{formatDateTime(a.occurredAt)}</td>
                    <td>{a.actorName ?? <span className="muted">System</span>}</td>
                    <td><span className="mono small">{a.action}</span></td>
                    <td className="nowrap">{a.entityType}{a.entityId ? ` #${a.entityId}` : ""}</td>
                    <td className="hide-sm"><span className="truncate muted small" style={{ display: "block", maxWidth: 380 }}>{a.details ?? ""}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {audit.data && <div style={{ padding: "8px 14px" }}><Pagination page={page} pageSize={50} total={audit.data.totalCount} onPage={setPage} /></div>}
      <Dialog open={!!open} onClose={() => setOpen(null)} title="Audit entry" labelledBy="audit-title" wide actions={<Button onClick={() => setOpen(null)}>Close</Button>}>
        {open && (
          <dl className="props">
            <dt>When</dt><dd>{formatDateTime(open.occurredAt)}</dd>
            <dt>Who</dt><dd>{open.actorName ?? "System"}</dd>
            <dt>Action</dt><dd className="mono">{open.action}</dd>
            <dt>Record</dt><dd>{open.entityType} {open.entityId}</dd>
            <dt>IP address</dt><dd>{open.ipAddress ?? "—"}</dd>
            <dt>Details</dt><dd><pre className="pre-wrap small" style={{ margin: 0, fontFamily: "var(--font-mono)" }}>{prettyJson(open.details)}</pre></dd>
          </dl>
        )}
      </Dialog>
    </Panel>
  );
}

function prettyJson(s: string | null) {
  if (!s) return "—";
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}
