import { CheckCircle2, ChevronLeft, Factory, Monitor, RefreshCw, RotateCcw, Save, UserCheck, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError, displayMessage } from "../api/api";
import type { TicketDetail, TicketPriority, TicketStatus, UpdateTicket } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useToast } from "../components/feedback";
import {
  Banner, Button, ErrorState, Field, Input, Panel, PriorityBadge, RelTime, Select, Skeleton, SlaTimer, StatusBadge, TextArea,
} from "../components/ui";
import { formatDateTime } from "../lib/format";
import { useAsync, useDocumentTitle, useNow } from "../lib/hooks";
import { ActivityTimeline, AttachmentList, Composer, Conversation, FilePicker, uploadAll } from "../tickets/parts";
import { useDashboard } from "./DeskLayout";

/** Allowed next statuses for IT (mirrors TicketWorkflow on the server, which has the final say). */
const NEXT: Record<TicketStatus, TicketStatus[]> = {
  Open: ["InProgress", "WaitingOnRequester", "Resolved", "Closed"],
  InProgress: ["Open", "WaitingOnRequester", "Resolved", "Closed"],
  WaitingOnRequester: ["Open", "InProgress", "Resolved", "Closed"],
  Resolved: ["Open", "InProgress", "Closed"],
  Closed: [],
};
const STATUS_LABEL: Record<TicketStatus, string> = { Open: "Open", InProgress: "In Progress", WaitingOnRequester: "Waiting on Requester", Resolved: "Resolved", Closed: "Closed" };

interface Draft { status: TicketStatus; priority: TicketPriority; categoryId: number; locationId: number; departmentId: number | null; productionLine: string }
const draftOf = (t: TicketDetail): Draft => ({
  status: t.status, priority: t.priority, categoryId: t.categoryId, locationId: t.locationId, departmentId: t.departmentId, productionLine: t.productionLine ?? "",
});

