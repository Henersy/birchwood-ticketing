import { AlarmClock, Bookmark, BookmarkPlus, Factory, RefreshCw, Trash2, UserCheck, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, displayMessage } from "../api/api";
import type { TicketQuery, TicketSummary } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useConfirm, useToast } from "../components/feedback";
import {
  Button, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, PriorityBadge, RelTime, SearchBox, Select, SkeletonRows, SortHeader, StatusBadge,
} from "../components/ui";
import { useAsync, useDebounced, useDocumentTitle, useNow } from "../lib/hooks";
import { useDashboard } from "./DeskLayout";

type Preset = "open" | "mine" | "unassigned" | "critical";
const PRESETS: Record<Preset, { title: string; description: string }> = {
  open: { title: "All tickets", description: "Every ticket in the help desk. Refreshes automatically." },
  mine: { title: "My tickets", description: "Open tickets assigned to you." },
  unassigned: { title: "Unassigned", description: "Open tickets waiting for an owner." },
  critical: { title: "Critical incidents", description: "Open P1 tickets: production or shipping stopped, or a site-wide outage." },
};
const TABS = [
  { key: "open", label: "Open" }, { key: "waiting", label: "Waiting on requester" }, { key: "overdue", label: "Overdue" },
  { key: "resolved-today", label: "Resolved today" }, { key: "recent", label: "Updated in 24 h" }, { key: "all", label: "All" },
];
const FILTER_KEYS = ["q", "status", "priority", "assignee", "categoryId", "locationId", "departmentId", "createdFrom", "createdTo"] as const;
const PAGE_SIZE = 25;

export function TicketQueue({ preset }: { preset: Preset }) {
  const { title, description } = PRESETS[preset];
  useDocumentTitle(title);
  const { lookups, me } = useSession();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow(15_000);
  const dash = useDashboard();

  const view = preset === "open" ? params.get("view") ?? "open" : preset;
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
      if (v) (q as Record<string, string | number>)[k] = k.endsWith("Id") ? Number(v) : v;
    }
    return q;
  }, [params, view, sort, dir, page]);

  const tickets = useAsync(() => api().listTickets(query), [JSON.stringify(query)], 30_000);
  const technicians = useAsync(() => api().technicians(), []);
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

  // ---------- Saved views ----------
  const currentQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (preset === "open" && params.get("view")) p.set("view", params.get("view")!);
    for (const k of [...FILTER_KEYS, "sort", "dir"]) { const v = params.get(k); if (v) p.set(k, v); }
    if (preset !== "open") p.set("view", preset);
    return [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  }, [params, preset]);
  const activeView = views.data?.find((v) => v.query === currentQuery);
  const [saveOpen, setSaveOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [viewError, setViewError] = useState<string>();
  const saveView = async () => {
    try {
      await api().saveView(viewName.trim(), currentQuery);
      toast.success(`Saved view "${viewName.trim()}".`);
      setSaveOpen(false); setViewName(""); await views.reload();
    } catch (e) { setViewError(displayMessage(e)); }
  };
  const deleteView = async () => {
    if (!activeView || !await confirm({ title: `Delete "${activeView.name}"?`, body: "This removes the saved view for you only. No tickets are changed.", confirmLabel: "Delete view", danger: true })) return;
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
            {views.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>
          {activeView
            ? <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => void deleteView()}>Delete view</Button>
            : <Button size="sm" icon={<BookmarkPlus />} onClick={() => { setViewError(undefined); setSaveOpen(true); }}>Save view</Button>}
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
          {(activeFilters > 0 || search) && (
            <Button size="sm" variant="ghost" icon={<X />} onClick={() => { setSearch(""); update(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined]))); }}>Clear</Button>
          )}
          <span className="muted xsmall row" style={{ marginLeft: "auto" }} aria-live="polite">
            {tickets.loading && !tickets.initialLoading ? <span className="spinner" aria-hidden /> : null}
            <span className="hide-sm">Updated <RelTime iso={new Date(lastLoaded).toISOString()} now={now} /></span>
            <Button size="sm" variant="ghost" icon={<RefreshCw />} aria-label="Refresh now" onClick={() => void refresh()} />
          </span>
        </div>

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
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
          </div>
        )}

        {tickets.initialLoading ? <SkeletonRows rows={8} cols={7} />
          : tickets.error ? <ErrorState error={tickets.error} onRetry={tickets.reload} />
          : items.length === 0 ? (
            <EmptyState title={search || activeFilters ? "No tickets match these filters" : preset === "critical" ? "No critical incidents" : preset === "unassigned" ? "Every ticket has an owner" : "No tickets here"}>
              {search || activeFilters ? "Try removing a filter or searching for something else." : "New tickets appear here automatically."}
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
                          <span className="muted xsmall row" style={{ gap: 4 }}>{t.isProductionRelated && <Factory size={12} aria-label="Production-related" />}{t.category}<span className="show-lg">· {t.location}</span></span>
                        </td>
                        <td className="nowrap">{t.requester.name}</td>
                        <td className="hide-lg nowrap">{t.location}</td>
                        <td><PriorityBadge priority={t.priority} /></td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            <StatusBadge status={t.status} label={t.statusLabel} />
                            {t.isOverdue && <span className="badge badge-danger" title="Past its resolution target"><AlarmClock aria-hidden />Overdue</span>}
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

      <Dialog open={saveOpen} onClose={() => setSaveOpen(false)} title="Save this view" labelledBy="save-view-title"
        actions={<><Button onClick={() => setSaveOpen(false)}>Cancel</Button><Button variant="primary" icon={<Bookmark />} disabled={!viewName.trim()} onClick={() => void saveView()}>Save view</Button></>}>
        <div className="stack">
          <p>Saves the current tab, filters, search and sort so you can come back to them. Only you can see your saved views.</p>
          <Field label="Name" error={viewError}>
            {(id, d) => <Input id={id} aria-describedby={d} value={viewName} maxLength={80} autoFocus placeholder="e.g. Plant 1 label printers"
              onChange={(e) => { setViewName(e.target.value); setViewError(undefined); }} onKeyDown={(e) => { if (e.key === "Enter" && viewName.trim()) void saveView(); }} />}
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
