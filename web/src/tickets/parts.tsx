import { Download, FileText, Globe, Lock, MessageSquare, Paperclip, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, displayMessage } from "../api/api";
import type { Activity, AttachmentInfo, Comment, ReplyTemplate } from "../api/types";
import { useToast } from "../components/feedback";
import { Avatar, Button, EmptyState, InternalBadge, RelTime, TextArea } from "../components/ui";
import { formatBytes, formatDateTime } from "../lib/format";

export const ACCEPTED_FILES = ".png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.xlsx,.txt,.log,.csv";
export const MAX_FILE_MB = 10;

export function Conversation({ comments, staffView, requesterName, now }: { comments: Comment[]; staffView: boolean; requesterName: string; now: number }) {
  if (comments.length === 0)
    return <EmptyState icon={<MessageSquare />} title="No replies yet">{staffView ? "Replies and internal notes will appear here." : "IT's replies will appear here."}</EmptyState>;
  return (
    <ol className="conversation" style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Conversation">
      {comments.map((c) => {
        const cls = ["msg", c.isInternal ? "msg-internal" : c.authorIsStaff ? "msg-staff" : ""].filter(Boolean).join(" ");
        return (
          <li key={c.id} className={cls} data-testid={c.isInternal ? "internal-note" : "public-reply"}>
            <Avatar name={c.author.name} staff={c.authorIsStaff} />
            <article className="msg-bubble">
              <header className="msg-head">
                <strong>{c.author.name}</strong>
                {c.isInternal ? <InternalBadge>Internal note · IT only</InternalBadge>
                  : c.authorIsStaff ? <span className="badge badge-neutral">IT</span>
                  : staffView && c.author.name === requesterName ? <span className="badge badge-neutral">Requester</span> : null}
                <span className="when"><RelTime iso={c.createdAt} now={now} /></span>
              </header>
              <div className="msg-body">{c.body}</div>
            </article>
          </li>
        );
      })}
    </ol>
  );
}

