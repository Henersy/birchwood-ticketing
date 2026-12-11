import { Check, CheckSquare, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { api, displayMessage } from "../api/api";
import type { MyApproval } from "../api/types";
import { useToast } from "../components/feedback";
import { Banner, Button, EmptyState, ErrorState, Field, PageHeader, Panel, RelTime, SkeletonRows, TextArea } from "../components/ui";
import { formatDateTime } from "../lib/format";
import { useAsync, useDocumentTitle, useNow } from "../lib/hooks";
import { useLive } from "../lib/realtime";

/**
 * Approvals assigned to the signed-in person (e.g. a manager approving a new-starter request).
 * The server only lists approvals that are theirs, and only accepts a decision on the stage that is open.
 */
export function Approvals() {
  useDocumentTitle("Approvals");
  const inDesk = useLocation().pathname.startsWith("/desk");
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const now = useNow();
  const [pollMs, setPollMs] = useState(60_000);
  const list = useAsync(() => api().approvals(tab === "pending"), [tab], pollMs);
  const live = useLive(["approvalsChanged"], () => list.reload(), { pollMs: 60_000 });
  useEffect(() => setPollMs(live), [live]);

  return (
    <div className="page" style={{ maxWidth: 1000 }}>
      <PageHeader title="Approvals" description="Requests waiting for your decision. Approving lets IT start the work; IT still does everything by hand." />
      <section className="panel">
        <div className="view-tabs" role="tablist" aria-label="Approvals">
          <button type="button" role="tab" className="view-tab" aria-selected={tab === "pending"} onClick={() => setTab("pending")}>
            Waiting for me{tab === "pending" && list.data && <span className="count-pill">{list.data.length}</span>}</button>
          <button type="button" role="tab" className="view-tab" aria-selected={tab === "done"} onClick={() => setTab("done")}>Decided</button>
        </div>
        <div className="panel-body">
          {list.initialLoading ? <SkeletonRows rows={3} cols={3} />
            : list.error ? <ErrorState error={list.error} onRetry={list.reload} />
            : list.data!.length === 0 ? <EmptyState icon={<CheckSquare />} title={tab === "pending" ? "Nothing waiting for you" : "No decisions yet"}>
                {tab === "pending" ? "When someone needs your approval, it shows up here and in your notifications." : undefined}</EmptyState>
            : <div className="stack-lg">{list.data!.map((a) => <ApprovalCard key={a.approvalId} a={a} now={now} inDesk={inDesk} onDone={() => void list.reload()} />)}</div>}
        </div>
      </section>
    </div>
  );
}

function ApprovalCard({ a, now, inDesk, onDone }: { a: MyApproval; now: number; inDesk: boolean; onDone: () => void }) {
  const toast = useToast();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const decide = async (approve: boolean) => {
    if (!approve && comment.trim().length < 2) { setError("Say why you're rejecting it, so the requester knows what to do next."); return; }
    setBusy(approve ? "approve" : "reject");
    try {
      await api().decide(a.approvalId, approve, comment.trim() || undefined);
      toast.success(`${a.displayNumber} ${approve ? "approved" : "rejected"}.`);
      onDone();
    } catch (e) { setError(displayMessage(e)); } finally { setBusy(null); }
  };
  const pending = a.decision === "Pending";
  return (
    <Panel id={`approval-${a.approvalId}`} title={<span><span className="ticket-id">{a.displayNumber}</span> · {a.requestType}</span>}
      actions={<span className="muted xsmall">{a.stageName} · requested <RelTime iso={a.createdAt} now={now} /></span>}>
      <div className="stack" data-testid={`approval-${a.ticketNumber}`}>
        <p><strong>{a.requester.name}</strong>{a.requesterDepartment && <span className="muted"> · {a.requesterDepartment}</span>}</p>
        <dl className="props">
          {a.answers.map((x) => <span key={x.key} style={{ display: "contents" }}><dt>{x.label}</dt><dd className="pre-wrap">{x.value === "true" ? "Yes" : x.value ?? <span className="muted">—</span>}</dd></span>)}
        </dl>
        {inDesk && <Link to={`/desk/tickets/${a.ticketNumber}`} className="small">Open the ticket</Link>}
        {pending ? (
          <>
            {error && <Banner kind="error">{error}</Banner>}
            <Field label="Comment" optional hint="Needed if you reject. The requester sees it.">
              {(id, d) => <TextArea id={id} aria-describedby={d} rows={2} maxLength={2000} value={comment} onChange={(e) => { setComment(e.target.value); setError(undefined); }} />}
            </Field>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button icon={<X />} busy={busy === "reject"} onClick={() => void decide(false)}>Reject</Button>
              <Button variant="primary" icon={<Check />} busy={busy === "approve"} onClick={() => void decide(true)}>Approve</Button>
            </div>
          </>
        ) : (
          <p className="small"><span className={`badge ${a.decision === "Approved" ? "badge-success" : "badge-danger"}`}>{a.decision}</span>{" "}
            {a.decidedAt && formatDateTime(a.decidedAt)}{a.comment && <> · “{a.comment}”</>}</p>
        )}
      </div>
    </Panel>
  );
}
