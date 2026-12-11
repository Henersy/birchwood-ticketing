import { ArrowRight, Clock, Mail, Phone, Plus, TicketCheck } from "lucide-react";
import { Link } from "react-router";
import { api } from "../api/api";
import { useSession } from "../auth/session";
import { EmptyState, ErrorState, Panel, PriorityBadge, RelTime, Skeleton, StatusBadge } from "../components/ui";
import { useAsync, useDocumentTitle, useNow } from "../lib/hooks";
import { COMMON_ISSUES } from "./common";

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function PortalHome() {
  useDocumentTitle("Home");
  const { me } = useSession();
  const now = useNow();
  const open = useAsync(() => api().listTickets({ view: "open", pageSize: 1 }), [], 60_000);
  const recent = useAsync(() => api().listTickets({ view: "all", sort: "created", pageSize: 5 }), [], 60_000);
  const firstName = me?.displayName.split(" ")[0] ?? "";

  return (
    <div className="page stack-lg" style={{ maxWidth: 1180 }}>
      <section className="hero">
        <div>
          <h1>{greeting(new Date(now))}, {firstName}</h1>
          <p>Something not working? Tell IT and we'll take it from there.</p>
        </div>
        <Link to="/submit" className="btn btn-primary btn-lg"><Plus aria-hidden />Submit a ticket</Link>
      </section>

      <div className="two-col">
        <div className="stack-lg">
          <Panel title="Common problems" id="common">
            <div className="tile-grid">
              {COMMON_ISSUES.map((i) => (
                <Link key={i.key} to={`/submit?issue=${i.key}`} className="tile">
                  <span className="tile-icon"><i.icon aria-hidden /></span>
                  <span>{i.label}</span>
                </Link>
              ))}
            </div>
          </Panel>

          <Panel title="Recently submitted" id="recent" flush
            actions={<Link to="/tickets" className="btn btn-ghost btn-sm">All my tickets<ArrowRight aria-hidden /></Link>}>
            {recent.initialLoading ? <div className="stack" style={{ padding: 16 }}><Skeleton /><Skeleton /><Skeleton /></div>
              : recent.error ? <ErrorState error={recent.error} onRetry={recent.reload} />
              : recent.data!.items.length === 0 ? (
                <EmptyState icon={<TicketCheck />} title="No tickets yet">When you submit a ticket, you can follow its progress here.</EmptyState>
              ) : (
                <div className="list">
                  {recent.data!.items.map((t) => (
                    <Link key={t.number} to={`/tickets/${t.number}`} className="list-item">
                      <div className="grow">
                        <div className="truncate"><span className="ticket-id">{t.displayNumber}</span> · <strong>{t.subject}</strong></div>
                        <div className="muted xsmall">
                          Submitted <RelTime iso={t.createdAt} now={now} />{t.assignee ? ` · ${t.assignee.name} is handling this` : " · Waiting for a technician"}
                        </div>
                      </div>
                      {t.priority === "P1Critical" && <PriorityBadge priority={t.priority} compact />}
                      <StatusBadge status={t.status} label={t.statusLabel} />
                    </Link>
                  ))}
                </div>
              )}
          </Panel>
        </div>

        <div className="stack-lg">
          <Panel title="Your open tickets" id="open-count">
            {open.initialLoading ? <Skeleton height={36} width={60} /> : (
              <Link to="/tickets" className="row" style={{ color: "var(--text)" }}>
                <span className="metric-value" data-testid="active-count">{open.data?.totalCount ?? 0}</span>
                <span className="muted">{open.data?.totalCount === 1 ? "ticket is" : "tickets are"} open</span>
              </Link>
            )}
          </Panel>

          <Panel title="Contact IT" id="contact">
            <div className="stack small">
              <div className="row"><Phone size={16} className="muted" aria-hidden /><span><strong>Help Desk phone:</strong> ext. 0000 <span className="muted">(placeholder)</span></span></div>
              <div className="row"><Mail size={16} className="muted" aria-hidden /><span><strong>Email:</strong> it-helpdesk@example.invalid <span className="muted">(placeholder)</span></span></div>
              <div className="row"><Clock size={16} className="muted" aria-hidden /><span><strong>Hours:</strong> to be confirmed by IT</span></div>
              <p className="muted xsmall">If a production line or shipping is stopped, submit a ticket marked "Production or shipping is stopped" and also call IT.</p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
