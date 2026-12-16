import { CheckCircle2, ChevronLeft, RotateCcw, UserRound, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { ApprovalsPanel, IncidentStrip, RequestPanel } from "../desk/WorkspacePanels";
import { useLive, useWatchTicket } from "../lib/realtime";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, displayMessage } from "../api/api";
import type { TicketDetail } from "../api/types";
import { Dialog, useToast } from "../components/feedback";
import { Banner, Button, ErrorState, Field, Panel, PriorityBadge, RelTime, Skeleton, StatusBadge, TextArea } from "../components/ui";
import { formatDateTime } from "../lib/format";
import { useAsync, useDocumentTitle, useNow } from "../lib/hooks";
import { ActivityTimeline, AttachmentList, Composer, FilePicker, uploadAll } from "../tickets/parts";

const STATUS_HELP: Record<TicketDetail["status"], string> = {
  Open: "IT has your ticket and will pick it up soon.",
  InProgress: "A technician is working on this.",
  WaitingOnRequester: "IT needs something from you. Please reply below.",
  Resolved: "IT believes this is fixed. If it isn't, you can reopen it.",
  Closed: "This ticket is closed. If the problem comes back, please submit a new ticket.",
};

export function TicketView() {
  const number = Number(useParams().number);
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const [pollMs, setPollMs] = useState(30_000);
  const ticket = useAsync(() => api().getTicket(number), [number], pollMs);
  const live = useLive(["myTicketChanged", "ticketChanged"], () => ticket.reload(), { number, pollMs: 30_000 });
  useEffect(() => setPollMs(live), [live]);
  useWatchTicket(number);
  const t = ticket.data;
  useDocumentTitle(t ? `${t.displayNumber} ${t.subject}` : "Ticket");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  if (ticket.initialLoading) return <div className="page page-narrow stack"><Skeleton height={28} width="60%" /><Skeleton height={160} /><Skeleton height={220} /></div>;
  if (ticket.error || !t) {
    const missing = ticket.error instanceof ApiError && ticket.error.isNotFound;
    return (
      <div className="page page-narrow">
        <div className="panel">
          <ErrorState error={ticket.error} title={missing ? "Ticket not found" : "Couldn't load this ticket"} onRetry={missing ? undefined : ticket.reload} />
        </div>
      </div>
    );
  }

  const reply = async (body: string, _internal: boolean, files: File[]) => {
    try {
      const updated = await api().comment(t.number, body, false);
      const failed = await uploadAll(t.number, files, false);
      ticket.setData(failed.length || files.length ? await api().getTicket(t.number) : updated);
      if (failed.length) toast.error(`Reply sent, but some files didn't upload: ${failed.join("; ")}`);
      else toast.success("Reply sent to IT.");
      return true;
    } catch (e) { toast.error(displayMessage(e)); return false; }
  };

  const upload = async () => {
    setUploading(true);
    const failed = await uploadAll(t.number, newFiles, false);
    setUploading(false);
    setNewFiles([]);
    ticket.setData(await api().getTicket(t.number));
    if (failed.length) toast.error(`Some files didn't upload: ${failed.join("; ")}`); else toast.success("Files added.");
  };

  const closed = t.status === "Closed";
  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/tickets" className="row"><ChevronLeft aria-hidden />My tickets</Link></nav>
      <div className="ticket-title-row" style={{ marginBottom: 16 }}>
        <div className="grow">
          <div className="ticket-number">{t.displayNumber}</div>
          <h1>{t.subject}</h1>
        </div>
        <div className="row-wrap">
          {t.priority === "P1Critical" && <PriorityBadge priority={t.priority} />}
          <StatusBadge status={t.status} label={t.statusLabel} />
          {t.canReopen && <Button icon={<RotateCcw />} onClick={() => setReopenOpen(true)}>Reopen ticket</Button>}
          {!closed && <Button icon={<XCircle />} onClick={() => setCloseOpen(true)}>Close ticket</Button>}
        </div>
      </div>

      <div className="detail-grid">
        <div className="stack-lg">
          {t.extras.request?.approvalState === "Pending"
            ? <Banner kind="info" title="Waiting for approval.">{t.extras.request.approvals.find((a) => a.decision === "Pending")?.approver.name ?? "An approver"} needs to approve this request before IT starts. You'll be notified.</Banner>
            : t.extras.request?.approvalState === "Rejected"
            ? <Banner kind="warn" title="Not approved.">This request wasn't approved, so it was closed. The approver's comment is below. Talk to your manager if you have questions.</Banner>
            : <Banner kind={t.status === "WaitingOnRequester" ? "warn" : "info"} title={`${t.statusLabel}.`}>{t.status === "Open" && t.assignee ? `${t.assignee.name} from IT has your ticket and will be in touch.` : STATUS_HELP[t.status]}</Banner>}
          {t.extras.incident && <IncidentStrip i={t.extras.incident} staff={false} />}

          {(t.status === "Resolved" || t.status === "Closed") && (
            <Panel title={<h2 className="row"><CheckCircle2 size={17} style={{ color: "var(--success)" }} aria-hidden />Resolution</h2>}>
              <p className="pre-wrap">{t.resolutionNotes ?? "Resolved."}</p>
              <p className="muted xsmall" style={{ marginTop: 8 }}>Resolved {formatDateTime(t.resolvedAt)}</p>
            </Panel>
          )}

          {t.extras.request ? <RequestPanel r={t.extras.request} /> : <Panel title="Your description" id="desc"><p className="description pre-wrap">{t.description}</p></Panel>}

          <Panel title="Conversation" id="conv">
            <div className="stack-lg">
              <ConversationForRequester t={t} now={now} />
              {closed ? <p className="muted small">This ticket is closed, so replies are turned off.</p>
                : <Composer staff={false} requesterName={t.requester.name} onSend={reply} />}
            </div>
          </Panel>
        </div>

        <aside className="stack-lg detail-aside" aria-label="Ticket details">
          <Panel title="Details" id="details">
            <dl className="props">
              <dt>Assigned to</dt>
              <dd>{t.assignee ? <span className="row"><UserRound size={14} aria-hidden />{t.assignee.name}</span> : <span className="muted">Waiting for a technician</span>}</dd>
              <dt>Submitted</dt><dd><RelTime iso={t.createdAt} now={now} /></dd>
              <dt>Last update</dt><dd><RelTime iso={t.updatedAt} now={now} /></dd>
              <dt>Category</dt><dd>{t.category}</dd>
              <dt>Location</dt><dd>{t.location}{t.productionLine ? ` · ${t.productionLine}` : ""}</dd>
              {t.computerNameOrAssetTag && <><dt>Computer</dt><dd className="mono">{t.computerNameOrAssetTag}</dd></>}
            </dl>
          </Panel>
          {t.extras.request && <ApprovalsPanel r={t.extras.request} now={now} onDecide={() => navigate("/approvals")} />}
          <Panel title="Attachments" id="files">
            <div className="stack">
              <AttachmentList files={t.attachments} />
              {!closed && (
                <>
                  <FilePicker files={newFiles} onChange={setNewFiles} label="Add more files" />
                  {newFiles.length > 0 && <Button variant="primary" busy={uploading} onClick={() => void upload()}>Upload {newFiles.length} file{newFiles.length > 1 ? "s" : ""}</Button>}
                </>
              )}
            </div>
          </Panel>
          <Panel title="History" id="history"><ActivityTimeline activity={t.activity} now={now} /></Panel>
        </aside>
      </div>

      <ReopenDialog open={reopenOpen} onClose={() => setReopenOpen(false)} ticket={t}
        onDone={(u) => { ticket.setData(u); toast.success(`${u.displayNumber} reopened. IT has been told.`); }} />
      <CloseDialog open={closeOpen} onClose={() => setCloseOpen(false)} ticket={t}
        onDone={(u) => { ticket.setData(u); toast.success(`${u.displayNumber} closed. IT has been told.`); }} />
    </div>
  );
}

