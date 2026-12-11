import { Plus, TicketCheck } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api/api";
import { EmptyState, ErrorState, PageHeader, Pagination, PriorityBadge, RelTime, SearchBox, SkeletonRows, StatusBadge } from "../components/ui";
import { useAsync, useDebounced, useDocumentTitle, useNow } from "../lib/hooks";

const TABS = [
  { key: "open", label: "Open" },
  { key: "resolved", label: "Resolved" },
  { key: "all", label: "All" },
] as const;

export function MyTickets() {
  useDocumentTitle("My tickets");
  const [params, setParams] = useSearchParams();
  const view = (params.get("view") ?? "open") as (typeof TABS)[number]["key"];
  const page = Number(params.get("page") ?? 1);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const q = useDebounced(search.trim(), 300);
  const navigate = useNavigate();
  const now = useNow();
  const pageSize = 15;

  const result = useAsync(() => api().listTickets({ view, q: q || undefined, page, pageSize, sort: "updated" }), [view, q, page], 60_000);
  const set = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    setParams(p, { replace: true });
  };

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <PageHeader title="My tickets" description="Everything you've reported to IT, newest activity first."
        actions={<Link to="/submit" className="btn btn-primary"><Plus aria-hidden />Submit a ticket</Link>} />
      <section className="panel">
        <div className="view-tabs" role="tablist" aria-label="Ticket status">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" className="view-tab" aria-selected={view === t.key}
              onClick={() => set({ view: t.key, page: undefined })}>{t.label}</button>
          ))}
        </div>
        <div className="toolbar">
          <SearchBox value={search} onChange={(v) => { setSearch(v); set({ q: v || undefined, page: undefined }); }}
            placeholder="Search by ticket number or words in the title" label="Search my tickets" />
        </div>
        {result.initialLoading ? <SkeletonRows rows={5} cols={4} />
          : result.error ? <ErrorState error={result.error} onRetry={result.reload} />
          : result.data!.items.length === 0 ? (
            <EmptyState icon={<TicketCheck />} title={q ? "No tickets match your search" : view === "open" ? "No open tickets" : "No tickets here"}
              action={!q && view === "open" ? <Link to="/submit" className="btn btn-primary">Submit a ticket</Link> : undefined}>
              {q ? "Try a different word or the ticket number (for example BW-10012)." : view === "open" ? "Good news: nothing is waiting on IT right now." : undefined}
            </EmptyState>
          ) : (
            <>
              <div className="table-wrap table-desktop">
                <table className="table">
                  <thead><tr><th>Ticket</th><th>Subject</th><th>Status</th><th>Assigned to</th><th>Submitted</th><th>Last update</th></tr></thead>
                  <tbody>
                    {result.data!.items.map((t) => (
                      <tr key={t.number} className={["clickable", t.priority === "P1Critical" && "row-critical"].filter(Boolean).join(" ")}
                        onClick={() => navigate(`/tickets/${t.number}`)}>
                        <td className="col-num"><span className="ticket-id">{t.displayNumber}</span></td>
                        <td><Link className="ticket-link" to={`/tickets/${t.number}`} onClick={(e) => e.stopPropagation()}>{t.subject}</Link>
                          {t.priority === "P1Critical" && <> <PriorityBadge priority={t.priority} compact /></>}</td>
                        <td><StatusBadge status={t.status} label={t.statusLabel} />{t.approvalState === "Pending" && <> <span className="badge badge-neutral">Awaiting approval</span></>}</td>
                        <td>{t.assignee?.name ?? <span className="muted">Not yet assigned</span>}</td>
                        <td className="nowrap"><RelTime iso={t.createdAt} now={now} /></td>
                        <td className="nowrap"><RelTime iso={t.updatedAt} now={now} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-list">
                {result.data!.items.map((t) => (
                  <Link key={t.number} to={`/tickets/${t.number}`} className={["ticket-card", t.priority === "P1Critical" && "row-critical"].filter(Boolean).join(" ")}>
                    <div className="spread"><span className="ticket-id">{t.displayNumber}</span><StatusBadge status={t.status} label={t.statusLabel} /></div>
                    <strong>{t.subject}</strong>
                    <div className="meta"><span>{t.assignee ? `With ${t.assignee.name}` : "Not yet assigned"}</span><span>Updated <RelTime iso={t.updatedAt} now={now} /></span></div>
                  </Link>
                ))}
              </div>
              <Pagination page={page} pageSize={pageSize} total={result.data!.totalCount} onPage={(p) => set({ page: String(p) })} />
            </>
          )}
      </section>
    </div>
  );
}
