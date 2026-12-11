import { ArrowUpCircle, CheckCircle2, Copy, GitMerge, Link2, Network, PauseCircle, Plus, Sparkles, TriangleAlert, Unlink, UserCheck, X } from "lucide-react";
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router";
import { api, ApiError, displayMessage } from "../api/api";
import type { Approval, AssignmentSuggestion, DuplicateCandidate, IncidentBrief, ServiceRequestInfo, TicketDetail, TicketPriority, TicketRef } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useToast } from "../components/feedback";
import { Banner, Button, EmptyState, Field, Input, Panel, RelTime, Select, SlaTimer, StatusBadge, TextArea } from "../components/ui";
import { formatDateTime } from "../lib/format";
import { useAsync } from "../lib/hooks";

type Apply = (t: TicketDetail, message?: string) => void;
const num = (text: string) => Number((/\d{3,9}/.exec(text) ?? [""])[0]) || 0;

// ---------------- Related / parent / child / merged ----------------
export function RelationsPanel({ t, onChange }: { t: TicketDetail; onChange: Apply }) {
  const toast = useToast();
  const x = t.extras;
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"related" | "parent" | "child">("related");
  const run = async (fn: () => Promise<TicketDetail>, msg: string) => {
    try { onChange(await fn(), msg); setText(""); } catch (e) { toast.error(displayMessage(e)); }
  };
  const add = () => {
    const n = num(text);
    if (!n) return;
    if (mode === "related") void run(() => api().link(t.number, n), `Linked to BW-${n}.`);
    else if (mode === "parent") void run(() => api().setParent(t.number, n), `Now a child of BW-${n}.`);
    else void run(async () => { await api().setParent(n, t.number); return api().getTicket(t.number); }, `BW-${n} is now a child of this ticket.`);
  };
  const Ref = ({ r, action }: { r: TicketRef; action?: React.ReactNode }) => (
    <li><Link to={`/desk/tickets/${r.number}`} className="truncate grow"><span className="ticket-id">{r.displayNumber}</span> {r.subject}</Link>
      <StatusBadge status={r.status} label={r.statusLabel} />{action}</li>
  );
  const empty = !x.related.length && !x.parent && !x.children.length && !x.mergedFrom.length && !x.mergedInto;
  return (
    <Panel title="Related tickets" id="relations">
      <div className="stack">
        {empty && <p className="muted small">No linked tickets. Link tickets about the same problem, or group them under a parent.</p>}
        {x.mergedInto && <ul className="ref-list" aria-label="Merged into"><span className="muted xsmall">Merged into</span><Ref r={x.mergedInto} /></ul>}
        {x.parent && (
          <ul className="ref-list" aria-label="Parent ticket"><span className="muted xsmall">Parent</span>
            <Ref r={x.parent} action={<Button size="sm" variant="ghost" icon={<Unlink />} aria-label="Detach from parent" onClick={() => void run(() => api().setParent(t.number, null), "Detached from its parent.")} />} />
          </ul>
        )}
        {x.children.length > 0 && <ul className="ref-list" aria-label="Child tickets"><span className="muted xsmall">Children ({x.children.length})</span>{x.children.map((r) => <Ref key={r.number} r={r} />)}</ul>}
        {x.related.length > 0 && (
          <ul className="ref-list" aria-label="Related tickets"><span className="muted xsmall">Related</span>
            {x.related.map((r) => <Ref key={r.number} r={r} action={<Button size="sm" variant="ghost" icon={<Unlink />} aria-label={`Unlink ${r.displayNumber}`}
              onClick={() => void run(() => api().unlink(t.number, r.number), `Unlinked ${r.displayNumber}.`)} />} />)}
          </ul>
        )}
        {x.mergedFrom.length > 0 && <ul className="ref-list" aria-label="Merged into this ticket"><span className="muted xsmall">Merged into this ticket</span>{x.mergedFrom.map((r) => <Ref key={r.number} r={r} />)}</ul>}
        {t.status !== "Closed" && (
          <div className="row" style={{ gap: 6 }}>
            <Select className="select-sm" aria-label="Link type" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} style={{ width: 110 }}>
              <option value="related">Related</option><option value="parent">Parent</option><option value="child">Child</option>
            </Select>
            <Input className="input-sm" aria-label="Ticket number to link" placeholder="BW-1047" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
            <Button size="sm" icon={<Link2 />} disabled={!num(text)} onClick={add}>Link</Button>
          </div>
        )}
        <p className="muted xsmall">IT only. Employees never see links to other people's tickets.</p>
      </div>
    </Panel>
  );
}