function ConversationForRequester({ t, now }: { t: TicketDetail; now: number }) {
  // Requesters never receive internal notes from the server; this view simply shows what it returns.
  return (
    <ol className="conversation" style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Conversation">
      {t.comments.length === 0 && <li className="muted small">No replies yet. IT will reply here.</li>}
      {t.comments.map((c) => (
        <li key={c.id} className={["msg", c.authorIsStaff && "msg-staff"].filter(Boolean).join(" ")} data-testid="public-reply">
          <span className={["avatar", c.authorIsStaff && "avatar-staff"].filter(Boolean).join(" ")} aria-hidden>{c.author.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
          <article className="msg-bubble">
            <header className="msg-head"><strong>{c.authorIsStaff ? `${c.author.name} (IT)` : "You"}</strong><span className="when"><RelTime iso={c.createdAt} now={now} /></span></header>
            <div className="msg-body">{c.body}</div>
          </article>
        </li>
      ))}
    </ol>
  );
}

function ReopenDialog({ open, onClose, ticket, onDone }: { open: boolean; onClose: () => void; ticket: TicketDetail; onDone: (t: TicketDetail) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (reason.trim().length < 3) { setError("Tell IT what's still wrong."); return; }
    setBusy(true);
    try { onDone(await api().reopen(ticket.number, reason.trim())); setReason(""); onClose(); }
    catch (e) { setError(displayMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Reopen ${ticket.displayNumber}?`} labelledBy="reopen-title"
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<RotateCcw />} busy={busy} onClick={() => void submit()}>Reopen ticket</Button></>}>
      <div className="stack">
        <p>The ticket goes back to IT's queue.</p>
        <Field label="What's still not working?" error={error}>
          {(id, d) => <TextArea id={id} aria-describedby={d} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} rows={4} maxLength={2000} invalid={!!error} autoFocus />}
        </Field>
      </div>
    </Dialog>
  );
}

function CloseDialog({ open, onClose, ticket, onDone }: { open: boolean; onClose: () => void; ticket: TicketDetail; onDone: (t: TicketDetail) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const isRequest = !!ticket.extras.request;
  const submit = async () => {
    setBusy(true);
    try { onDone(await api().closeTicket(ticket.number, reason.trim() || undefined)); setReason(""); onClose(); }
    catch (e) { setError(displayMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Close ${ticket.displayNumber}?`} labelledBy="close-title"
      actions={<><Button onClick={onClose}>Keep it open</Button><Button variant="danger" icon={<XCircle />} busy={busy} onClick={() => void submit()}>Close ticket</Button></>}>
      <div className="stack">
        <p>{isRequest ? "Use this if you no longer need this request." : "Use this if the problem is fixed or you no longer need help."} IT will see that you closed it.</p>
        <p className="muted small">A closed ticket can't be reopened. If the problem comes back, submit a new ticket.</p>
        <Field label="Reason (optional)" error={error}>
          {(id, d) => <TextArea id={id} aria-describedby={d} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} rows={3} maxLength={2000}
            placeholder="For example: it started working after a restart." invalid={!!error} autoFocus />}
        </Field>
      </div>
    </Dialog>
  );
}
