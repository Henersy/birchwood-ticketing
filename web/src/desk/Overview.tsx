import { History, Megaphone, AlarmClock, CheckCircle2, Clock, Hourglass, Inbox, ListTodo, RefreshCw, Siren, UserCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSession } from "../auth/session";
import { Banner, Button, EmptyState, ErrorState, InternalBadge, PageHeader, Panel, RelTime, Skeleton, SlaTimer, StatusBadge } from "../components/ui";
import { useDocumentTitle, useNow } from "../lib/hooks";
import { useEffect, useState } from "react";
import { useDashboard } from "./DeskLayout";
import { api } from "../api/api";
import { useAsync } from "../lib/hooks";
import { useLive } from "../lib/realtime";
import { IncidentStatusPill } from "./Incidents";

function Metric({ label, value, to, icon, tone, testId }: { label: string; value: number | undefined; to: string; icon: ReactNode; tone?: "critical" | "warn"; testId: string }) {
  const cls = ["metric", tone === "critical" && (value ?? 0) > 0 && "metric-critical", tone === "warn" && (value ?? 0) > 0 && "metric-warn"].filter(Boolean).join(" ");
  return (
    <Link to={to} className={cls} data-testid={testId}>
      <span className="metric-label">{icon}{label}</span>
      {value === undefined ? <Skeleton width={48} height={28} /> : <span className="metric-value">{value}</span>}
    </Link>
  );
}

