import { ChevronLeft, Globe, Link2, Lock, Plus, Save, TriangleAlert, Unlink } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, ApiError, displayMessage } from "../api/api";
import type { IncidentDetail, IncidentPatch, IncidentStatus, IncidentSummary, TicketPriority } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useConfirm, useToast } from "../components/feedback";
import {
  Banner, Button, EmptyState, ErrorState, Field, Input, PageHeader, Panel, PriorityBadge, RelTime, SearchBox, Select, Skeleton, SkeletonRows, StatusBadge, TextArea,
} from "../components/ui";
import { formatDateTime } from "../lib/format";
import { useAsync, useDebounced, useDocumentTitle, useNow } from "../lib/hooks";
import { useLive } from "../lib/realtime";

const STATUSES: IncidentStatus[] = ["Investigating", "Identified", "Monitoring", "Resolved", "Closed"];
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);

export function IncidentStatusPill({ status, label }: { status: IncidentStatus; label?: string }) {
  return <span className={`status-pill inc-${status}`}>{label ?? status}</span>;
}

// ---------------- List ----------------
export function IncidentList() {
  useDocumentTitle("Incidents");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "active";
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const now = useNow();
  const [pollMs, setPollMs] = useState(30_000);
  const list = useAsync(() => api().incidents({ status: tab === "active" ? "active" : undefined, major: tab === "major" ? true : undefined, q: q || undefined }), [tab, q], pollMs);
  const live = useLive(["incidentChanged"], () => list.reload(), { pollMs: 30_000 });
  useEffect(() => setPollMs(live), [live]);
  const [creating, setCreating] = useState(false);

  return (
    <div className="page">
      <PageHeader title="Incidents" description="Outages affecting production, shipping or many people. Link employee tickets to one incident and keep everyone updated from one place."
        actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>Declare incident</Button>} />
      <section className="panel">
        <div className="view-tabs" role="tablist" aria-label="Incidents">
          {[["active", "Active"], ["major", "Major"], ["all", "All"]].map(([k, label]) => (
            <button key={k} type="button" role="tab" className="view-tab" aria-selected={tab === k} onClick={() => setParams(k === "active" ? {} : { tab: k! }, { replace: true })}>
              {label}{k === "active" && list.data && tab === "active" && <span className="count-pill">{list.data.totalCount}</span>}
            </button>
          ))}
        </div>
        <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search INC number or title" label="Search incidents" /></div>
        {list.initialLoading ? <SkeletonRows rows={4} cols={6} />
          : list.error ? <ErrorState error={list.error} onRetry={list.reload} />
          : list.data!.items.length === 0 ? (
            <EmptyState icon={<TriangleAlert />} title={tab === "active" ? "No active incidents" : "No incidents"}>
              {tab === "active" ? "Nothing is down right now. Declare an incident when an outage affects production, shipping or a whole area." : "Try a different search."}
            </EmptyState>
          ) : (
            <>
              <div className="table-wrap table-desktop">
                <table className="table" aria-label="Incidents">
                  <thead><tr><th>ID</th><th>Title</th><th>Status</th><th>Priority</th><th>Sites</th><th>Owner</th><th>Tickets</th><th>Started</th><th>Restoration ETA</th></tr></thead>
                  <tbody>{list.data!.items.map((i) => <IncidentRow key={i.number} i={i} now={now} />)}</tbody>
                </table>
              </div>
              <div className="card-list">
                {list.data!.items.map((i) => (
                  <Link key={i.number} to={`/desk/incidents/${i.number}`} data-testid={`inc-card-${i.number}`} className={["ticket-card", i.isMajor && "row-critical"].filter(Boolean).join(" ")}>
                    <div className="spread"><span className="ticket-id">{i.displayNumber}</span><IncidentStatusPill status={i.status} label={i.statusLabel} /></div>
                    <strong>{i.title}</strong>
                    <div className="meta"><span>{i.locations.join(", ") || "No site set"}</span><span>{i.linkedTickets} tickets</span><span>Started <RelTime iso={i.startedAt} now={now} /></span></div>
                  </Link>
                ))}
              </div>
            </>
          )}
      </section>
      <DeclareIncident open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function IncidentRow({ i, now }: { i: IncidentSummary; now: number }) {
  const navigate = useNavigate();
  return (
    <tr className={["clickable", i.isMajor && i.status !== "Closed" && i.status !== "Resolved" && "row-critical"].filter(Boolean).join(" ")} onClick={() => navigate(`/desk/incidents/${i.number}`)}
      data-testid={`inc-${i.number}`}>
      <td className="col-num"><span className="ticket-id">{i.displayNumber}</span></td>
      <td style={{ maxWidth: 380 }}><Link to={`/desk/incidents/${i.number}`} className="ticket-link">{i.title}</Link>{i.isMajor && <> <span className="badge badge-brand">Major</span></>}
        {i.affectedProductionLines && <div className="muted xsmall">{i.affectedProductionLines}</div>}</td>
      <td><IncidentStatusPill status={i.status} label={i.statusLabel} /></td>
      <td><PriorityBadge priority={i.priority} compact /></td>
      <td className="nowrap">{i.locations.join(", ") || <span className="muted">—</span>}</td>
      <td className="nowrap">{i.owner?.name ?? <span className="muted">No owner</span>}</td>
      <td>{i.linkedTickets}</td>
      <td className="nowrap muted"><RelTime iso={i.startedAt} now={now} /></td>
      <td className="nowrap">{i.estimatedRestorationAt ? formatDateTime(i.estimatedRestorationAt) : <span className="muted">—</span>}</td>
    </tr>
  );
}

/** Declare an incident, optionally linking tickets straight away (?tickets=1048,1047 from the queue or a ticket). */
export function DeclareIncident({ open, onClose, ticketNumbers = [], defaults }: {
  open: boolean; onClose: () => void; ticketNumbers?: number[]; defaults?: { title?: string; description?: string; locationId?: number; categoryId?: number; line?: string | null };
}) {
  const { lookups, me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const techs = useAsync(() => (open ? api().technicians() : Promise.resolve([])), [open]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isMajor, setIsMajor] = useState(false);
  const [priority, setPriority] = useState<TicketPriority>("P2High");
  const [ownerId, setOwnerId] = useState<number | "">("");
  const [impact, setImpact] = useState("");
  const [locations, setLocations] = useState<number[]>([]);
  const [lines, setLines] = useState("");
  const [eta, setEta] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTitle(defaults?.title ?? ""); setDescription(defaults?.description ?? ""); setIsMajor(false); setPriority("P2High"); setOwnerId(me?.id ?? "");
    setImpact(""); setLocations(defaults?.locationId ? [defaults.locationId] : []); setLines(defaults?.line ?? ""); setEta(""); setError(undefined);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (title.trim().length < 3 || description.trim().length < 3) { setError("Give the incident a title and a short description."); return; }
    setBusy(true);
    try {
      const i = await api().createIncident({
        title: title.trim(), description: description.trim(), isMajor, priority, ownerId: ownerId || null, businessImpact: impact.trim() || null,
        locationIds: locations, affectedProductionLines: lines.trim() || null, estimatedRestorationAt: fromLocalInput(eta) ?? null, ticketNumbers,
        categoryId: defaults?.categoryId ?? null,
      });
      toast.success(`${i.summary.displayNumber} declared.${isMajor ? " IT has been alerted." : ""}`);
      onClose();
      navigate(`/desk/incidents/${i.summary.number}`);
    } catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Declare an incident" labelledBy="declare-title" wide
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<TriangleAlert />} busy={busy} onClick={() => void submit()}>Declare incident</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        {ticketNumbers.length > 0 && <p className="small">Links {ticketNumbers.map((n) => `BW-${n}`).join(", ")} to the new incident.</p>}
        <div className="form-grid">
          <Field label="Title" className="span-2" hint="What's down, where. e.g. “Norcross Line 4: recipe server unavailable”">
            {(id, d) => <Input id={id} aria-describedby={d} value={title} maxLength={200} autoFocus onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="What's happening" className="span-2">{(id) => <TextArea id={id} rows={3} maxLength={8000} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
          <Field label="Business impact" className="span-2" optional hint="e.g. “Case packing stopped on Line 2; about 40 cases an hour lost.”">
            {(id, d) => <Input id={id} aria-describedby={d} value={impact} maxLength={2000} onChange={(e) => setImpact(e.target.value)} />}
          </Field>
          <Field label="Incident priority">
            {(id) => <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)}>{lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>}
          </Field>
          <Field label="Owner">
            {(id) => (
              <Select id={id} value={ownerId} onChange={(e) => setOwnerId(e.target.value ? Number(e.target.value) : "")}>
                <option value="">No owner yet</option>
                {techs.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </Field>
          <fieldset className="span-2" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label">Affected sites</legend>
            <div className="row-wrap">{lookups?.locations.map((l) => (
              <label key={l.id} className="check"><input type="checkbox" checked={locations.includes(l.id)}
                onChange={(e) => setLocations(e.target.checked ? [...locations, l.id] : locations.filter((x) => x !== l.id))} />{l.name}</label>
            ))}</div>
          </fieldset>
          <Field label="Affected production lines" optional>{(id) => <Input id={id} value={lines} maxLength={500} placeholder="e.g. Line 2, Docks 4–6" onChange={(e) => setLines(e.target.value)} />}</Field>
          <Field label="Estimated restoration" optional>{(id) => <Input id={id} type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} />}</Field>
          <label className="check span-2"><input type="checkbox" checked={isMajor} onChange={(e) => setIsMajor(e.target.checked)} />
            <span><strong>Major incident</strong> <span className="muted small">alerts all of IT in the help desk now. Email and Teams alerts stay off until the company approves them.</span></span></label>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------- Detail ----------------
interface Draft {
  title: string; description: string; status: IncidentStatus; isMajor: boolean; priority: TicketPriority; ownerId: number | 0; businessImpact: string;
  locationIds: number[]; lines: string; eta: string; rootCause: string; resolution: string; review: string; reviewCompleted: boolean;
}
const draftOf = (i: IncidentDetail): Draft => ({
  title: i.summary.title, description: i.description, status: i.summary.status, isMajor: i.summary.isMajor, priority: i.summary.priority,
  ownerId: i.summary.owner?.id ?? 0, businessImpact: i.businessImpact ?? "", locationIds: i.locationIds, lines: i.summary.affectedProductionLines ?? "",
  eta: toLocalInput(i.summary.estimatedRestorationAt), rootCause: i.rootCause ?? "", resolution: i.resolutionSummary ?? "", review: i.postIncidentReview ?? "",
  reviewCompleted: !!i.reviewCompletedAt,
});

export function IncidentView() {
  const number = Number(useParams().number);
  const { lookups } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow();
  const [pollMs, setPollMs] = useState(30_000);
  const inc = useAsync(() => api().incident(number), [number], pollMs);
  const live = useLive(["incidentChanged"], () => inc.reload(), { number, pollMs: 30_000 });
  useEffect(() => setPollMs(live), [live]);
  const techs = useAsync(() => api().technicians(), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [base, setBase] = useState<IncidentDetail | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [notePublic, setNotePublic] = useState(false);
  const [linkText, setLinkText] = useState("");
  const i = base;
  useDocumentTitle(i ? `${i.summary.displayNumber} ${i.summary.title}` : "Incident");
  const dirty = !!base && !!draft && JSON.stringify(draftOf(base)) !== JSON.stringify(draft);

  useEffect(() => {
    const d = inc.data;
    if (!d) return;
    if (!base || base.summary.number !== d.summary.number || !dirty) { setBase(d); setDraft(draftOf(d)); setConflict(false); return; }
    if (d.rowVersion !== base.rowVersion) setConflict(true); else setBase(d);
  }, [inc.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (inc.initialLoading || (!i && !inc.error)) return <div className="page stack"><Skeleton height={28} width="50%" /><div className="detail-grid"><Skeleton height={320} /><Skeleton height={320} /></div></div>;
  if (!i || !draft) {
    const missing = inc.error instanceof ApiError && inc.error.isNotFound;
    return <div className="page page-narrow"><div className="panel"><ErrorState error={inc.error} title={missing ? "Incident not found" : "Couldn't load this incident"} onRetry={missing ? undefined : inc.reload} /></div></div>;
  }
  const apply = (d: IncidentDetail, msg?: string) => { setBase(d); setDraft(draftOf(d)); inc.setData(d); setConflict(false); if (msg) toast.success(msg); };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((x) => (x ? { ...x, [k]: v } : x));

  const save = async () => {
    const before = draftOf(i);
    const p: IncidentPatch = { rowVersion: i.rowVersion };
    if (draft.title !== before.title) p.title = draft.title;
    if (draft.description !== before.description) p.description = draft.description;
    if (draft.status !== before.status) p.status = draft.status;
    if (draft.isMajor !== before.isMajor) p.isMajor = draft.isMajor;
    if (draft.priority !== before.priority) p.priority = draft.priority;
    if (draft.ownerId !== before.ownerId) p.ownerId = draft.ownerId;
    if (draft.businessImpact !== before.businessImpact) p.businessImpact = draft.businessImpact;
    if (JSON.stringify(draft.locationIds) !== JSON.stringify(before.locationIds)) p.locationIds = draft.locationIds;
    if (draft.lines !== before.lines) p.affectedProductionLines = draft.lines;
    if (draft.eta !== before.eta) { if (draft.eta) p.estimatedRestorationAt = fromLocalInput(draft.eta); else p.clearEstimatedRestoration = true; }
    if (draft.rootCause !== before.rootCause) p.rootCause = draft.rootCause;
    if (draft.resolution !== before.resolution) p.resolutionSummary = draft.resolution;
    if (draft.review !== before.review) p.postIncidentReview = draft.review;
    if (draft.reviewCompleted !== before.reviewCompleted) p.reviewCompleted = draft.reviewCompleted;
    setSaving(true);
    try { apply(await api().updateIncident(i.summary.number, p), "Incident updated."); }
    catch (e) { if (e instanceof ApiError && e.isConflict) setConflict(true); else toast.error(displayMessage(e)); }
    finally { setSaving(false); }
  };

  const postNote = async () => {
    if (note.trim().length < 2) return;
    if (notePublic && !await confirm({ title: "Send this update to employees?", confirmLabel: "Send update",
      body: <>Everyone whose ticket is linked to this incident ({i.tickets.length}) will see this text on their ticket. Don't include internal details.</> })) return;
    try { apply(await api().incidentNote(i.summary.number, note.trim(), notePublic), notePublic ? "Update sent to affected employees." : "Internal update added."); setNote(""); }
    catch (e) { toast.error(displayMessage(e)); }
  };

  const linkTickets = async () => {
    const numbers = [...linkText.matchAll(/\d{3,9}/g)].map((m) => Number(m[0]));
    if (!numbers.length) return;
    try { apply(await api().incidentTickets(i.summary.number, numbers, true), `Linked ${numbers.length} ticket${numbers.length > 1 ? "s" : ""}.`); setLinkText(""); }
    catch (e) { toast.error(displayMessage(e)); }
  };
  const unlink = async (n: number) => {
    try { apply(await api().incidentTickets(i.summary.number, [n], false), `BW-${n} unlinked.`); } catch (e) { toast.error(displayMessage(e)); }
  };

  const active = !["Resolved", "Closed"].includes(i.summary.status);
  return (
    <div className="page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/desk/incidents" className="row"><ChevronLeft aria-hidden />Incidents</Link></nav>
      <div className="ticket-title-row" style={{ marginBottom: 14 }}>
        <div className="grow">
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="ticket-number">{i.summary.displayNumber}</span>
            <IncidentStatusPill status={i.summary.status} label={i.summary.statusLabel} />
            <PriorityBadge priority={i.summary.priority} />
            {i.summary.isMajor && <span className="badge badge-brand"><TriangleAlert aria-hidden />Major incident</span>}
          </div>
          <h1 style={{ marginTop: 6 }}>{i.summary.title}</h1>
          <p className="muted small">Started {formatDateTime(i.summary.startedAt)} · {i.tickets.length} linked ticket{i.tickets.length === 1 ? "" : "s"} · updated <RelTime iso={i.summary.updatedAt} now={now} /></p>
        </div>
      </div>
      {conflict && (
        <div style={{ marginBottom: 16 }}>
          <Banner kind="warn" title="Someone else updated this incident." action={<Button size="sm" onClick={() => { setConflict(false); void inc.reload().then(() => { if (inc.data) { setBase(inc.data); setDraft(draftOf(inc.data)); } }); }}>Load latest</Button>}>
            Your edits weren't saved and nothing was overwritten. Load the latest version, then make your change again.
          </Banner>
        </div>
      )}
      {active && i.summary.isMajor && (
        <div style={{ marginBottom: 16 }}>
          <Banner kind="critical" title="Major incident in progress.">Post public updates so affected employees know what's happening. This help desk never changes production equipment itself.</Banner>
        </div>
      )}
      <div className="detail-grid">
        <div className="stack-lg">
          <Panel title="Summary" id="inc-summary">
            <div className="form-grid">
              <Field label="Title" className="span-2">{(id) => <Input id={id} value={draft.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />}</Field>
              <Field label="Description" className="span-2">{(id) => <TextArea id={id} rows={3} value={draft.description} maxLength={8000} onChange={(e) => set("description", e.target.value)} />}</Field>
              <Field label="Business impact" className="span-2">{(id) => <TextArea id={id} rows={2} value={draft.businessImpact} maxLength={2000} onChange={(e) => set("businessImpact", e.target.value)} />}</Field>
            </div>
          </Panel>

          <Panel title="Timeline" id="inc-timeline">
            <div className="stack-lg">
              <div className={["composer", !notePublic && "internal"].filter(Boolean).join(" ")}>
                <div className="composer-tabs" role="tablist" aria-label="Update type">
                  <button type="button" role="tab" className="composer-tab internal" aria-selected={!notePublic} onClick={() => setNotePublic(false)}><Lock aria-hidden />Internal update</button>
                  <button type="button" role="tab" className="composer-tab" aria-selected={notePublic} onClick={() => setNotePublic(true)}><Globe aria-hidden />Public update</button>
                </div>
                <div className={["composer-note", notePublic && "composer-public-note"].filter(Boolean).join(" ")}>
                  {notePublic ? <><Globe aria-hidden />Shown on every linked employee ticket. Employees never see other employees' tickets.</> : <><Lock aria-hidden />Only IT sees internal updates.</>}
                </div>
                <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} aria-label={notePublic ? "Public update" : "Internal update"}
                  placeholder={notePublic ? "e.g. A replacement access point is being installed. Expected back by 2:30 pm." : "Notes for IT…"} />
                <div className="composer-actions"><span />
                  <Button variant={notePublic ? "primary" : "internal"} disabled={note.trim().length < 2} onClick={() => void postNote()}>{notePublic ? "Post public update" : "Add internal update"}</Button>
                </div>
              </div>
              <ol className="timeline" aria-label="Incident timeline">
                {i.timeline.map((u) => (
                  <li key={u.id} className={[!u.isPublic && u.kind === "Update" && "t-internal", u.isPublic && "t-brand"].filter(Boolean).join(" ")}>
                    <span className="dot" aria-hidden />
                    <div>
                      <div className={u.kind === "Update" ? "pre-wrap" : undefined}>{u.body}</div>
                      <div className="when"><RelTime iso={u.createdAt} now={now} />{u.author && ` · ${u.author.name}`}{u.kind === "Update" && (u.isPublic ? " · Public" : " · IT only")}</div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </Panel>

          <Panel title={`Linked tickets (${i.tickets.length})`} id="inc-tickets" flush>
            <div className="toolbar">
              <Input className="input-sm" aria-label="Ticket numbers to link" placeholder="BW-1047, BW-1052" value={linkText} onChange={(e) => setLinkText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void linkTickets(); }} style={{ maxWidth: 260 }} />
              <Button size="sm" icon={<Link2 />} disabled={!/\d{3,}/.test(linkText)} onClick={() => void linkTickets()}>Link tickets</Button>
            </div>
            {i.tickets.length === 0 ? <EmptyState title="No tickets linked">Link employee tickets about this outage so public updates reach them.</EmptyState> : (
              <div className="list">
                {i.tickets.map((t) => (
                  <div key={t.number} className="list-item">
                    <div className="grow">
                      <Link to={`/desk/tickets/${t.number}`} className="truncate" style={{ display: "block" }}><span className="ticket-id">{t.displayNumber}</span> · <strong>{t.subject}</strong></Link>
                      <div className="muted xsmall">{t.requester.name} · {t.location} · {t.assignee ? t.assignee.name : "Unassigned"}</div>
                    </div>
                    <StatusBadge status={t.status} label={t.statusLabel} />
                    <Button size="sm" variant="ghost" icon={<Unlink />} aria-label={`Unlink ${t.displayNumber}`} onClick={() => void unlink(t.number)} />
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Resolution and review" id="inc-review">
            <div className="form-grid">
              <Field label="Root cause" className="span-2" optional>{(id) => <TextArea id={id} rows={2} value={draft.rootCause} maxLength={4000} onChange={(e) => set("rootCause", e.target.value)} />}</Field>
              <Field label="Resolution summary" className="span-2" hint="Required to resolve the incident.">{(id, d) => <TextArea id={id} aria-describedby={d} rows={2} value={draft.resolution} maxLength={4000} onChange={(e) => set("resolution", e.target.value)} />}</Field>
              <Field label="Post-incident review" className="span-2" optional hint="What happened, what went well, what to change. IT only.">
                {(id, d) => <TextArea id={id} aria-describedby={d} rows={4} value={draft.review} maxLength={8000} onChange={(e) => set("review", e.target.value)} />}
              </Field>
              <label className="check span-2"><input type="checkbox" checked={draft.reviewCompleted} onChange={(e) => set("reviewCompleted", e.target.checked)} />Post-incident review completed
                {i.reviewCompletedAt && <span className="muted small"> ({formatDateTime(i.reviewCompletedAt)})</span>}</label>
            </div>
          </Panel>
        </div>

        <aside className="stack-lg detail-aside" aria-label="Incident properties">
          <Panel title="Properties" id="inc-props"
            footer={dirty ? <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button size="sm" variant="ghost" onClick={() => setDraft(draftOf(i))}>Cancel</Button>
              <Button size="sm" variant="primary" icon={<Save />} busy={saving} onClick={() => void save()}>Save changes</Button>
            </div> : undefined}>
            <div className="stack">
              <Field label="Incident status">
                {(id) => <Select id={id} className="select-sm" value={draft.status} onChange={(e) => set("status", e.target.value as IncidentStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>}
              </Field>
              <Field label="Incident priority">
                {(id) => <Select id={id} className="select-sm" value={draft.priority} onChange={(e) => set("priority", e.target.value as TicketPriority)}>{lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>}
              </Field>
              <Field label="Owner">
                {(id) => (
                  <Select id={id} className="select-sm" value={draft.ownerId} onChange={(e) => set("ownerId", Number(e.target.value))}>
                    <option value={0}>No owner</option>
                    {techs.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                )}
              </Field>
              <label className="check"><input type="checkbox" checked={draft.isMajor} onChange={(e) => set("isMajor", e.target.checked)} />Major incident</label>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="field-label">Affected sites</legend>
                <div className="stack-sm">{lookups?.locations.map((l) => (
                  <label key={l.id} className="check"><input type="checkbox" checked={draft.locationIds.includes(l.id)}
                    onChange={(e) => set("locationIds", e.target.checked ? [...draft.locationIds, l.id] : draft.locationIds.filter((x) => x !== l.id))} />{l.name}</label>
                ))}</div>
              </fieldset>
              <Field label="Production lines" optional>{(id) => <Input id={id} className="input-sm" value={draft.lines} maxLength={500} onChange={(e) => set("lines", e.target.value)} />}</Field>
              <Field label="Estimated restoration" optional>{(id) => <Input id={id} className="input-sm" type="datetime-local" value={draft.eta} onChange={(e) => set("eta", e.target.value)} />}</Field>
              {dirty && <p className="xsmall" style={{ color: "var(--warning)" }} role="status">Unsaved changes</p>}
            </div>
          </Panel>
          <Panel title="Times" id="inc-times">
            <dl className="props">
              <dt>Started</dt><dd>{formatDateTime(i.summary.startedAt)}</dd>
              <dt>Restoration ETA</dt><dd>{i.summary.estimatedRestorationAt ? formatDateTime(i.summary.estimatedRestorationAt) : <span className="muted">Not set</span>}</dd>
              <dt>Resolved</dt><dd>{i.summary.resolvedAt ? formatDateTime(i.summary.resolvedAt) : <span className="muted">—</span>}</dd>
              {i.category && <><dt>Category</dt><dd>{i.category}</dd></>}
            </dl>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
