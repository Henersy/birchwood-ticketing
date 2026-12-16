import { AlarmClock, Bookmark, BookmarkPlus, CheckSquare, Download, Factory, Filter, PauseCircle, RefreshCw, Star, Trash2, TriangleAlert, UserCheck, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, displayMessage } from "../api/api";
import type { TicketPriority, TicketQuery, TicketStatus, TicketSummary } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useConfirm, useToast } from "../components/feedback";
import {
  Button, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, PriorityBadge, RelTime, SearchBox, Select, SkeletonRows, SortHeader, StatusBadge, TextArea,
} from "../components/ui";
import { useAsync, useDebounced, useDocumentTitle, useNow } from "../lib/hooks";
import { useLive } from "../lib/realtime";
import { useDashboard } from "./DeskLayout";

type Preset = "open" | "mine" | "unassigned" | "critical" | "favorites" | "watching";
const PRESETS: Record<Preset, { title: string; description: string; params?: Record<string, string> }> = {
  open: { title: "All tickets", description: "Every ticket in the help desk. Refreshes automatically." },
  mine: { title: "My tickets", description: "Open tickets assigned to you." },
  unassigned: { title: "Unassigned", description: "Open tickets waiting for an owner." },
  critical: { title: "Critical incidents", description: "Open P1 tickets: production or shipping stopped, or a site-wide outage." },
  favorites: { title: "Favourite tickets", description: "Tickets you starred. Only you see your favourites.", params: { favorites: "true" } },
  watching: { title: "Watching", description: "Tickets you follow. You're notified when they change.", params: { watching: "true" } },
};
const TABS = [
  { key: "open", label: "Open" }, { key: "waiting", label: "Waiting on requester" }, { key: "overdue", label: "Overdue" },
  { key: "resolved-today", label: "Resolved today" }, { key: "recent", label: "Updated in 24 h" }, { key: "all", label: "All" },
];
const FILTER_KEYS = ["q", "status", "priority", "assignee", "categoryId", "locationId", "departmentId", "createdFrom", "createdTo",
  "tag", "incident", "sla", "approval", "productionLine", "updatedFrom", "updatedTo", "requesterId", "favorites", "watching"] as const;
const ADVANCED_KEYS = ["tag", "incident", "sla", "approval", "productionLine", "updatedFrom", "updatedTo"] as const;
const NUMERIC = new Set(["categoryId", "locationId", "departmentId", "requesterId"]);
const PAGE_SIZE = 25;