export function Overview() {
  useDocumentTitle("Overview");
  const { me } = useSession();
  const dash = useDashboard();
  const now = useNow();
  const d = dash.data;
  const [pollMs, setPollMs] = useState(60_000);
  const incidents = useAsync(() => api().incidents({ status: "active", pageSize: 10 }), [], pollMs);
  const recent = useAsync(() => api().recent(), []);
  const live = useLive(["incidentChanged"], () => incidents.reload(), { pollMs: 60_000 });
  useEffect(() => setPollMs(live), [live]);
  if (dash.error && !d) return <div className="page"><div className="panel"><ErrorState error={dash.error} onRetry={dash.reload} /></div></div>;
  const maxLoad = Math.max(1, ...(d?.workload.map((w) => w.open) ?? [1]));

  return (
    <div className="page stack-lg">
      <PageHeader title="Overview" description={`Welcome back, ${me?.displayName.split(" ")[0]}. Figures update automatically.`}
        actions={<Button size="sm" variant="ghost" icon={<RefreshCw />} onClick={() => void dash.reload()}>Refresh</Button>} />

      {d && d.critical > 0 && (
        <Banner kind="critical" icon={<Siren aria-hidden />} title={`${d.critical} critical incident${d.critical > 1 ? "s" : ""} open.`}
          action={<Link to="/desk/critical" className="btn btn-sm" style={{ background: "#fff", color: "var(--brand)", borderColor: "#fff" }}>View critical</Link>}>
          Production or shipping may be affected.
        </Banner>
      )}

      <div className="metric-grid">
        <Metric testId="m-mine" label="Assigned to me" value={d?.assignedToMe} to="/desk/mine" icon={<UserCheck />} />
        <Metric testId="m-unassigned" label="Unassigned" value={d?.unassigned} to="/desk/unassigned" icon={<Inbox />} tone="warn" />
        <Metric testId="m-open" label="All open" value={d?.allOpen} to="/desk/tickets" icon={<ListTodo />} />
        <Metric testId="m-critical" label="Critical incidents" value={d?.critical} to="/desk/critical" icon={<Siren />} tone="critical" />
        <Metric testId="m-waiting" label="Waiting on requester" value={d?.waitingOnRequester} to="/desk/tickets?view=waiting" icon={<Hourglass />} />
        <Metric testId="m-overdue" label="Overdue" value={d?.overdue} to="/desk/tickets?view=overdue" icon={<AlarmClock />} tone="warn" />
        <Metric testId="m-resolved" label="Resolved today" value={d?.resolvedToday} to="/desk/tickets?view=resolved-today" icon={<CheckCircle2 />} />
        <Metric testId="m-recent" label="Updated in 24 h" value={d?.recentlyUpdated} to="/desk/tickets?view=recent" icon={<Clock />} />
      </div>

      <div className="two-col">
        <div className="stack-lg">
          <Panel title="Critical incidents" id="crit" flush actions={<Link to="/desk/critical" className="btn btn-ghost btn-sm">Open queue</Link>}>
            {!d ? <div className="stack" style={{ padding: 16 }}><Skeleton /><Skeleton /></div>
              : d.criticalTickets.length === 0 ? <EmptyState icon={<CheckCircle2 />} title="No critical incidents">Nothing is stopping production or shipping right now.</EmptyState>
              : (
                <div className="list">
                  {d.criticalTickets.map((t) => (
                    <Link key={t.number} to={`/desk/tickets/${t.number}`} className="list-item" style={{ boxShadow: "inset 3px 0 0 var(--brand)" }}>
                      <div className="grow">
                        <div className="truncate"><span className="ticket-id">{t.displayNumber}</span> · <strong>{t.subject}</strong></div>
                        <div className="muted xsmall">{t.location} · {t.requester.name} · {t.assignee ? `Assigned to ${t.assignee.name}` : "Unassigned"}</div>
                      </div>
                      <div className="hide-sm"><SlaTimer due={t.resolutionDueAt} start={t.createdAt} now={now} /></div>
                      <StatusBadge status={t.status} label={t.statusLabel} />
                    </Link>
                  ))}
                </div>
              )}
          </Panel>

          <Panel title="Active incidents" id="incidents" flush actions={<Link to="/desk/incidents" className="btn btn-ghost btn-sm">All incidents</Link>}>
            {!incidents.data ? <div className="stack" style={{ padding: 16 }}><Skeleton /></div>
              : incidents.data.items.length === 0 ? <EmptyState icon={<Megaphone />} title="No active incidents">Declare one from a ticket when several people are hit by the same outage.</EmptyState>
              : (
                <div className="list">
                  {incidents.data.items.map((i) => (
                    <Link key={i.number} to={`/desk/incidents/${i.number}`} className="list-item" style={i.isMajor ? { boxShadow: "inset 3px 0 0 var(--brand)" } : undefined}>
                      <div className="grow">
                        <div className="truncate"><span className="ticket-id">{i.displayNumber}</span> · <strong>{i.title}</strong>{i.isMajor && <> <span className="badge badge-critical">Major</span></>}</div>
                        <div className="muted xsmall truncate">{i.locations.join(", ") || "No sites listed"} · {i.linkedTickets} linked ticket{i.linkedTickets === 1 ? "" : "s"} · {i.owner ? `Owner ${i.owner.name}` : "No owner"}</div>
                      </div>
                      <IncidentStatusPill status={i.status} label={i.statusLabel} />
                    </Link>
                  ))}
                </div>
              )}
          </Panel>

          <Panel title="Recent activity" id="activity" flush>
            {!d ? <div className="stack" style={{ padding: 16 }}><Skeleton /><Skeleton /><Skeleton /></div>
              : d.recentActivity.length === 0 ? <EmptyState title="No activity yet" />
              : (
                <div className="list">
                  {d.recentActivity.map((a) => (
                    <Link key={a.id} to={`/desk/tickets/${a.ticketNumber}`} className="list-item">
                      <div className="grow">
                        <div className="truncate small">{a.description}</div>
                        <div className="muted xsmall truncate"><span className="ticket-id">{a.displayNumber}</span> · {a.subject}</div>
                      </div>
                      {a.isInternal && <InternalBadge>IT only</InternalBadge>}
                      <span className="muted xsmall nowrap"><RelTime iso={a.createdAt} now={now} /></span>
                    </Link>
                  ))}
                </div>
              )}
          </Panel>
        </div>

        <Panel title="Technician workload" id="workload">
          {!d ? <div className="stack"><Skeleton /><Skeleton /><Skeleton /></div>
            : d.workload.length === 0 ? <EmptyState title="No technicians" />
            : (
              <div className="stack">
                <div className="bars" role="table" aria-label="Open tickets per technician">
                  {d.workload.map((w) => (
                    <Link key={w.technicianId} role="row" className="bar-row" to={`/desk/tickets?assignee=${w.technicianId}`} style={{ color: "var(--text)" }}>
                      <span role="cell" className="truncate">{w.availability && <span className={`avail avail-${w.availability}`} title={w.availability}><span className="sr-only">{w.availability}</span></span>} {w.name}</span>
                      <span role="cell" className="bar-track" aria-label={`${w.open} open, ${w.critical} critical, ${w.overdue} overdue`}>
                        <span className="bar-fill crit" style={{ width: `${(w.critical / maxLoad) * 100}%` }} />
                        <span className="bar-fill over" style={{ width: `${(Math.max(0, w.overdue - w.critical) / maxLoad) * 100}%` }} />
                        <span className="bar-fill" style={{ width: `${(Math.max(0, w.open - Math.max(w.critical, w.overdue)) / maxLoad) * 100}%` }} />
                      </span>
                      <span role="cell" className="nowrap" style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{w.open}</span>
                    </Link>
                  ))}
                </div>
                <div className="legend"><span><i style={{ background: "var(--brand)" }} />Critical</span><span><i style={{ background: "var(--warning)" }} />Overdue</span><span><i style={{ background: "var(--text-3)" }} />Other open</span></div>
                {d.unassigned > 0 && <p className="small"><Link to="/desk/unassigned">{d.unassigned} unassigned</Link> waiting for an owner.</p>}
              </div>
            )}
        </Panel>

        <Panel title="Recently viewed" id="recently-viewed" flush>
          {!recent.data ? <div className="stack" style={{ padding: 16 }}><Skeleton /></div>
            : recent.data.length === 0 ? <EmptyState icon={<History />} title="Nothing yet">Tickets you open show up here.</EmptyState>
            : (
              <div className="list">
                {recent.data.slice(0, 8).map((r) => (
                  <Link key={r.ticket.number} to={`/desk/tickets/${r.ticket.number}`} className="list-item">
                    <div className="grow truncate small"><span className="ticket-id">{r.ticket.displayNumber}</span> · {r.ticket.subject}</div>
                    <span className="muted xsmall nowrap"><RelTime iso={r.viewedAt} now={now} /></span>
                  </Link>
                ))}
              </div>
            )}
        </Panel>
      </div>
    </div>
  );
}