export function TicketWorkspace() {
  const number = Number(useParams().number);
  const { lookups, me, isAdmin } = useSession();
  const toast = useToast();
  const now = useNow(15_000);
  const dash = useDashboard();
  const ticket = useAsync(() => api().getTicket(number), [number], 20_000);
  const technicians = useAsync(() => api().technicians(), []);

  // `base` is the version the technician's edits are based on. Background refreshes update it only when nothing is being edited.
  const [base, setBase] = useState<TicketDetail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [conflict, setConflict] = useState<"saved" | "background" | null>(null);
  const [saving, setSaving] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [tab, setTab] = useState<"conversation" | "history">("conversation");
  const lastNumber = useRef(number);

  const dirty = useMemo(() => !!base && !!draft && JSON.stringify(draftOf(base)) !== JSON.stringify(draft), [base, draft]);

  useEffect(() => {
    const t = ticket.data;
    if (!t) return;
    if (!base || lastNumber.current !== number) { lastNumber.current = number; setBase(t); setDraft(draftOf(t)); setConflict(null); return; }
    if (t.rowVersion === base.rowVersion) { setBase(t); return; }       // same version, e.g. new comments only
    if (!dirty) { setBase(t); setDraft(draftOf(t)); return; }           // someone else changed it; nothing to lose
    setConflict("background");                                         // someone changed it while this person is editing
  }, [ticket.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = base;
  useDocumentTitle(t ? `${t.displayNumber} ${t.subject}` : "Ticket");
  if (ticket.initialLoading || (!t && !ticket.error)) return <div className="page stack"><Skeleton height={28} width="50%" /><div className="detail-grid"><Skeleton height={360} /><Skeleton height={360} /></div></div>;
  if (!t || !draft) {
    const missing = ticket.error instanceof ApiError && ticket.error.isNotFound;
    return <div className="page page-narrow"><div className="panel"><ErrorState error={ticket.error} title={missing ? "Ticket not found" : "Couldn't load this ticket"} onRetry={missing ? undefined : ticket.reload} /></div></div>;
  }

  const apply = (updated: TicketDetail, message?: string) => {
    setBase(updated); setDraft(draftOf(updated)); setConflict(null); ticket.setData(updated);
    if (message) toast.success(message);
    void dash.reload();
  };
  const loadLatest = async (keepEdits: boolean) => {
    const latest = await api().getTicket(number);
    const mine = draft;
    setBase(latest); ticket.setData(latest); setConflict(null);
    if (keepEdits && mine) {
      // Re-apply only the fields this technician changed, on top of the other person's version, for them to review and save.
      const before = draftOf(base!);
      const merged = draftOf(latest);
      (Object.keys(mine) as (keyof Draft)[]).forEach((k) => { if (JSON.stringify(mine[k]) !== JSON.stringify(before[k])) (merged as unknown as Record<string, unknown>)[k] = mine[k]; });
      setDraft(merged);
    } else setDraft(draftOf(latest));
  };

  const save = async (extra?: Partial<UpdateTicket>) => {
    if (!draft) return;
    const u: UpdateTicket = { rowVersion: t.rowVersion, ...extra };
    if (draft.status !== t.status) u.status = draft.status;
    if (draft.priority !== t.priority) u.priority = draft.priority;
    if (draft.categoryId !== t.categoryId) u.categoryId = draft.categoryId;
    if (draft.locationId !== t.locationId) u.locationId = draft.locationId;
    if (draft.departmentId !== t.departmentId && draft.departmentId) u.departmentId = draft.departmentId;
    if (draft.productionLine !== (t.productionLine ?? "")) u.productionLine = draft.productionLine;
    if (u.status === "Resolved" && !t.resolutionNotes && !extra?.resolutionNotes) { setResolveOpen(true); return; }
    setSaving(true);
    try { apply(await api().updateTicket(t.number, u), "Ticket updated."); }
    catch (e) {
      if (e instanceof ApiError && e.isConflict) setConflict("saved");
      else toast.error(displayMessage(e));
    } finally { setSaving(false); }
  };

  const assign = async (assigneeId: number | null) => {
    try {
      // Assignment re-applies on top of the latest version, so it can't silently undo someone else's edit.
      const updated = await api().assign(t.number, assigneeId);
      const who = assigneeId === null ? "Unassigned." : assigneeId === me?.id ? "Assigned to you." : `Assigned to ${technicians.data?.find((x) => x.id === assigneeId)?.name}.`;
      if (dirty) { setBase(updated); ticket.setData(updated); toast.success(who); } else apply(updated, who);
    } catch (e) { toast.error(displayMessage(e)); }
  };

  const send = async (body: string, internal: boolean, files: File[]) => {
    try {
      const updated = await api().comment(t.number, body, internal);
      const failed = await uploadAll(t.number, files, internal);
      const fresh = files.length ? await api().getTicket(t.number) : updated;
      if (dirty) { setBase({ ...fresh }); ticket.setData(fresh); } else apply(fresh);
      if (failed.length) toast.error(`Saved, but some files didn't upload: ${failed.join("; ")}`);
      else toast.success(internal ? "Internal note added (IT only)." : `Reply sent to ${t.requester.name}.`);
      return true;
    } catch (e) { toast.error(displayMessage(e)); return false; }
  };

  const closed = t.status === "Closed";
  const statusOptions = [t.status, ...NEXT[t.status], ...(t.status === "Closed" && isAdmin ? ["Open" as TicketStatus] : [])];
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <div className="page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/desk/tickets" className="row"><ChevronLeft aria-hidden />Tickets</Link></nav>
      <div className="ticket-title-row" style={{ marginBottom: 14 }}>
        <div className="grow">
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="ticket-number">{t.displayNumber}</span>
            <PriorityBadge priority={t.priority} />
            <StatusBadge status={t.status} label={t.statusLabel} />
            {t.isProductionRelated && <span className="badge badge-neutral"><Factory aria-hidden />Production</span>}
            {t.isOverdue && <span className="badge badge-danger">Overdue</span>}
          </div>
          <h1 style={{ marginTop: 6 }}>{t.subject}</h1>
          <p className="muted small">Opened by {t.requester.name} · {formatDateTime(t.createdAt)} · updated <RelTime iso={t.updatedAt} now={now} /></p>
        </div>
        <div className="row-wrap">
          {t.assignee?.id !== me?.id && !closed && <Button icon={<UserCheck />} onClick={() => void assign(me!.id)}>Assign to me</Button>}
          {!closed && t.status !== "Resolved" && <Button variant="primary" icon={<CheckCircle2 />} onClick={() => setResolveOpen(true)}>Resolve</Button>}
          {t.status === "Resolved" && <Button icon={<RotateCcw />} onClick={() => { set("status", "Open"); }}>Reopen</Button>}
        </div>
      </div>

      {conflict && (
        <div style={{ marginBottom: 16 }}>
          <Banner kind="warn" title={conflict === "saved" ? "Not saved: someone else changed this ticket." : "Someone else just updated this ticket."}
            action={<div className="row-wrap">
              <Button size="sm" icon={<RefreshCw />} onClick={() => void loadLatest(true)}>Load latest, keep my edits</Button>
              <Button size="sm" variant="ghost" onClick={() => void loadLatest(false)}>Discard my edits</Button>
            </div>}>
            Your unsaved changes are still here. Load the latest version to see what changed, then review and save again. Nothing was overwritten.
          </Banner>
        </div>
      )}

      <div className="detail-grid">
        <div className="stack-lg">
          {t.priority === "P1Critical" && t.status !== "Resolved" && !closed && (
            <Banner kind="critical" title="Critical incident.">Production or shipping may be stopped. Respond immediately and keep {t.requester.name} updated.</Banner>
          )}
          <Panel title="Description" id="desc"><p className="description pre-wrap">{t.description}</p></Panel>

          {t.resolutionNotes && (
            <Panel title="Resolution notes" id="res" actions={<span className="muted xsmall">Visible to {t.requester.name}</span>}>
              <p className="pre-wrap">{t.resolutionNotes}</p>
            </Panel>
          )}

          <section className="panel">
            <div className="view-tabs" role="tablist" aria-label="Ticket activity">
              <button type="button" role="tab" className="view-tab" aria-selected={tab === "conversation"} onClick={() => setTab("conversation")}>
                Conversation <span className="count-pill">{t.comments.length}</span></button>
              <button type="button" role="tab" className="view-tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>
                History <span className="count-pill">{t.activity.length}</span></button>
            </div>
            <div className="panel-body stack-lg">
              {tab === "conversation" ? (
                <>
                  <Conversation comments={t.comments} staffView requesterName={t.requester.name} now={now} />
                  <Composer staff requesterName={t.requester.name} disabled={closed} onSend={send} />
                </>
              ) : <ActivityTimeline activity={t.activity} now={now} />}
            </div>
          </section>
        </div>

        <aside className="stack-lg detail-aside" aria-label="Ticket properties">
          <Panel title="Properties" id="props"
            footer={dirty ? <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button size="sm" variant="ghost" onClick={() => setDraft(draftOf(t))}>Cancel</Button>
              <Button size="sm" variant="primary" icon={<Save />} busy={saving} onClick={() => void save()}>Save changes</Button>
            </div> : undefined}>
            <div className="stack">
              <Field label="Assigned to">
                {(id) => (
                  <Select id={id} className="select-sm" value={t.assignee?.id ?? ""} disabled={closed} onChange={(e) => void assign(e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Unassigned</option>
                    {technicians.data?.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === me?.id ? " (me)" : ""}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Status">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.status} disabled={closed && !isAdmin} onChange={(e) => set("status", e.target.value as TicketStatus)}>
                    {[...new Set(statusOptions)].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Priority">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.priority} disabled={closed} onChange={(e) => set("priority", e.target.value as TicketPriority)}>
                    {lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Category">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.categoryId} disabled={closed} onChange={(e) => set("categoryId", Number(e.target.value))}>
                    {!lookups?.categories.some((c) => c.id === t.categoryId) && <option value={t.categoryId}>{t.category}</option>}
                    {lookups?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Location">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.locationId} disabled={closed} onChange={(e) => set("locationId", Number(e.target.value))}>
                    {!lookups?.locations.some((c) => c.id === t.locationId) && <option value={t.locationId}>{t.location}</option>}
                    {lookups?.locations.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Department">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.departmentId ?? ""} disabled={closed} onChange={(e) => set("departmentId", e.target.value ? Number(e.target.value) : null)}>
                    <option value="" disabled>Not specified</option>
                    {lookups?.departments.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Production line" optional>
                {(id) => <Input id={id} className="input-sm" value={draft.productionLine} maxLength={100} disabled={closed} onChange={(e) => set("productionLine", e.target.value)} />}
              </Field>
              {dirty && <p className="xsmall" style={{ color: "var(--warning)" }} role="status">Unsaved changes</p>}
            </div>
          </Panel>

          <Panel title="SLA" id="sla">
            <div className="stack">
              <div>
                <div className="muted xsmall">First response</div>
                {t.firstResponseAt ? <span className="sla sla-ok"><CheckCircle2 size={15} aria-hidden />Responded {formatDateTime(t.firstResponseAt)}</span>
                  : <SlaTimer due={t.firstResponseDueAt} start={t.createdAt} now={now} stopped={!["Open", "InProgress", "WaitingOnRequester"].includes(t.status)} />}
              </div>
              <div>
                <div className="muted xsmall">Resolution</div>
                {t.resolvedAt ? <span className="sla sla-ok"><CheckCircle2 size={15} aria-hidden />Resolved {formatDateTime(t.resolvedAt)}</span>
                  : <SlaTimer due={t.resolutionDueAt} start={t.createdAt} now={now} bar stopped={closed} />}
              </div>
            </div>
          </Panel>

          <Panel title="Requester" id="req">
            <dl className="props">
              <dt>Name</dt><dd className="row"><UserRound size={14} aria-hidden />{t.requester.name}</dd>
              {t.requesterJobTitle && <><dt>Job title</dt><dd>{t.requesterJobTitle}</dd></>}
              <dt>Email</dt><dd><a href={`mailto:${t.requesterEmail}`}>{t.requesterEmail}</a></dd>
              {t.requesterPhone && <><dt>Phone</dt><dd>{t.requesterPhone}</dd></>}
              {t.contactInfo && <><dt>Contact</dt><dd>{t.contactInfo}</dd></>}
              <dt>Location</dt><dd>{t.location}{t.productionLine ? ` · ${t.productionLine}` : ""}</dd>
              <dt>Department</dt><dd>{t.department ?? <span className="muted">—</span>}</dd>
              <dt>Impact</dt><dd>{lookups?.businessImpacts.find((b) => b.value === t.businessImpact)?.label ?? t.businessImpact}</dd>
            </dl>
          </Panel>

          <Panel title="Asset" id="asset">
            {t.asset ? (
              <div className="row"><Monitor size={18} className="muted" aria-hidden />
                <div><strong className="mono">{t.asset.assetTag}</strong> · {t.asset.computerName}<div className="muted xsmall">{t.asset.model ?? "Model not recorded"}</div></div></div>
            ) : t.computerNameOrAssetTag ? (
              <p className="small">Requester entered <span className="mono">{t.computerNameOrAssetTag}</span>. <span className="muted">No matching asset in the register.</span></p>
            ) : <p className="muted small">No asset given.</p>}
          </Panel>

          <WorkspaceAttachments t={t} onChanged={async () => apply(await api().getTicket(t.number))} />
        </aside>
      </div>

      <ResolveDialog open={resolveOpen} onClose={() => setResolveOpen(false)} ticket={t}
        onResolve={async (notes) => {
          try {
            apply(await api().updateTicket(t.number, { rowVersion: t.rowVersion, status: "Resolved", resolutionNotes: notes }), `${t.displayNumber} resolved. ${t.requester.name} has been notified.`);
            setResolveOpen(false);
          } catch (e) {
            if (e instanceof ApiError && e.isConflict) { setResolveOpen(false); setConflict("saved"); } else toast.error(displayMessage(e));
          }
        }} />
    </div>
  );
}

function WorkspaceAttachments({ t, onChanged }: { t: TicketDetail; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const upload = async () => {
    setBusy(true);
    const failed = await uploadAll(t.number, files, internal);
    setBusy(false); setFiles([]);
    await onChanged();
    if (failed.length) toast.error(`Some files didn't upload: ${failed.join("; ")}`); else toast.success(internal ? "Internal files added (IT only)." : "Files added.");
  };
  return (
    <Panel title="Attachments" id="files">
      <div className="stack">
        <AttachmentList files={t.attachments} />
        {t.status !== "Closed" && <FilePicker files={files} onChange={setFiles} label="Add files" />}
        {files.length > 0 && (
          <div className="spread">
            <label className="check small"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />IT only (internal)</label>
            <Button size="sm" variant={internal ? "internal" : "primary"} busy={busy} onClick={() => void upload()}>Upload {files.length}</Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

function ResolveDialog({ open, onClose, ticket, onResolve }: { open: boolean; onClose: () => void; ticket: TicketDetail; onResolve: (notes: string) => Promise<void> }) {
  const [notes, setNotes] = useState(ticket.resolutionNotes ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setNotes(ticket.resolutionNotes ?? ""); setError(undefined); } }, [open, ticket.resolutionNotes]);
  return (
    <Dialog open={open} onClose={onClose} title={`Resolve ${ticket.displayNumber}`} labelledBy="resolve-title" wide
      actions={<><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<CheckCircle2 />} busy={busy} onClick={async () => {
          if (notes.trim().length < 3) { setError("Describe what fixed the problem."); return; }
          setBusy(true); await onResolve(notes.trim()); setBusy(false);
        }}>Resolve ticket</Button></>}>
      <div className="stack">
        <Banner kind="info">Resolution notes are <strong>visible to {ticket.requester.name}</strong> and included in the resolution email. Put anything IT-only in an internal note instead.</Banner>
        <Field label="Resolution notes" error={error} hint="What was wrong and what you did, in plain language.">
          {(id, d) => <TextArea id={id} aria-describedby={d} rows={5} maxLength={4000} value={notes} autoFocus invalid={!!error} onChange={(e) => { setNotes(e.target.value); setError(undefined); }} />}
        </Field>
      </div>
    </Dialog>
  );
}