export function TicketQueue({ preset }: { preset: Preset }) {
  const { title, description } = PRESETS[preset];
  useDocumentTitle(title);
  const { lookups, me, isAdmin } = useSession();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow(15_000);
  const dash = useDashboard();

  const view = preset === "open" ? params.get("view") ?? "open" : preset === "favorites" || preset === "watching" ? "all" : preset;
  const sort = params.get("sort") ?? (preset === "critical" ? "created" : "updated");
  const dir = (params.get("dir") as "asc" | "desc" | null) ?? (sort === "subject" || sort === "requester" || sort === "location" || sort === "assignee" || sort === "priority" || sort === "status" ? "asc" : "desc");
  const page = Number(params.get("page") ?? 1);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const debounced = useDebounced(search.trim(), 300);
  useEffect(() => { if ((params.get("q") ?? "") !== debounced) update({ q: debounced || undefined, page: undefined }); /* eslint-disable-line */ }, [debounced]);
  useEffect(() => setSearch(params.get("q") ?? ""), [location.pathname]); // eslint-disable-line

  const query: TicketQuery = useMemo(() => {
    const q: TicketQuery = { view, sort, dir, page, pageSize: PAGE_SIZE };
    for (const k of FILTER_KEYS) {
      const v = params.get(k);
      if (v) (q as Record<string, string | number>)[k] = NUMERIC.has(k) ? Number(v) : v;
    }
    for (const [k, v] of Object.entries(PRESETS[preset].params ?? {})) (q as Record<string, string>)[k] = v;
    return q;
  }, [params, view, sort, dir, page, preset]);

  const [pollMs, setPollMs] = useState(30_000);
  const tickets = useAsync(() => api().listTickets(query), [JSON.stringify(query)], pollMs);
  const live = useLive(["ticketChanged"], () => tickets.reload(), { pollMs: 30_000 });
  useEffect(() => setPollMs(live), [live]);
  const technicians = useAsync(() => api().technicians(), []);
  const allTags = useAsync(() => api().allTags(), []);
  const [showAdvanced, setShowAdvanced] = useState(() => ADVANCED_KEYS.some((k) => params.get(k)));
  const views = useAsync(() => api().savedViews(), []);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [lastLoaded, setLastLoaded] = useState(Date.now());
  useEffect(() => { if (tickets.data) setLastLoaded(Date.now()); }, [tickets.data]);
  useEffect(() => setSelected(new Set()), [JSON.stringify(query)]); // eslint-disable-line

  function update(next: Record<string, string | undefined>) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    setParams(p, { replace: true });
  }
  const onSort = (f: string) => update({ sort: f, dir: sort === f ? (dir === "asc" ? "desc" : "asc") : undefined, page: undefined });
  const activeFilters = FILTER_KEYS.filter((k) => k !== "q" && params.get(k)).length;
  const advancedCount = ADVANCED_KEYS.filter((k) => params.get(k)).length;

  const refresh = async () => { await Promise.all([tickets.reload(), dash.reload()]); };

  const assignToMe = async (t: TicketSummary) => {
    try { await api().assignToMe(t.number); toast.success(`${t.displayNumber} assigned to you.`); await refresh(); }
    catch (e) { toast.error(displayMessage(e)); }
  };

  const [bulkTech, setBulkTech] = useState("");
  const bulkAssign = async (assigneeId: number | null, name: string) => {
    const n = selected.size;
    if (!await confirm({ title: `Assign ${n} ticket${n > 1 ? "s" : ""}?`, body: <>The selected tickets will be {assigneeId ? <>assigned to <strong>{name}</strong></> : "unassigned"}. Each ticket's history records the change.</>, confirmLabel: "Assign" })) return;
    try {
      const updated = await api().bulkAssign([...selected], assigneeId);
      toast.success(`${updated} ticket${updated > 1 ? "s" : ""} ${assigneeId ? `assigned to ${name}` : "unassigned"}.`);
      setSelected(new Set()); setBulkTech("");
      await refresh();
    } catch (e) { toast.error(displayMessage(e)); }
  };

  // Bulk status / priority / category (all or nothing on the server).
  const [bulkChange, setBulkChange] = useState("");
  const [resolveNotes, setResolveNotes] = useState<string | null>(null);
  const applyChange = async (notes?: string) => {
    const [kind, value] = bulkChange.split(":") as [string, string];
    const n = selected.size;
    if (kind === "status" && value === "Resolved" && notes === undefined) { setResolveNotes(""); return; }
    const label = kind === "status" ? lookups?.statuses.find((x) => x.value === value)?.label
      : kind === "priority" ? lookups?.priorities.find((x) => x.value === value)?.label : lookups?.categories.find((x) => String(x.id) === value)?.name;
    if (notes === undefined && !await confirm({ title: `Change ${n} ticket${n > 1 ? "s" : ""}?`, confirmLabel: "Change",
      body: <>Set the {kind} of the selected tickets to <strong>{label}</strong>. If any ticket can't be changed, none are. Each ticket's history records the change.</> })) return;
    try {
      const updated = await api().bulkUpdate({
        ticketNumbers: [...selected], status: kind === "status" ? value as TicketStatus : undefined, priority: kind === "priority" ? value as TicketPriority : undefined,
        categoryId: kind === "category" ? Number(value) : undefined, resolutionNotes: notes || undefined,
      });
      toast.success(`${updated} ticket${updated > 1 ? "s" : ""} updated.`);
      setSelected(new Set()); setBulkChange(""); setResolveNotes(null);
      await refresh();
    } catch (e) { toast.error(displayMessage(e)); }
  };

  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await api().exportTickets({ ...query, page: undefined, pageSize: undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `birchwood-tickets-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success("Export downloaded. It holds ticket fields only: no conversations, internal notes or files.");
    } catch (e) { toast.error(displayMessage(e)); } finally { setExporting(false); }
  };

  // ---------- Saved views ----------
  const currentQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (preset === "open" && params.get("view")) p.set("view", params.get("view")!);
    for (const k of [...FILTER_KEYS, "sort", "dir"]) { const v = params.get(k); if (v) p.set(k, v); }
    if (preset !== "open") p.set("view", view);
    for (const [k, v] of Object.entries(PRESETS[preset].params ?? {})) p.set(k, v);
    return [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  }, [params, preset]);
  const activeView = views.data?.find((v) => v.query === currentQuery);
  const canDelete = !!activeView && (activeView.isMine !== false || isAdmin);
  const [saveOpen, setSaveOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [viewShared, setViewShared] = useState(false);
  const [viewError, setViewError] = useState<string>();
  const saveView = async () => {
    try {
      await api().saveView(viewName.trim(), currentQuery, viewShared);
      toast.success(`Saved view "${viewName.trim()}"${viewShared ? " for all of IT" : ""}.`);
      setSaveOpen(false); setViewName(""); setViewShared(false); await views.reload();
    } catch (e) { setViewError(displayMessage(e)); }
  };
  const deleteView = async () => {
    if (!activeView || !await confirm({ title: `Delete "${activeView.name}"?`, confirmLabel: "Delete view", danger: true,
      body: activeView.isShared ? "This removes the team view for everyone in IT. No tickets are changed." : "This removes the saved view for you only. No tickets are changed." })) return;
    try { await api().deleteView(activeView.id); toast.success("Saved view deleted."); await views.reload(); } catch (e) { toast.error(displayMessage(e)); }
  };

  const items = tickets.data?.items ?? [];
  const allSelected = items.length > 0 && items.every((t) => selected.has(t.number));
  const toggle = (n: number) => setSelected((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const techName = (id: string) => technicians.data?.find((t) => String(t.id) === id)?.name ?? "";

  return (
    <div className="page">
      <PageHeader title={title} description={description}
        actions={<>
          <Select className="select-sm filter-select" aria-label="Saved views" value={activeView?.id ?? ""}
            onChange={(e) => { const v = views.data?.find((x) => String(x.id) === e.target.value); if (v) navigate(`/desk/tickets?${v.query}`); }}>
            <option value="">{views.data?.length ? "Saved views…" : "No saved views"}</option>
            {views.data?.some((v) => v.isMine !== false) && (
              <optgroup label="My views">{views.data.filter((v) => v.isMine !== false).map((v) => <option key={v.id} value={v.id}>{v.name}{v.isShared ? " (team)" : ""}</option>)}</optgroup>
            )}
            {views.data?.some((v) => v.isMine === false) && (
              <optgroup label="Team views">{views.data.filter((v) => v.isMine === false).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.owner}</option>)}</optgroup>
            )}
          </Select>
          {activeView
            ? canDelete && <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => void deleteView()}>Delete view</Button>
            : <Button size="sm" icon={<BookmarkPlus />} onClick={() => { setViewError(undefined); setSaveOpen(true); }}>Save view</Button>}
          <Button size="sm" variant="ghost" icon={<Download />} busy={exporting} onClick={() => void exportCsv()} title="Download the tickets matching these filters as CSV">Export CSV</Button>
        </>} />

      <section className="panel">
        {preset === "open" && (
          <div className="view-tabs" role="tablist" aria-label="Queue">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" className="view-tab" aria-selected={view === t.key} onClick={() => update({ view: t.key === "open" ? undefined : t.key, page: undefined })}>
                {t.label}
                {t.key === "open" && dash.data && <span className="count-pill">{dash.data.allOpen}</span>}
                {t.key === "waiting" && dash.data && <span className="count-pill">{dash.data.waitingOnRequester}</span>}
                {t.key === "overdue" && dash.data && dash.data.overdue > 0 && <span className="count-pill">{dash.data.overdue}</span>}
              </button>
            ))}
          </div>
        )}

        <div className="toolbar" role="group" aria-label="Filters">
          <SearchBox value={search} onChange={setSearch} placeholder="Search ID, subject, requester or asset" label="Search tickets" />
          <Select className="select-sm filter-select" aria-label="Status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || undefined, page: undefined })}>
            <option value="">Any status</option>
            {lookups?.statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Select className="select-sm filter-select" aria-label="Priority" value={params.get("priority") ?? ""} onChange={(e) => update({ priority: e.target.value || undefined, page: undefined })}>
            <option value="">Any priority</option>
            {lookups?.priorities.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          {preset !== "mine" && preset !== "unassigned" && (
            <Select className="select-sm filter-select" aria-label="Technician" value={params.get("assignee") ?? ""} onChange={(e) => update({ assignee: e.target.value || undefined, page: undefined })}>
              <option value="">Any technician</option>
              <option value="me">Me</option>
              <option value="none">Unassigned</option>
              {technicians.data?.filter((t) => t.id !== me?.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          )}
          <Select className="select-sm filter-select" aria-label="Location" value={params.get("locationId") ?? ""} onChange={(e) => update({ locationId: e.target.value || undefined, page: undefined })}>
            <option value="">Any location</option>
            {lookups?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
          <Select className="select-sm filter-select" aria-label="Category" value={params.get("categoryId") ?? ""} onChange={(e) => update({ categoryId: e.target.value || undefined, page: undefined })}>
            <option value="">Any category</option>
            {lookups?.categories.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
          <Input type="date" className="input-sm filter-select" aria-label="Created from" title="Created from" value={(params.get("createdFrom") ?? "").slice(0, 10)}
            onChange={(e) => update({ createdFrom: e.target.value ? new Date(e.target.value + "T00:00:00").toISOString() : undefined, page: undefined })} />
          <Input type="date" className="input-sm filter-select" aria-label="Created to" title="Created to" value={(params.get("createdTo") ?? "").slice(0, 10)}
            onChange={(e) => update({ createdTo: e.target.value ? new Date(e.target.value + "T23:59:59").toISOString() : undefined, page: undefined })} />
          <Button size="sm" variant="ghost" icon={<Filter />} aria-expanded={showAdvanced} aria-controls="adv-filters" onClick={() => setShowAdvanced(!showAdvanced)}>
            More filters{advancedCount > 0 && <span className="count-pill">{advancedCount}</span>}
          </Button>
          {(activeFilters > 0 || search) && (
            <Button size="sm" variant="ghost" icon={<X />} onClick={() => { setSearch(""); update(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined]))); }}>Clear</Button>
          )}
          <span className="muted xsmall row" style={{ marginLeft: "auto" }} aria-live="polite">
            {tickets.loading && !tickets.initialLoading ? <span className="spinner" aria-hidden /> : null}
            <span className="hide-sm">Updated <RelTime iso={new Date(lastLoaded).toISOString()} now={now} /></span>
            <Button size="sm" variant="ghost" icon={<RefreshCw />} aria-label="Refresh now" onClick={() => void refresh()} />
          </span>
        </div>

        {showAdvanced && (
          <div className="adv-filters" id="adv-filters" role="group" aria-label="More filters">
            <Select className="select-sm" aria-label="Tag" value={params.get("tag") ?? ""} onChange={(e) => update({ tag: e.target.value || undefined, page: undefined })}>
              <option value="">Any tag</option>
              {allTags.data?.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <Input className="input-sm" aria-label="Incident number" placeholder="Incident, e.g. INC-1002" defaultValue={params.get("incident") ?? ""}
              onBlur={(e) => update({ incident: e.target.value.trim() || undefined, page: undefined })} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            <Select className="select-sm" aria-label="Service level" value={params.get("sla") ?? ""} onChange={(e) => update({ sla: e.target.value || undefined, page: undefined })}>
              <option value="">Any service level</option>
              <option value="breached">Past resolution target</option>
              <option value="paused">Clock paused</option>
              <option value="escalated">Escalated</option>
            </Select>
            <Select className="select-sm" aria-label="Approval" value={params.get("approval") ?? ""} onChange={(e) => update({ approval: e.target.value || undefined, page: undefined })}>
              <option value="">Any approval state</option>
              <option value="Pending">Waiting for approval</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </Select>
            <Input className="input-sm" aria-label="Production line contains" placeholder="Production line" defaultValue={params.get("productionLine") ?? ""}
              onBlur={(e) => update({ productionLine: e.target.value.trim() || undefined, page: undefined })} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            <Input type="date" className="input-sm" aria-label="Updated from" title="Updated from" value={(params.get("updatedFrom") ?? "").slice(0, 10)}
              onChange={(e) => update({ updatedFrom: e.target.value ? new Date(e.target.value + "T00:00:00").toISOString() : undefined, page: undefined })} />
            <Input type="date" className="input-sm" aria-label="Updated to" title="Updated to" value={(params.get("updatedTo") ?? "").slice(0, 10)}
              onChange={(e) => update({ updatedTo: e.target.value ? new Date(e.target.value + "T23:59:59").toISOString() : undefined, page: undefined })} />
          </div>
        )}

        {selected.size > 0 && (
          <div className="bulk-bar" role="region" aria-label="Bulk actions">
            <strong>{selected.size} selected</strong>
            <Button size="sm" icon={<UserCheck />} onClick={() => void bulkAssign(me!.id, "you")}>Assign to me</Button>
            <Select className="select-sm filter-select" aria-label="Assign selected to" value={bulkTech} onChange={(e) => setBulkTech(e.target.value)}>
              <option value="">Assign to…</option>
              {technicians.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="none">Unassign</option>
            </Select>
            <Button size="sm" variant="primary" icon={<Users />} disabled={!bulkTech}
              onClick={() => void bulkAssign(bulkTech === "none" ? null : Number(bulkTech), techName(bulkTech))}>Apply</Button>
            <span className="hide-sm muted" aria-hidden>|</span>
            <Select className="select-sm filter-select" aria-label="Change selected tickets" value={bulkChange} onChange={(e) => setBulkChange(e.target.value)}>
              <option value="">Change…</option>
              <optgroup label="Set status">{lookups?.statuses.filter((x) => x.value !== "Closed").map((x) => <option key={x.value} value={`status:${x.value}`}>{x.label}</option>)}</optgroup>
              <optgroup label="Set priority">{lookups?.priorities.map((x) => <option key={x.value} value={`priority:${x.value}`}>{x.label}</option>)}</optgroup>
              <optgroup label="Set category">{lookups?.categories.map((x) => <option key={x.id} value={`category:${x.id}`}>{x.name}</option>)}</optgroup>
            </Select>
            <Button size="sm" variant="primary" icon={<CheckSquare />} disabled={!bulkChange} onClick={() => void applyChange()}>Update</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
          </div>
        )}

        {tickets.initialLoading ? <SkeletonRows rows={8} cols={7} />
          : tickets.error ? <ErrorState error={tickets.error} onRetry={tickets.reload} />
          : items.length === 0 ? (
            <EmptyState icon={preset === "favorites" ? <Star /> : undefined} title={search || activeFilters > (preset === "favorites" || preset === "watching" ? 1 : 0) ? "No tickets match these filters" : preset === "critical" ? "No critical incidents" : preset === "unassigned" ? "Every ticket has an owner" : preset === "favorites" ? "No favourite tickets yet" : preset === "watching" ? "You're not watching any tickets" : "No tickets here"}>
              {preset === "favorites" ? "Star a ticket (or press s on it) to keep it here." : preset === "watching" ? "Use Watch on a ticket to follow it here." : search || activeFilters ? "Try removing a filter or searching for something else." : "New tickets appear here automatically."}
            </EmptyState>
          ) : (
            <>
              <div className="table-wrap table-desktop">
                <table className="table" aria-label={title}>
                  <thead>
                    <tr>
                      <th className="col-check"><input type="checkbox" aria-label="Select all on this page" checked={allSelected}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((t) => t.number)))} /></th>
                      <th><SortHeader label="ID" field="number" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Subject" field="subject" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Requester" field="requester" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th className="hide-lg"><SortHeader label="Location" field="location" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Priority" field="priority" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Status" field="status" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Assigned to" field="assignee" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th className="hide-lg"><SortHeader label="Created" field="created" sort={sort} dir={dir} onSort={onSort} /></th>
                      <th><SortHeader label="Updated" field="updated" sort={sort} dir={dir} onSort={onSort} /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((t) => (
                      <tr key={t.number} data-testid={`row-${t.number}`}
                        className={["clickable", t.priority === "P1Critical" && "row-critical", selected.has(t.number) && "selected"].filter(Boolean).join(" ")}
                        onClick={(e) => { if (!(e.target as HTMLElement).closest("input,button,a,select")) navigate(`/desk/tickets/${t.number}`); }}>
                        <td className="col-check"><input type="checkbox" aria-label={`Select ${t.displayNumber}`} checked={selected.has(t.number)} onChange={() => toggle(t.number)} /></td>
                        <td className="col-num"><span className="ticket-id">{t.displayNumber}</span></td>
                        <td style={{ maxWidth: 360 }}>
                          <Link className="ticket-link truncate" style={{ display: "block" }} to={`/desk/tickets/${t.number}`} title={t.subject}>{t.subject}</Link>
                          <span className="muted xsmall row" style={{ gap: 4, flexWrap: "wrap" }}>{t.isProductionRelated && <Factory size={12} aria-label="Production-related" />}{t.category}<span className="show-lg">· {t.location}</span>
                            {t.incidentNumber && <Link to={`/desk/incidents/${t.incidentNumber}`} className="badge badge-brand"><TriangleAlert aria-hidden />INC-{t.incidentNumber}</Link>}
                            {t.approvalState === "Pending" && <span className="badge badge-neutral">Awaiting approval</span>}
                            {(t.escalationLevel ?? 0) > 0 && <span className="badge badge-danger">Escalated</span>}
                            {t.tags && t.tags.length > 0 && <span className="ticket-tags">{t.tags.slice(0, 3).map((x) => <span key={x} className="tag">{x}</span>)}</span>}
                          </span>
                        </td>
                        <td className="nowrap">{t.requester.name}</td>
                        <td className="hide-lg nowrap">{t.location}</td>
                        <td><PriorityBadge priority={t.priority} /></td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            <StatusBadge status={t.status} label={t.statusLabel} />
                            {t.isOverdue && <span className="badge badge-danger" title="Past its resolution target"><AlarmClock aria-hidden />Overdue</span>}
                            {t.isPaused && <span className="badge badge-neutral" title="The SLA clock is paused"><PauseCircle aria-hidden />Paused</span>}
                          </div>
                        </td>
                        <td className="nowrap">
                          {t.assignee ? t.assignee.name
                            : t.status === "Closed" ? <span className="muted">—</span>
                            : <Button size="sm" variant="ghost" icon={<UserCheck />} onClick={() => void assignToMe(t)}>Assign to me</Button>}
                        </td>
                        <td className="hide-lg nowrap muted"><RelTime iso={t.createdAt} now={now} /></td>
                        <td className="nowrap muted"><RelTime iso={t.updatedAt} now={now} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-list">
                {items.map((t) => (
                  <div key={t.number} className={["ticket-card", t.priority === "P1Critical" && "row-critical"].filter(Boolean).join(" ")}>
                    <div className="spread">
                      <label className="row"><input type="checkbox" aria-label={`Select ${t.displayNumber}`} checked={selected.has(t.number)} onChange={() => toggle(t.number)} />
                        <span className="ticket-id">{t.displayNumber}</span></label>
                      <PriorityBadge priority={t.priority} compact />
                    </div>
                    <Link to={`/desk/tickets/${t.number}`} className="ticket-link" style={{ display: "block", margin: "4px 0" }}><strong>{t.subject}</strong></Link>
                    <div className="meta">
                      <StatusBadge status={t.status} label={t.statusLabel} />
                      {t.isOverdue && <span className="badge badge-danger">Overdue</span>}
                      <span>{t.requester.name} · {t.location}</span>
                      <span>{t.assignee ? `Assigned: ${t.assignee.name}` : "Unassigned"}</span>
                      <span>Updated <RelTime iso={t.updatedAt} now={now} /></span>
                    </div>
                    {!t.assignee && t.status !== "Closed" && <Button size="sm" icon={<UserCheck />} style={{ marginTop: 8 }} onClick={() => void assignToMe(t)}>Assign to me</Button>}
                  </div>
                ))}
              </div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={tickets.data!.totalCount} onPage={(p) => update({ page: String(p) })} />
            </>
          )}
      </section>

      <Dialog open={resolveNotes !== null} onClose={() => setResolveNotes(null)} title={`Resolve ${selected.size} tickets`} labelledBy="bulk-resolve-title"
        actions={<><Button onClick={() => setResolveNotes(null)}>Cancel</Button>
          <Button variant="primary" disabled={(resolveNotes ?? "").trim().length < 3} onClick={() => void applyChange((resolveNotes ?? "").trim())}>Resolve tickets</Button></>}>
        <div className="stack">
          <p>Tickets that already have resolution notes keep them; the others get these notes. Every requester can see resolution notes.</p>
          <Field label="Resolution notes">{(id) => <TextArea id={id} rows={4} maxLength={4000} value={resolveNotes ?? ""} autoFocus onChange={(e) => setResolveNotes(e.target.value)} />}</Field>
        </div>
      </Dialog>

      <Dialog open={saveOpen} onClose={() => setSaveOpen(false)} title="Save this view" labelledBy="save-view-title"
        actions={<><Button onClick={() => setSaveOpen(false)}>Cancel</Button><Button variant="primary" icon={<Bookmark />} disabled={!viewName.trim()} onClick={() => void saveView()}>Save view</Button></>}>
        <div className="stack">
          <p>Saves the current tab, filters, search and sort so you can come back to them.</p>
          <Field label="Name" error={viewError}>
            {(id, d) => <Input id={id} aria-describedby={d} value={viewName} maxLength={80} autoFocus placeholder="e.g. Columbus label printers"
              onChange={(e) => { setViewName(e.target.value); setViewError(undefined); }} onKeyDown={(e) => { if (e.key === "Enter" && viewName.trim()) void saveView(); }} />}
          </Field>
          <label className="check"><input type="checkbox" checked={viewShared} onChange={(e) => setViewShared(e.target.checked)} />Share with all of IT as a team view</label>
          <p className="muted xsmall">{viewShared ? "Everyone in IT will see this view. Only you (and administrators) can delete it." : "Only you can see this view."}</p>
        </div>
      </Dialog>
    </div>
  );
}