// ---------------- Tags ----------------
export function TagsPanel({ t, onChange }: { t: TicketDetail; onChange: Apply }) {
  const toast = useToast();
  const all = useAsync(() => api().allTags(), []);
  const [text, setText] = useState("");
  const save = async (tags: string[]) => {
    try { onChange(await api().setTags(t.number, tags)); } catch (e) { toast.error(displayMessage(e)); }
  };
  const add = () => {
    const v = text.trim().toLowerCase();
    if (!v || t.extras.tags.includes(v)) { setText(""); return; }
    void save([...t.extras.tags, v]); setText("");
  };
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); }
    if (e.key === "Backspace" && !text && t.extras.tags.length) void save(t.extras.tags.slice(0, -1));
  };
  return (
    <Panel title="Tags" id="tags" actions={<span className="muted xsmall">IT only</span>}>
      <div className="tag-input" data-testid="tags">
        {t.extras.tags.map((x) => (
          <span key={x} className="tag"><Link to={`/desk/tickets?view=all&tag=${encodeURIComponent(x)}`}>{x}</Link>
            <button type="button" aria-label={`Remove tag ${x}`} onClick={() => void save(t.extras.tags.filter((y) => y !== x))}><X size={11} /></button></span>
        ))}
        <input aria-label="Add tag" list="tag-options" placeholder={t.extras.tags.length ? "" : "Add a tag…"} value={text} maxLength={30}
          onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={() => text.trim() && add()} />
        <datalist id="tag-options">{all.data?.filter((x) => !t.extras.tags.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
      </div>
    </Panel>
  );
}

// ---------------- Watchers ----------------
export function WatchersPanel({ t, onChange }: { t: TicketDetail; onChange: Apply }) {
  const toast = useToast();
  const techs = useAsync(() => api().technicians(), []);
  const [who, setWho] = useState("");
  const set = async (id: number, on: boolean) => {
    try { onChange(await api().watch(t.number, id, on)); setWho(""); } catch (e) { toast.error(displayMessage(e)); }
  };
  const others = techs.data?.filter((p) => !t.extras.watchers.some((w) => w.id === p.id)) ?? [];
  return (
    <Panel title={`Watchers (${t.extras.watchers.length})`} id="watchers">
      <div className="stack-sm">
        {t.extras.watchers.length === 0 ? <p className="muted small">Nobody is watching this ticket.</p> : (
          <ul className="ref-list">{t.extras.watchers.map((w) => (
            <li key={w.id}><span className="grow">{w.name}</span>
              <Button size="sm" variant="ghost" icon={<X />} aria-label={`Stop ${w.name} watching`} onClick={() => void set(w.id, false)} /></li>
          ))}</ul>
        )}
        <div className="row" style={{ gap: 6 }}>
          <Select className="select-sm" aria-label="Add a watcher" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Add a watcher…</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button size="sm" icon={<Plus />} disabled={!who} onClick={() => void set(Number(who), true)}>Add</Button>
        </div>
      </div>
    </Panel>
  );
}

// ---------------- SLA ----------------
const EVENT_LABEL: Record<string, string> = { Warning: "Warning", Breached: "Target missed", Escalated: "Escalated (rule)", Paused: "Clock paused", Resumed: "Clock resumed", ManualEscalation: "Escalated" };
export function SlaPanel({ t, now }: { t: TicketDetail; now: number }) {
  const s = t.extras.sla;
  const closed = t.status === "Closed";
  return (
    <Panel title="SLA" id="sla" actions={<span className="muted xsmall" title="How the clock runs for this ticket's priority">{s.calendarMode === "BusinessHours" ? "Business hours" : "24/7"}</span>}>
      <div className="stack">
        {s.isPaused && <span className="badge badge-neutral"><PauseCircle aria-hidden />Clock paused{s.pausedAt && <> since <RelTime iso={s.pausedAt} now={now} /></>}</span>}
        {s.escalationLevel > 0 && <span className="badge badge-danger"><ArrowUpCircle aria-hidden />Escalation level {s.escalationLevel}</span>}
        <div>
          <div className="muted xsmall">First response</div>
          {t.firstResponseAt ? <span className="sla sla-ok"><CheckCircle2 size={15} aria-hidden />Responded {formatDateTime(t.firstResponseAt)}</span>
            : <SlaTimer due={t.firstResponseDueAt} start={t.createdAt} now={now} paused={s.isPaused} stopped={!["Open", "InProgress", "WaitingOnRequester"].includes(t.status)} />}
        </div>
        <div>
          <div className="muted xsmall">Resolution</div>
          {t.resolvedAt ? <span className="sla sla-ok"><CheckCircle2 size={15} aria-hidden />Resolved {formatDateTime(t.resolvedAt)}</span>
            : <SlaTimer due={t.resolutionDueAt} start={t.createdAt} now={now} bar paused={s.isPaused} stopped={closed} />}
        </div>
        {s.events.length > 0 && (
          <details>
            <summary className="small">SLA history ({s.events.length})</summary>
            <ol className="timeline" style={{ marginTop: 8 }}>
              {s.events.map((e) => (
                <li key={e.id} className={e.kind === "Breached" || e.kind === "Escalated" || e.kind === "ManualEscalation" ? "t-brand" : undefined}>
                  <span className="dot" aria-hidden />
                  <div><div className="small">{EVENT_LABEL[e.kind] ?? e.kind}{e.target && ` · ${e.target === "FirstResponse" ? "first response" : "resolution"}`}</div>
                    {e.detail && <div className="muted xsmall">{e.detail}</div>}
                    <div className="when"><RelTime iso={e.occurredAt} now={now} /></div></div>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </Panel>
  );
}

// ---------------- Assignment suggestions ----------------
export function Suggestions({ t, onAssign }: { t: TicketDetail; onAssign: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const list = useAsync(() => (open ? api().suggestions(t.number) : Promise.resolve([] as AssignmentSuggestion[])), [open, t.number]);
  if (t.status === "Closed") return null;
  if (!open) return <Button size="sm" variant="ghost" icon={<Sparkles />} onClick={() => setOpen(true)}>Suggest a technician</Button>;
  return (
    <div className="stack-sm" aria-label="Assignment suggestions" role="region">
      <div className="spread"><span className="muted xsmall">Suggestions (nothing is assigned automatically)</span>
        <Button size="sm" variant="ghost" icon={<X />} aria-label="Hide suggestions" onClick={() => setOpen(false)} /></div>
      {list.loading && !list.data?.length ? <span className="muted small">Working it out…</span> : list.data?.slice(0, 4).map((s, i) => (
        <div key={s.technician.id} className="suggest-row" data-testid="suggestion">
          <span className={`avail avail-${s.availability}`} title={s.availability} />
          <span className="grow" style={{ minWidth: 0 }}>
            <strong>{s.technician.name}</strong>{i === 0 && <span className="badge badge-success" style={{ marginLeft: 6 }}>Best fit</span>}
            <span className="muted xsmall" style={{ display: "block" }}>{s.reasons.join(" · ")}</span>
          </span>
          {t.assignee?.id !== s.technician.id && <Button size="sm" icon={<UserCheck />} aria-label={`Give to ${s.technician.name}`} onClick={() => onAssign(s.technician.id)}>Give</Button>}
        </div>
      ))}
    </div>
  );
}

// ---------------- Possible duplicates ----------------
export function DuplicatesPanel({ t, onMerge }: { t: TicketDetail; onMerge: (n: number) => void }) {
  const dups = useAsync(() => (t.status === "Closed" ? Promise.resolve([] as DuplicateCandidate[])
    : api().duplicates({ subject: t.subject, description: t.description, categoryId: t.categoryId, locationId: t.locationId, computerNameOrAssetTag: t.computerNameOrAssetTag ?? undefined, excludeNumber: t.number })),
  [t.number]);
  const list = (dups.data ?? []).filter((d) => !t.extras.related.some((r) => r.number === d.number) && !t.extras.mergedFrom.some((r) => r.number === d.number));
  if (!list.length) return null;
  return (
    <Panel title={<span className="row"><Copy size={16} aria-hidden />Possible duplicates</span>} id="dups" actions={<span className="muted xsmall">Suggestions only</span>}>
      <ul className="ref-list">
        {list.map((d) => (
          <li key={`${d.kind}-${d.number}`}>
            <Link to={d.kind === "Incident" ? `/desk/incidents/${d.number}` : `/desk/tickets/${d.number}`} className="grow truncate">
              <span className="ticket-id">{d.displayNumber}</span> {d.title}</Link>
            <span className="muted xsmall nowrap">{d.requester ?? d.statusLabel}</span>
            {d.kind === "Ticket" && t.status !== "Closed" && <Button size="sm" variant="ghost" icon={<GitMerge />} aria-label={`Merge into ${d.displayNumber}`} onClick={() => onMerge(d.number)} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------- Merge ----------------
export function MergeDialog({ open, onClose, t, initialTarget, onDone }: { open: boolean; onClose: () => void; t: TicketDetail; initialTarget?: number; onDone: Apply }) {
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const n = num(target);
  const preview = useAsync(() => (open && n ? api().getTicket(n) : Promise.resolve(null)), [open, n]);
  useEffect(() => { if (open) { setTarget(initialTarget ? `BW-${initialTarget}` : ""); setNote(""); setConfirmed(false); setNeedsConfirm(false); setError(undefined); } }, [open, initialTarget]);
  const other = preview.data;
  const differentRequester = !!other && other.requester.id !== t.requester.id;
  const submit = async () => {
    setBusy(true); setError(undefined);
    try {
      await api().merge(t.number, { targetNumber: n, confirmDifferentRequesters: confirmed, note: note.trim() || undefined });
      onDone(await api().getTicket(t.number), `${t.displayNumber} merged into BW-${n}.`);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.isConflict) setNeedsConfirm(true);
      setError(displayMessage(e));
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Merge ${t.displayNumber} into another ticket`} labelledBy="merge-title" wide
      actions={<><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<GitMerge />} busy={busy} disabled={!n || !other || ((differentRequester || needsConfirm) && !confirmed)} onClick={() => void submit()}>Merge tickets</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <p>This ticket is closed and points to the ticket you keep. Both keep their full history. Nothing is deleted.</p>
        <Field label="Keep this ticket" hint="The ticket that stays open.">
          {(id, d) => <Input id={id} aria-describedby={d} value={target} placeholder="BW-1047" autoFocus onChange={(e) => setTarget(e.target.value)} />}
        </Field>
        {other && (
          <div className="panel" style={{ padding: "8px 12px" }}>
            <strong><span className="ticket-id">{other.displayNumber}</span> {other.subject}</strong>
            <div className="muted xsmall">{other.requester.name} · {other.statusLabel} · {other.assignee?.name ?? "Unassigned"}</div>
          </div>
        )}
        {preview.error ? <span className="field-error">No ticket with that number.</span> : null}
        {(differentRequester || needsConfirm) && (
          <Banner kind="warn" title="These tickets are from different people.">
            {t.requester.name} keeps their own ticket record, which is closed with a neutral message. They won't see {other?.requester.name ?? "the other person"}'s
            ticket, name or number. Only IT sees the link.
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I understand, merge anyway</label>
          </Banner>
        )}
        <Field label="Note for IT" optional>{(id) => <TextArea id={id} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}

// ---------------- Escalate ----------------
export function EscalateDialog({ open, onClose, t, onDone }: { open: boolean; onClose: () => void; t: TicketDetail; onDone: Apply }) {
  const { lookups } = useSession();
  const [reason, setReason] = useState("");
  const [raise, setRaise] = useState<TicketPriority | "">("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(""); setRaise(""); setError(undefined); } }, [open]);
  const submit = async () => {
    if (reason.trim().length < 3) { setError("Say why it's being escalated."); return; }
    setBusy(true);
    try { onDone(await api().escalate(t.number, reason.trim(), raise || null), `${t.displayNumber} escalated. Administrators were notified in the help desk.`); onClose(); }
    catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Escalate ${t.displayNumber}`} labelledBy="escalate-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<ArrowUpCircle />} busy={busy} onClick={() => void submit()}>Escalate</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <p className="small">Raises the escalation level, records it in the SLA history, and alerts administrators in the help desk. The requester isn't told.</p>
        <Field label="Reason">{(id) => <TextArea id={id} rows={3} maxLength={1000} value={reason} autoFocus onChange={(e) => setReason(e.target.value)} />}</Field>
        <Field label="Also raise the priority to" optional>
          {(id) => (
            <Select id={id} value={raise} onChange={(e) => setRaise(e.target.value as TicketPriority | "")}>
              <option value="">Keep {t.priorityLabel}</option>
              {lookups?.priorities.filter((p) => p.value < t.priority).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Select>
          )}
        </Field>
      </div>
    </Dialog>
  );
}

// ---------------- Incident link ----------------
export function IncidentStrip({ i, staff }: { i: IncidentBrief; staff: boolean }) {
  const active = !["Resolved", "Closed"].includes(i.status);
  return (
    <div className={["incident-strip", !i.isMajor && "minor"].filter(Boolean).join(" ")} role="status" data-testid="incident-strip">
      <TriangleAlert size={20} style={{ color: i.isMajor ? "var(--brand)" : "var(--warning)", flex: "none" }} aria-hidden />
      <div className="grow stack-sm">
        <div>
          <strong>{active ? "Part of a known problem IT is working on" : "Linked to a resolved problem"}</strong>
          {staff ? <> · <Link to={`/desk/incidents/${i.number}`}>{i.displayNumber}</Link></> : null} · <span className={`status-pill inc-${i.status}`}>{i.statusLabel}</span>
        </div>
        <div className="small">{i.title}</div>
        {i.estimatedRestorationAt && active && <div className="small">Expected back by <strong>{formatDateTime(i.estimatedRestorationAt)}</strong></div>}
        {i.publicUpdates.length > 0 && (
          <ul className="ref-list" aria-label="Updates from IT">
            {i.publicUpdates.slice(0, 3).map((u, k) => <li key={k} className="small" style={{ display: "block" }}><span className="muted xsmall">{formatDateTime(u.createdAt)}</span> · {u.body}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

export function LinkIncidentDialog({ open, onClose, t, onDone, onDeclare }: { open: boolean; onClose: () => void; t: TicketDetail; onDone: () => void; onDeclare: () => void }) {
  const toast = useToast();
  const list = useAsync(() => (open ? api().incidents({ status: "active" }) : Promise.resolve(null)), [open]);
  const link = async (n: number) => {
    try { await api().incidentTickets(n, [t.number], true); toast.success(`${t.displayNumber} linked to INC-${n}.`); onDone(); onClose(); }
    catch (e) { toast.error(displayMessage(e)); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Link to an incident" labelledBy="link-inc-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<TriangleAlert />} onClick={() => { onClose(); onDeclare(); }}>Declare a new incident</Button></>}>
      {!list.data ? <span className="muted">Loading…</span> : list.data.items.length === 0 ? <EmptyState title="No active incidents">Declare one if this ticket is part of a wider outage.</EmptyState> : (
        <ul className="ref-list">
          {list.data.items.map((i) => (
            <li key={i.number}><span className="grow truncate"><span className="ticket-id">{i.displayNumber}</span> {i.title}</span>
              <span className="muted xsmall">{i.linkedTickets} tickets</span><Button size="sm" icon={<Network />} onClick={() => void link(i.number)}>Link</Button></li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

// ---------------- Service request: answers and approvals ----------------
export function RequestPanel({ r }: { r: ServiceRequestInfo }) {
  return (
    <Panel title={`Request: ${r.typeName}`} id="request">
      <div className="stack">
        <dl className="props">
          {r.answers.map((a) => <span key={a.key} style={{ display: "contents" }}><dt>{a.label}</dt><dd className="pre-wrap">{a.value === "true" ? "Yes" : a.value ?? <span className="muted">—</span>}</dd></span>)}
        </dl>
        {r.fulfilmentNote && <p className="muted xsmall">{r.fulfilmentNote}</p>}
      </div>
    </Panel>
  );
}

const DECISION: Record<Approval["decision"], { cls: string; label: string }> = {
  Waiting: { cls: "", label: "Not started" }, Pending: { cls: "pending", label: "Waiting for decision" }, Approved: { cls: "approved", label: "Approved" },
  Rejected: { cls: "rejected", label: "Rejected" }, Cancelled: { cls: "", label: "Not needed" },
};
export function ApprovalsPanel({ r, now, onDecide }: { r: ServiceRequestInfo; now: number; onDecide?: (a: Approval) => void }) {
  if (!r.approvals.length) return null;
  const state = { None: "", Pending: "Waiting for approval", Approved: "Approved", Rejected: "Not approved" }[r.approvalState];
  return (
    <Panel title="Approvals" id="approvals" actions={<span className={`badge ${r.approvalState === "Approved" ? "badge-success" : r.approvalState === "Rejected" ? "badge-danger" : "badge-neutral"}`}>{state}</span>}>
      <ol className="stage-list" aria-label="Approval stages">
        {r.approvals.map((a) => (
          <li key={a.id} className={`stage ${DECISION[a.decision].cls}`}>
            <span className="stage-num" aria-hidden>{a.stageOrder}</span>
            <div>
              <div><strong>{a.stageName}</strong> · {a.approver.name}</div>
              <div className="muted xsmall">{DECISION[a.decision].label}{a.decidedAt && <> · <RelTime iso={a.decidedAt} now={now} /></>}</div>
              {a.comment && <div className="small">“{a.comment}”</div>}
              {a.canDecide && onDecide && <Button size="sm" variant="primary" style={{ marginTop: 6 }} onClick={() => onDecide(a)}>Review and decide</Button>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
