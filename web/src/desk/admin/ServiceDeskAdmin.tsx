import { AlertTriangle, CalendarDays, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { api, displayMessage } from "../../api/api";
import type {
  ApproverKind, CatalogField, EscalationRule, EscalationRuleInput, EscalationTrigger, PersonSearch, ReplyTemplate, RequestTypeAdmin,
  Schedule, ScheduleDay, TicketPriority, TicketTemplate, TicketTemplateInput,
} from "../../api/types";
import { useSession } from "../../auth/session";
import { Dialog, useConfirm, useToast } from "../../components/feedback";
import { Banner, Button, EmptyState, ErrorState, Field, Input, Panel, PriorityBadge, Select, SkeletonRows, TextArea } from "../../components/ui";
import { useAsync, useDebounced, type AsyncState } from "../../lib/hooks";

/** Every policy on these screens ships as a demonstration default. Nothing here is a confirmed Birchwood Foods policy. */
export function DemoDefaults({ what }: { what: string }) {
  return (
    <Banner kind="warn" icon={<AlertTriangle aria-hidden />} title="Demonstration defaults.">
      The {what} shown here are examples for testing, not confirmed Birchwood Foods policy. IT management should review and change them before go-live.
    </Banner>
  );
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayName = (d: string | number): string => (typeof d === "number" ? DAYS[d] ?? "" : d);
const toHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromHm = (s: string) => { const [h, m] = s.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

// ---------------- Business hours, holidays, location schedules ----------------
export function CalendarsAdmin() {
  const { lookups } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const schedules = useAsync(() => api().adminSchedules(), []);
  const [editing, setEditing] = useState<Schedule | "new" | null>(null);
  const [holiday, setHoliday] = useState<Record<number, { date: string; name: string }>>({});

  const addHoliday = async (s: Schedule) => {
    const h = holiday[s.id];
    if (!h?.date || !h.name.trim()) { toast.error("Enter a date and a name for the holiday."); return; }
    try { await api().adminAddHoliday(s.id, h.date, h.name.trim()); setHoliday({ ...holiday, [s.id]: { date: "", name: "" } }); toast.success("Holiday added."); await schedules.reload(); }
    catch (e) { toast.error(displayMessage(e)); }
  };

  if (schedules.initialLoading) return <div className="panel"><SkeletonRows rows={3} cols={4} /></div>;
  if (schedules.error) return <div className="panel"><ErrorState error={schedules.error} onRetry={schedules.reload} /></div>;
  const list = schedules.data!;
  const scheduleFor = (locId: number) => list.find((s) => s.locations.some((l) => l.id === locId));

  return (
    <div className="stack-lg">
      <DemoDefaults what="business hours and holidays" />
      <p className="text-2 small">Business-hours SLA policies only count time inside these hours. Policies set to <strong>Continuous</strong> (by default P1 and P2) count every minute, nights and weekends included, so critical production incidents are always tracked.</p>
      {list.map((s) => (
        <Panel key={s.id} title={s.name} id={`schedule-${s.id}`}
          actions={<><span className="muted xsmall">{s.timeZone}</span>{s.isDefault && <span className="badge badge-neutral">Default</span>}
            <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(s)}>Edit</Button></>}>
          <div className="two-col" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
            <div>
              <h3 className="small" style={{ marginBottom: 6 }}>Working hours</h3>
              {s.days.length === 0 ? <p className="muted small">No working days.</p> : (
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {[...s.days].sort((a, b) => DAYS.indexOf(dayName(a.dayOfWeek)) - DAYS.indexOf(dayName(b.dayOfWeek)))
                    .map((d, i) => <li key={i}>{dayName(d.dayOfWeek)}: {toHm(d.startMinute)}–{toHm(d.endMinute)}</li>)}
                </ul>
              )}
              <p className="xsmall muted" style={{ marginTop: 8 }}>Used by: {s.locations.length ? s.locations.map((l) => l.name).join(", ") : s.isDefault ? "every site without its own schedule" : "no sites"}</p>
            </div>
            <div>
              <h3 className="small" style={{ marginBottom: 6 }}>Holidays</h3>
              {s.holidays.length === 0 ? <p className="muted small">None.</p> : (
                <ul className="ref-list">
                  {s.holidays.map((h) => (
                    <li key={h.id} className="row small">
                      <CalendarDays size={14} aria-hidden /><span className="grow">{h.date} · {h.name}</span>
                      <Button size="sm" variant="ghost" icon={<Trash2 />} aria-label={`Remove holiday ${h.name}`} onClick={async () => {
                        if (!(await confirm({ title: "Remove holiday?", body: `${h.name} (${h.date}) will count as a normal day.`, confirmLabel: "Remove", danger: true }))) return;
                        try { await api().adminDeleteHoliday(h.id); toast.success("Holiday removed."); await schedules.reload(); } catch (e) { toast.error(displayMessage(e)); }
                      }} />
                    </li>
                  ))}
                </ul>
              )}
              <div className="row-wrap" style={{ marginTop: 8 }}>
                <Input type="date" aria-label={`Holiday date for ${s.name}`} value={holiday[s.id]?.date ?? ""} onChange={(e) => setHoliday({ ...holiday, [s.id]: { name: holiday[s.id]?.name ?? "", date: e.target.value } })} style={{ width: 160 }} />
                <Input aria-label={`Holiday name for ${s.name}`} placeholder="Holiday name" maxLength={100} value={holiday[s.id]?.name ?? ""} onChange={(e) => setHoliday({ ...holiday, [s.id]: { date: holiday[s.id]?.date ?? "", name: e.target.value } })} style={{ width: 180 }} />
                <Button size="sm" icon={<Plus />} onClick={() => void addHoliday(s)}>Add holiday</Button>
              </div>
            </div>
          </div>
        </Panel>
      ))}
      <div><Button icon={<Plus />} onClick={() => setEditing("new")}>Add schedule</Button></div>

      <Panel flush title="Schedule per site">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Location</th><th>Business hours</th></tr></thead>
            <tbody>
              {lookups?.locations.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  <td>
                    <Select className="select-sm" aria-label={`Schedule for ${l.name}`} value={scheduleFor(l.id)?.id ?? ""} onChange={async (e) => {
                      try { await api().adminSetLocationSchedule(l.id, e.target.value ? Number(e.target.value) : null); toast.success(`${l.name} schedule saved.`); await schedules.reload(); }
                      catch (err) { toast.error(displayMessage(err)); }
                    }}>
                      <option value="">Default schedule</option>
                      {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <ScheduleDialog schedule={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await schedules.reload(); }} />
    </div>
  );
}

function ScheduleDialog({ schedule, onClose, onSaved }: { schedule: Schedule | "new" | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  type Row = { on: boolean; start: string; end: string };
  const blank = () => DAYS.map((_, i) => ({ on: i >= 1 && i <= 5, start: "07:00", end: "17:00" }));
  const [f, setF] = useState({ name: "", timeZone: "America/Chicago", isDefault: false, rows: blank() as Row[] });
  const [loaded, setLoaded] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (schedule !== loaded) {
    setLoaded(schedule); setError(undefined);
    if (schedule && schedule !== "new") {
      const rows = DAYS.map((d) => { const x = schedule.days.find((y) => dayName(y.dayOfWeek) === d); return x ? { on: true, start: toHm(x.startMinute), end: toHm(x.endMinute) } : { on: false, start: "07:00", end: "17:00" }; });
      setF({ name: schedule.name, timeZone: schedule.timeZone, isDefault: schedule.isDefault, rows });
    } else setF({ name: "", timeZone: "America/Chicago", isDefault: false, rows: blank() });
  }
  const save = async () => {
    const days: ScheduleDay[] = f.rows.flatMap((r, i) => (r.on ? [{ dayOfWeek: DAYS[i]!, startMinute: fromHm(r.start), endMinute: fromHm(r.end) }] : []));
    if (!f.name.trim()) { setError("Enter a name."); return; }
    if (days.some((d) => d.endMinute <= d.startMinute)) { setError("Each working day must end after it starts."); return; }
    setBusy(true);
    try { await api().adminSaveSchedule(schedule && schedule !== "new" ? schedule.id : null, { name: f.name.trim(), timeZone: f.timeZone.trim(), isDefault: f.isDefault, days }); toast.success("Schedule saved."); await onSaved(); }
    catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={schedule !== null} onClose={onClose} title={schedule === "new" ? "Add schedule" : "Edit schedule"} labelledBy="sched-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <div className="form-grid">
          <Field label="Schedule name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Time zone" hint="IANA name, e.g. America/Chicago">{(id, d) => <Input id={id} aria-describedby={d} maxLength={64} value={f.timeZone} onChange={(e) => setF({ ...f, timeZone: e.target.value })} />}</Field>
        </div>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Working hours</legend>
          {f.rows.map((r, i) => (
            <div key={DAYS[i]} className="row-wrap">
              <label className="check" style={{ width: 130 }}><input type="checkbox" checked={r.on} onChange={(e) => setF({ ...f, rows: f.rows.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} />{DAYS[i]}</label>
              <Input type="time" aria-label={`${DAYS[i]} start`} disabled={!r.on} value={r.start} style={{ width: 120 }} onChange={(e) => setF({ ...f, rows: f.rows.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />
              <span className="muted">to</span>
              <Input type="time" aria-label={`${DAYS[i]} end`} disabled={!r.on} value={r.end} style={{ width: 120 }} onChange={(e) => setF({ ...f, rows: f.rows.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
            </div>
          ))}
        </fieldset>
        <label className="check"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} />Default for sites without their own schedule</label>
      </div>
    </Dialog>
  );
}

// ---------------- Escalation rules ----------------
const TRIGGERS: { value: EscalationTrigger; label: string; unit: string }[] = [
  { value: "UnassignedMinutes", label: "Still unassigned after", unit: "minutes" },
  { value: "FirstResponsePercent", label: "First-response time used reaches", unit: "%" },
  { value: "ResolutionPercent", label: "Resolution time used reaches", unit: "%" },
];
const triggerText = (r: EscalationRule) => { const t = TRIGGERS.find((x) => x.value === r.trigger)!; return `${t.label} ${r.threshold}${t.unit === "%" ? "%" : ` ${t.unit}`}`; };

export function EscalationAdmin() {
  const rules = useAsync(() => api().adminEscalationRules(), []);
  const [editing, setEditing] = useState<EscalationRule | "new" | null>(null);
  return (
    <div className="stack-lg">
      <DemoDefaults what="escalation rules" />
      <Panel flush title="Escalation rules" actions={<Button size="sm" icon={<Plus />} onClick={() => setEditing("new")}>Add rule</Button>}>
        {rules.initialLoading ? <SkeletonRows rows={3} cols={4} /> : rules.error ? <ErrorState error={rules.error} onRetry={rules.reload} /> :
          rules.data!.length === 0 ? <EmptyState title="No escalation rules">Tickets will still show SLA warnings, but nothing escalates automatically.</EmptyState> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Rule</th><th>Applies to</th><th>When</th><th className="hide-sm">Notify</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {rules.data!.map((r) => (
                    <tr key={r.id} data-testid={`rule-${r.id}`}>
                      <td><strong>{r.name}</strong></td>
                      <td>{r.priority ? <PriorityBadge priority={r.priority} /> : "Any priority"}</td>
                      <td className="small">{triggerText(r)}</td>
                      <td className="hide-sm small">{[r.notifyAssignee && "Assignee", r.notifyContact].filter(Boolean).join(", ") || "IT staff"}</td>
                      <td>{r.isActive ? <span className="badge badge-success">On</span> : <span className="badge badge-neutral">Off</span>}</td>
                      <td><Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(r)}>Edit</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        <div className="panel-footer muted small">Escalating raises the ticket's escalation level, records it in SLA history and sends in-app notifications. Email and Teams alerts stay off until Microsoft 365 is approved.</div>
      </Panel>
      <RuleDialog rule={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await rules.reload(); }} />
    </div>
  );
}

function RuleDialog({ rule, onClose, onSaved }: { rule: EscalationRule | "new" | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const { lookups } = useSession();
  const blank: EscalationRuleInput = { name: "", priority: null, trigger: "UnassignedMinutes", threshold: 30, notifyContact: null, notifyAssignee: true, isActive: true };
  const [f, setF] = useState<EscalationRuleInput>(blank);
  const [loaded, setLoaded] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (rule !== loaded) { setLoaded(rule); setError(undefined); if (rule && rule !== "new") { const { id: _id, ...rest } = rule; setF(rest); } else setF(blank); }
  const unit = TRIGGERS.find((t) => t.value === f.trigger)!.unit;
  const save = async () => {
    if (!f.name.trim()) { setError("Enter a name."); return; }
    if (f.threshold < 1 || (unit === "%" && f.threshold > 100)) { setError(unit === "%" ? "Use a percentage from 1 to 100." : "Use at least 1 minute."); return; }
    setBusy(true);
    try { await api().adminSaveEscalationRule(rule && rule !== "new" ? rule.id : null, { ...f, name: f.name.trim(), notifyContact: f.notifyContact?.trim() || null }); toast.success("Rule saved."); await onSaved(); }
    catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={rule !== null} onClose={onClose} title={rule === "new" ? "Add escalation rule" : "Edit escalation rule"} labelledBy="rule-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <Field label="Rule name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <div className="form-grid">
          <Field label="Ticket priority">{(id) => <Select id={id} value={f.priority ?? ""} onChange={(e) => setF({ ...f, priority: (e.target.value || null) as TicketPriority | null })}>
            <option value="">Any priority</option>{lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>}</Field>
          <Field label="Trigger">{(id) => <Select id={id} value={f.trigger} onChange={(e) => setF({ ...f, trigger: e.target.value as EscalationTrigger })}>
            {TRIGGERS.map((t) => <option key={t.value} value={t.value}>{t.label}…</option>)}</Select>}</Field>
          <Field label={`Threshold (${unit})`}>{(id) => <Input id={id} type="number" min={1} max={unit === "%" ? 100 : 100000} value={f.threshold} onChange={(e) => setF({ ...f, threshold: Number(e.target.value) })} />}</Field>
          <Field label="Also notify" optional hint="A role or shared mailbox name. No email is sent until approved.">{(id, d) => <Input id={id} aria-describedby={d} maxLength={200} value={f.notifyContact ?? ""} onChange={(e) => setF({ ...f, notifyContact: e.target.value })} />}</Field>
        </div>
        <label className="check"><input type="checkbox" checked={f.notifyAssignee} onChange={(e) => setF({ ...f, notifyAssignee: e.target.checked })} />Notify the assigned technician</label>
        <label className="check"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />Rule is on</label>
      </div>
    </Dialog>
  );
}

// ---------------- Service catalog request types and approval stages ----------------
const APPROVER_KINDS: { value: ApproverKind; label: string }[] = [
  { value: "Manager", label: "Requester's manager" }, { value: "SpecificUser", label: "A specific person" }, { value: "AnyAdministrator", label: "Any IT administrator" },
];

export function RequestTypesAdmin() {
  const types = useAsync(() => api().adminRequestTypes(), []);
  const [editing, setEditing] = useState<RequestTypeAdmin | null>(null);
  return (
    <div className="stack-lg">
      <DemoDefaults what="request types and approval steps" />
      <Banner kind="info">Approved requests become tickets for IT to carry out by hand. The help desk never changes accounts, groups, devices or mailboxes itself.</Banner>
      <Panel flush title="Service catalog">
        {types.initialLoading ? <SkeletonRows rows={6} cols={4} /> : types.error ? <ErrorState error={types.error} onRetry={types.reload} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Request</th><th className="hide-sm">Category</th><th>Approval</th><th className="hide-sm">Fields</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {types.data!.map((t) => (
                  <tr key={t.item.id} data-testid={`rt-${t.item.key}`}>
                    <td><strong>{t.item.name}</strong><div className="muted xsmall">{t.item.description}</div></td>
                    <td className="hide-sm">{t.item.category}</td>
                    <td className="small">{t.stages.length === 0 ? <span className="muted">None</span> : t.stages.map((s) => s.name).join(" → ")}</td>
                    <td className="hide-sm">{t.item.fields.length}</td>
                    <td>{t.item.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Hidden</span>}</td>
                    <td><Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(t)}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <RequestTypeDialog t={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await types.reload(); }} />
    </div>
  );
}

type StageForm = { name: string; approverKind: ApproverKind; approver: { id: number; name: string } | null };

function RequestTypeDialog({ t, onClose, onSaved }: { t: RequestTypeAdmin | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const { lookups } = useSession();
  const [f, setF] = useState<{ name: string; description: string; categoryId: number; isActive: boolean; fulfilmentNote: string; fields: CatalogField[]; stages: StageForm[] } | null>(null);
  const [loaded, setLoaded] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (t !== loaded) {
    setLoaded(t); setError(undefined);
    setF(t ? { name: t.item.name, description: t.item.description, categoryId: t.item.categoryId, isActive: t.item.isActive, fulfilmentNote: t.item.fulfilmentNote ?? "", fields: t.item.fields,
      stages: t.stages.map((s) => ({ name: s.name, approverKind: s.approverKind, approver: s.approverUser ? { id: s.approverUser.id, name: s.approverUser.name } : null })) } : null);
  }
  if (!t || !f) return <Dialog open={false} onClose={onClose} title=""><span /></Dialog>;
  const setStage = (i: number, s: Partial<StageForm>) => setF({ ...f, stages: f.stages.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  const save = async () => {
    if (!f.name.trim()) { setError("Enter a name."); return; }
    if (f.stages.some((s) => !s.name.trim())) { setError("Give every approval step a name."); return; }
    const fields = f.fields.map((x) => (x.options ? { ...x, options: x.options.map((o) => o.trim()).filter(Boolean) } : x));
    const empty = fields.find((x) => (x.type === "select" || x.type === "multi") && !x.options?.length);
    if (empty) { setError(`“${empty.label}” needs at least one choice.`); return; }
    if (f.stages.some((s) => s.approverKind === "SpecificUser" && !s.approver)) { setError("Choose the person for each 'specific person' step."); return; }
    setBusy(true);
    try {
      await api().adminSaveRequestType(t.item.id, {
        name: f.name.trim(), description: f.description.trim(), categoryId: f.categoryId, isActive: f.isActive, fulfilmentNote: f.fulfilmentNote.trim() || null, fields,
        stages: f.stages.map((s) => ({ name: s.name.trim(), approverKind: s.approverKind, approverUserId: s.approverKind === "SpecificUser" ? s.approver?.id ?? null : null })),
      });
      toast.success("Request type saved."); await onSaved();
    } catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={`Edit ${t.item.name}`} labelledBy="rt-title" wide
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <div className="form-grid">
          <Field label="Request name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Ticket category">{(id) => <Select id={id} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: Number(e.target.value) })}>
            {lookups?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        </div>
        <Field label="Description shown to employees">{(id) => <TextArea id={id} rows={2} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <Field label="Note for IT" optional hint="Shown to technicians on the ticket, e.g. a checklist.">{(id, d) => <TextArea id={id} aria-describedby={d} rows={2} maxLength={2000} value={f.fulfilmentNote} onChange={(e) => setF({ ...f, fulfilmentNote: e.target.value })} />}</Field>
        <div className="stack">
          <div>
            <h3 className="small" style={{ marginBottom: 4 }}>Form fields</h3>
            <p className="muted xsmall">{f.fields.map((x) => `${x.label}${x.required ? " *" : ""}`).join(" · ") || "None"}</p>
          </div>
          {f.fields.filter((x) => x.type === "select" || x.type === "multi").map((x) => (
            <Field key={x.key} label={`Choices for “${x.label}”`} hint={x.type === "multi" ? "One per line. Employees can tick several." : "One per line. Employees pick one."}>
              {(id, d) => <TextArea id={id} aria-describedby={d} rows={Math.min(8, Math.max(3, (x.options?.length ?? 0) + 1))} value={(x.options ?? []).join("\n")}
                onChange={(e) => setF({ ...f, fields: f.fields.map((y) => (y.key === x.key ? { ...y, options: e.target.value.split("\n") } : y)) })} />}
            </Field>
          ))}
        </div>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Approval steps (in order)</legend>
          {f.stages.length === 0 && <p className="muted small">No approval needed. The request goes straight to IT.</p>}
          <ol className="stage-list">
            {f.stages.map((s, i) => (
              <li key={i} className="stage">
                <div className="row-wrap">
                  <Input aria-label={`Step ${i + 1} name`} maxLength={100} value={s.name} onChange={(e) => setStage(i, { name: e.target.value })} style={{ width: 200 }} />
                  <Select className="select-sm" aria-label={`Step ${i + 1} approver`} value={s.approverKind} onChange={(e) => setStage(i, { approverKind: e.target.value as ApproverKind })}>
                    {APPROVER_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </Select>
                  {s.approverKind === "SpecificUser" && <PersonPicker label={`Step ${i + 1} person`} value={s.approver} onChange={(p) => setStage(i, { approver: p })} />}
                  <Button size="sm" variant="ghost" icon={<X />} aria-label={`Remove step ${i + 1}`} onClick={() => setF({ ...f, stages: f.stages.filter((_, j) => j !== i) })} />
                </div>
              </li>
            ))}
          </ol>
          {f.stages.length < 3 && <div><Button size="sm" icon={<Plus />} onClick={() => setF({ ...f, stages: [...f.stages, { name: "Manager approval", approverKind: "Manager", approver: null }] })}>Add approval step</Button></div>}
        </fieldset>
        <label className="check"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />Show in the employee catalog</label>
      </div>
    </Dialog>
  );
}

/** Search active people by name or email (IT staff only on the server). */
export function PersonPicker({ label, value, onChange }: { label: string; value: { id: number; name: string } | null; onChange: (p: { id: number; name: string } | null) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const results = useAsync(() => (dq.trim().length >= 2 ? api().people(dq.trim()) : Promise.resolve([] as PersonSearch[])), [dq]);
  if (value) return <span className="tag" style={{ height: 30 }}>{value.name}<button type="button" className="icon-toggle" aria-label={`Clear ${label}`} onClick={() => onChange(null)}><X size={12} /></button></span>;
  return (
    <span style={{ position: "relative" }}>
      <Input aria-label={label} placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
      {(results.data?.length ?? 0) > 0 && (
        <ul className="notif-panel" role="listbox" aria-label={`${label} results`} style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, width: 280, maxHeight: 220, overflowY: "auto", listStyle: "none", margin: 0, padding: 4 }}>
          {results.data!.map((p) => (
            <li key={p.id}><button type="button" role="option" aria-selected={false} className="list-item" style={{ width: "100%", textAlign: "left", border: 0, background: "none" }}
              onClick={() => { onChange({ id: p.id, name: p.name }); setQ(""); }}>
              <span className="grow"><strong className="small">{p.name}</strong><span className="muted xsmall" style={{ display: "block" }}>{p.email}{p.department ? ` · ${p.department}` : ""}</span></span>
            </button></li>
          ))}
        </ul>
      )}
    </span>
  );
}

// ---------------- Ticket templates and shared reply templates ----------------
export function TemplatesAdmin() {
  const tickets = useAsync(() => api().ticketTemplates(true), []);
  const replies = useAsync(() => api().replyTemplates(), []);
  const [editing, setEditing] = useState<TicketTemplate | "new" | null>(null);
  const [reply, setReply] = useState<ReplyTemplate | "new" | null>(null);
  return (
    <div className="stack-lg">
      <Panel flush title="Ticket templates" actions={<Button size="sm" icon={<Plus />} onClick={() => setEditing("new")}>Add template</Button>}>
        {tickets.initialLoading ? <SkeletonRows rows={3} cols={4} /> : tickets.error ? <ErrorState error={tickets.error} onRetry={tickets.reload} /> :
          tickets.data!.length === 0 ? <EmptyState title="No ticket templates" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Template</th><th className="hide-sm">Category</th><th>Priority</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {tickets.data!.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.name}</strong><div className="muted xsmall truncate">{t.subject}</div></td>
                      <td className="hide-sm">{t.category ?? "—"}</td>
                      <td>{t.priority ? <PriorityBadge priority={t.priority} /> : <span className="muted">From impact</span>}</td>
                      <td>{t.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Hidden</span>}</td>
                      <td><Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(t)}>Edit</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        <div className="panel-footer muted small">Technicians pick these when logging a ticket for an employee.</div>
      </Panel>
      <ReplyTemplatesPanel replies={replies} onEdit={setReply} admin />
      <TicketTemplateDialog t={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await tickets.reload(); }} />
      <ReplyTemplateDialog t={reply} canShare onClose={() => setReply(null)} onSaved={async () => { setReply(null); await replies.reload(); }} />
    </div>
  );
}

export function ReplyTemplatesPanel({ replies, onEdit, admin }: { replies: AsyncState<ReplyTemplate[]>; onEdit: (t: ReplyTemplate | "new") => void; admin?: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  return (
    <Panel flush title="Saved replies" actions={<Button size="sm" icon={<Plus />} onClick={() => onEdit("new")}>Add saved reply</Button>}>
      {replies.initialLoading ? <SkeletonRows rows={3} cols={3} /> : replies.error ? <ErrorState error={replies.error} onRetry={replies.reload} /> :
        replies.data!.length === 0 ? <EmptyState title="No saved replies">Save answers you send often, like printer driver steps.</EmptyState> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Type</th><th>Shared</th><th className="hide-sm">Used</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {replies.data!.map((t) => (
                  <tr key={t.id} data-testid={`reply-tpl-${t.id}`}>
                    <td><strong>{t.name}</strong><div className="muted xsmall truncate" style={{ maxWidth: 420 }}>{t.body}</div></td>
                    <td>{t.isInternal ? <span className="badge badge-internal">Internal note</span> : "Public reply"}</td>
                    <td>{t.isShared ? "Team" : "Just me"}</td>
                    <td className="hide-sm">{t.useCount}</td>
                    <td className="nowrap">
                      {(t.isMine || admin) && <>
                        <Button size="sm" variant="ghost" icon={<Pencil />} aria-label={`Edit ${t.name}`} onClick={() => onEdit(t)} />
                        <Button size="sm" variant="ghost" icon={<Trash2 />} aria-label={`Delete ${t.name}`} onClick={async () => {
                          if (!(await confirm({ title: "Delete saved reply?", body: `"${t.name}" will be removed${t.isShared ? " for everyone in IT" : ""}.`, confirmLabel: "Delete", danger: true }))) return;
                          try { await api().deleteReplyTemplate(t.id); toast.success("Saved reply deleted."); await replies.reload(); } catch (e) { toast.error(displayMessage(e)); }
                        }} />
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Panel>
  );
}

export function ReplyTemplateDialog({ t, canShare, onClose, onSaved }: { t: ReplyTemplate | "new" | null; canShare: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", body: "", isInternal: false, shared: false });
  const [loaded, setLoaded] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (t !== loaded) { setLoaded(t); setError(undefined); setF(t && t !== "new" ? { name: t.name, body: t.body, isInternal: t.isInternal, shared: t.isShared } : { name: "", body: "", isInternal: false, shared: false }); }
  const save = async () => {
    if (!f.name.trim() || !f.body.trim()) { setError("Enter a name and the reply text."); return; }
    setBusy(true);
    try { await api().saveReplyTemplate(t && t !== "new" ? t.id : null, { ...f, name: f.name.trim(), body: f.body.trim() }); toast.success("Saved reply saved."); await onSaved(); }
    catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={t !== null} onClose={onClose} title={t === "new" ? "Add saved reply" : "Edit saved reply"} labelledBy="reply-tpl-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <Field label="Name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Reply text">{(id, d) => <TextArea id={id} aria-describedby={d} rows={6} maxLength={8000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />}</Field>
        <label className="check"><input type="checkbox" checked={f.isInternal} onChange={(e) => setF({ ...f, isInternal: e.target.checked })} />This is an internal note (IT only)</label>
        {canShare && <label className="check"><input type="checkbox" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} />Share with all of IT</label>}
      </div>
    </Dialog>
  );
}

function TicketTemplateDialog({ t, onClose, onSaved }: { t: TicketTemplate | "new" | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const { lookups } = useSession();
  const blank: TicketTemplateInput = { name: "", subject: "", description: "", categoryId: null, businessImpact: null, priority: null, tags: null, isActive: true };
  const [f, setF] = useState<TicketTemplateInput>(blank);
  const [loaded, setLoaded] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (t !== loaded) { setLoaded(t); setError(undefined); if (t && t !== "new") { const { id: _i, category: _c, ...rest } = t; setF(rest); } else setF(blank); }
  const save = async () => {
    if (!f.name.trim() || !f.subject.trim()) { setError("Enter a name and a subject."); return; }
    setBusy(true);
    try { await api().adminSaveTicketTemplate(t && t !== "new" ? t.id : null, { ...f, name: f.name.trim(), subject: f.subject.trim() }); toast.success("Template saved."); await onSaved(); }
    catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={t !== null} onClose={onClose} title={t === "new" ? "Add ticket template" : "Edit ticket template"} labelledBy="tt-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>Save</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <Field label="Template name">{(id) => <Input id={id} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Ticket subject">{(id) => <Input id={id} maxLength={200} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />}</Field>
        <Field label="Ticket description">{(id) => <TextArea id={id} rows={4} maxLength={8000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <div className="form-grid">
          <Field label="Ticket category" optional>{(id) => <Select id={id} value={f.categoryId ?? ""} onChange={(e) => setF({ ...f, categoryId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Choose when logging</option>{lookups?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Field label="Starting priority" optional>{(id) => <Select id={id} value={f.priority ?? ""} onChange={(e) => setF({ ...f, priority: (e.target.value || null) as TicketPriority | null })}>
            <option value="">From business impact</option>{lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>}</Field>
          <Field label="Tags" optional hint="Comma separated">{(id, d) => <Input id={id} aria-describedby={d} maxLength={200} value={f.tags ?? ""} onChange={(e) => setF({ ...f, tags: e.target.value || null })} />}</Field>
        </div>
        <label className="check"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />Available to technicians</label>
      </div>
    </Dialog>
  );
}

// ---------------- Automation settings ----------------
export function AutomationAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const s = useAsync(() => api().adminAppSettings(), []);
  if (s.initialLoading) return <div className="panel"><SkeletonRows rows={2} cols={2} /></div>;
  if (s.error) return <div className="panel"><ErrorState error={s.error} onRetry={s.reload} /></div>;
  const on = s.data!.autoAssign;
  return (
    <div className="stack-lg">
      <Panel title="Automatic assignment" id="auto-assign">
        <div className="stack">
          <p className="small text-2">When this is <strong>off</strong> (the default), the help desk only <em>suggests</em> a technician on each ticket, based on open workload, availability, site and category skills. A person always decides.</p>
          <p className="small text-2">When it's <strong>on</strong>, new tickets go straight to the top suggestion. Technicians marked Away or Offline are never picked.</p>
          <label className="check">
            <input type="checkbox" data-testid="auto-assign" checked={on} onChange={async (e) => {
              const next = e.target.checked;
              if (next && !(await confirm({ title: "Turn on automatic assignment?", body: "New tickets will be assigned without a person choosing. You can turn this off at any time.", confirmLabel: "Turn on" }))) return;
              try { await api().adminSaveAppSettings({ autoAssign: next }); toast.success(next ? "Automatic assignment is on." : "Automatic assignment is off."); await s.reload(); }
              catch (err) { toast.error(displayMessage(err)); }
            }} />
            Assign new tickets automatically
          </label>
          {on && <Banner kind="warn">Automatic assignment is on. Every change to this setting is in the audit log.</Banner>}
        </div>
      </Panel>
      <Panel title="Integrations" id="integrations">
        <p className="small text-2">Email, Microsoft Teams, the shared IT mailbox, Active Directory and Intune are all <strong>off</strong>. They need company approval and configuration on the server; they can't be turned on from this screen.</p>
      </Panel>
    </div>
  );
}