export function ActivityTimeline({ activity, now }: { activity: Activity[]; now: number }) {
  return (
    <ol className="timeline" aria-label="Activity history">
      {[...activity].reverse().map((a) => (
        <li key={a.id} className={[a.isInternal && "t-internal", (a.type === "Created" || a.type === "Resolved") && "t-brand"].filter(Boolean).join(" ")}>
          <span className="dot" aria-hidden />
          <div>
            <div>{a.description}{a.isInternal && <span className="sr-only"> (internal)</span>}</div>
            <div className="when"><time dateTime={a.createdAt} title={formatDateTime(a.createdAt)}><RelTime iso={a.createdAt} now={now} /></time>{a.isInternal && " · IT only"}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export async function saveDownload(a: AttachmentInfo) {
  const blob = await api().download(a);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = a.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function AttachmentList({ files }: { files: AttachmentInfo[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  if (files.length === 0) return <p className="muted small">No attachments.</p>;
  return (
    <ul className="files" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {files.map((f) => (
        <li key={f.id} className={["file", f.isInternal && "internal"].filter(Boolean).join(" ")}>
          <FileText aria-hidden />
          <div className="grow">
            <div className="truncate" title={f.fileName}>{f.fileName}</div>
            <div className="muted xsmall">
              {formatBytes(f.sizeBytes)} · {f.uploadedBy.name} · <RelTime iso={f.createdAt} />
              {f.scanStatus === "Clean" && <> · <ShieldCheck size={11} aria-hidden /> Scanned</>}
              {f.isInternal && <> · <Lock size={11} aria-hidden /> IT only</>}
            </div>
          </div>
          <Button size="sm" variant="ghost" icon={<Download />} busy={busy === f.id} aria-label={`Download ${f.fileName}`}
            onClick={async () => {
              setBusy(f.id);
              try { await saveDownload(f); } catch (e) { toast.error(displayMessage(e)); } finally { setBusy(null); }
            }} />
        </li>
      ))}
    </ul>
  );
}

/** File picker with drag and drop. Validation here is for convenience; the server re-checks type, contents and size. */
export function FilePicker({ files, onChange, label = "Add screenshots or files" }: { files: File[]; onChange: (f: File[]) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const add = (list: FileList | null) => {
    if (!list) return;
    const allowed = ACCEPTED_FILES.split(",");
    const next: File[] = [];
    for (const f of Array.from(list)) {
      const ext = "." + (f.name.split(".").pop() ?? "").toLowerCase();
      if (!allowed.includes(ext)) { setProblem(`${f.name}: that file type isn't allowed.`); continue; }
      if (f.size > MAX_FILE_MB * 1024 * 1024) { setProblem(`${f.name} is larger than ${MAX_FILE_MB} MB.`); continue; }
      next.push(f);
    }
    if (next.length === list.length) setProblem(null);
    onChange([...files, ...next].slice(0, 10));
  };
  return (
    <div className="stack-sm">
      <div className={["dropzone", over && "over"].filter(Boolean).join(" ")} role="button" tabIndex={0}
        onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
        <Upload aria-hidden />
        <span><strong>{label}</strong><br /><span className="xsmall muted">Images, PDF, Word, Excel or text · up to {MAX_FILE_MB} MB each</span></span>
        <input ref={input} type="file" multiple accept={ACCEPTED_FILES} className="sr-only" aria-label={label} data-testid="file-input"
          onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {problem && <span className="field-error" role="alert">{problem}</span>}
      {files.length > 0 && (
        <ul className="files" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {files.map((f, i) => (
            <li key={i} className="file">
              <Paperclip aria-hidden />
              <span className="grow truncate">{f.name}</span>
              <span className="muted xsmall">{formatBytes(f.size)}</span>
              <Button size="sm" variant="ghost" onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Reply box. For IT it has two clearly different modes: a public reply (the employee sees it and is notified)
 * and an internal note (amber, locked icon, IT only). The mode is shown on the send button as well.
 */
export function Composer({ staff, disabled, onSend, requesterName, templates, onTemplateUsed }: {
  staff: boolean; disabled?: boolean; requesterName: string;
  onSend: (body: string, internal: boolean, files: File[]) => Promise<boolean>;
  /** IT only: saved replies to insert. */
  templates?: ReplyTemplate[];
  onTemplateUsed?: (id: number) => void;
}) {
  const [mode, setMode] = useState<"public" | "internal">("public");
  const [body, setBody] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // Keyboard shortcuts (r = reply, n = internal note) ask the composer to focus itself in a mode.
  useEffect(() => {
    const on = (e: Event) => {
      const want = (e as CustomEvent<"public" | "internal">).detail;
      if (staff) setMode(want);
      window.setTimeout(() => box.current?.focus(), 0);
    };
    window.addEventListener("bw:compose", on);
    return () => window.removeEventListener("bw:compose", on);
  }, [staff]);
  const insertTemplate = (id: string) => {
    const t = templates?.find((x) => String(x.id) === id);
    if (!t) return;
    setBody((b) => (b.trim() ? `${b.trimEnd()}\n\n${t.body}` : t.body).replace(/\{requester\}/g, requesterName.split(" ")[0] ?? requesterName));
    if (t.isInternal) setMode("internal");
    onTemplateUsed?.(t.id);
    window.setTimeout(() => box.current?.focus(), 0);
  };
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const internal = staff && mode === "internal";
  const send = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      if (await onSend(body.trim(), internal, files)) { setBody(""); setFiles([]); }
    } finally { setBusy(false); }
  };
  return (
    <div className={["composer", internal && "internal"].filter(Boolean).join(" ")} data-testid="composer">
      {staff && (
        <div className="composer-tabs" role="tablist" aria-label="Reply type">
          <button type="button" role="tab" className="composer-tab" aria-selected={mode === "public"} onClick={() => setMode("public")}>
            <Globe aria-hidden />Public reply
          </button>
          <button type="button" role="tab" className="composer-tab internal" aria-selected={mode === "internal"} onClick={() => setMode("internal")}>
            <Lock aria-hidden />Internal note
          </button>
        </div>
      )}
      {staff && (
        <div className={["composer-note", !internal && "composer-public-note"].filter(Boolean).join(" ")}>
          {internal ? <><Lock aria-hidden />Only IT staff can see internal notes. {requesterName} will not see this.</>
            : <><Globe aria-hidden />{requesterName} will see this reply and be notified.</>}
        </div>
      )}
      <TextArea ref={box} value={body} onChange={(e) => setBody(e.target.value)} disabled={disabled || busy} maxLength={8000}
        aria-label={internal ? "Internal note" : staff ? "Public reply" : "Your reply"}
        placeholder={internal ? "Add a note for the IT team…" : staff ? `Reply to ${requesterName}…` : "Add more detail or answer IT's question…"} />
      <div className="composer-actions">
        <div className="row-wrap">
          <AttachInline files={files} onChange={setFiles} disabled={disabled || busy} />
          {staff && templates && templates.length > 0 && (
            <select className="select select-sm" aria-label="Insert a saved reply" value="" disabled={disabled || busy} onChange={(e) => insertTemplate(e.target.value)} style={{ width: "auto" }}>
              <option value="">Saved replies…</option>
              {templates.filter((t) => !t.isInternal).length > 0 && <optgroup label="Replies">{templates.filter((t) => !t.isInternal).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
              {templates.some((t) => t.isInternal) && <optgroup label="Internal notes">{templates.filter((t) => t.isInternal).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
            </select>
          )}
        </div>
        <Button variant={internal ? "internal" : "primary"} icon={internal ? <Lock /> : <MessageSquare />} busy={busy}
          disabled={disabled || !body.trim()} onClick={() => void send()}>
          {internal ? "Add internal note" : staff ? "Send public reply" : "Send reply"}
        </Button>
      </div>
    </div>
  );
}

function AttachInline({ files, onChange, disabled }: { files: File[]; onChange: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="row-wrap">
      <Button size="sm" variant="ghost" icon={<Paperclip />} disabled={disabled} onClick={() => input.current?.click()}>Attach</Button>
      <input ref={input} type="file" multiple accept={ACCEPTED_FILES} className="sr-only" aria-label="Attach files to reply" tabIndex={-1}
        onChange={(e) => { onChange([...files, ...Array.from(e.target.files ?? [])].slice(0, 10)); e.target.value = ""; }} />
      {files.map((f, i) => (
        <span key={i} className="badge badge-neutral">{f.name}
          <button type="button" aria-label={`Remove ${f.name}`} style={{ border: 0, background: "none", cursor: "pointer", padding: 0, color: "inherit" }}
            onClick={() => onChange(files.filter((_, j) => j !== i))}>×</button>
        </span>
      ))}
    </div>
  );
}

/** Uploads files one by one after a ticket or reply is saved. Returns the names that failed. */
export async function uploadAll(ticket: number, files: File[], internal: boolean): Promise<string[]> {
  const failed: string[] = [];
  for (const f of files) {
    try { await api().upload(ticket, f, internal); }
    catch (e) { failed.push(`${f.name} (${displayMessage(e)})`); }
  }
  return failed;
}
