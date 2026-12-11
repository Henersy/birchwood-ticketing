import {
  AlertCircle, AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Clock, Info, Inbox, Lock, RefreshCw, Search,
} from "lucide-react";
import {
  forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { displayMessage } from "../api/api";
import type { TicketPriority, TicketStatus } from "../api/types";
import { formatDateTime, formatDuration, formatRelative, initials } from "../lib/format";

// ---------- Buttons ----------
type ButtonVariant = "primary" | "default" | "ghost" | "danger" | "internal";
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  busy?: boolean;
  block?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", icon, busy, block, className, children, disabled, type = "button", ...rest }, ref,
) {
  const cls = ["btn", variant !== "default" && `btn-${variant}`, size !== "md" && `btn-${size}`, block && "btn-block", !children && "btn-icon", className]
    .filter(Boolean).join(" ");
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="spinner" aria-hidden /> : icon}
      {children}
    </button>
  );
});

// ---------- Form fields ----------
interface FieldProps { label: ReactNode; hint?: ReactNode; error?: string | undefined; optional?: boolean; className?: string; children: (id: string, describedBy: string | undefined) => ReactNode }
export function Field({ label, hint, error, optional, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={["field", className].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={id}>
        {label}{optional && <span className="optional"> (optional)</span>}
      </label>
      {children(id, [hintId, errId].filter(Boolean).join(" ") || undefined)}
      {hint && <span id={hintId} className="field-hint">{hint}</span>}
      {error && <span id={errId} className="field-error" role="alert">{error}</span>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} className={["input", className].filter(Boolean).join(" ")} aria-invalid={invalid || undefined} {...rest} />;
  });

export function Select({ className, invalid, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return <select className={["select", className].filter(Boolean).join(" ")} aria-invalid={invalid || undefined} {...rest}>{children}</select>;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function TextArea({ className, invalid, ...rest }, ref) {
    return <textarea ref={ref} className={["textarea", className].filter(Boolean).join(" ")} aria-invalid={invalid || undefined} {...rest} />;
  });

export function SearchBox({ value, onChange, placeholder, label, className }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string }) {
  return (
    <div className={["search-input", className].filter(Boolean).join(" ")}>
      <Search aria-hidden />
      <input className="input" type="search" value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// ---------- Badges ----------
export function StatusBadge({ status, label }: { status: TicketStatus; label: string }) {
  return <span className={`badge badge-dot st-${status}`}>{label}</span>;
}

const shortPriority: Record<TicketPriority, string> = { P1Critical: "P1 Critical", P2High: "P2 High", P3Medium: "P3 Medium", P4Low: "P4 Low" };
export function PriorityBadge({ priority, compact }: { priority: TicketPriority; compact?: boolean }) {
  return (
    <span className={`badge pr-${priority}`} title={shortPriority[priority]}>
      {priority === "P1Critical" && <AlertTriangle aria-hidden />}
      {compact ? priority.slice(0, 2) : shortPriority[priority]}
    </span>
  );
}

export function InternalBadge({ children = "Internal" }: { children?: ReactNode }) {
  return <span className="badge badge-internal"><Lock aria-hidden />{children}</span>;
}

export function Avatar({ name, staff, size }: { name: string; staff?: boolean; size?: "sm" }) {
  return <span className={["avatar", staff && "avatar-staff", size === "sm" && "avatar-sm"].filter(Boolean).join(" ")} aria-hidden>{initials(name)}</span>;
}

// ---------- Dates ----------
export function RelTime({ iso, now }: { iso: string | null | undefined; now?: number }) {
  if (!iso) return <span className="muted">—</span>;
  return <time dateTime={iso} title={formatDateTime(iso)}>{formatRelative(iso, now)}</time>;
}

/** SLA countdown: time left (or overdue) against the resolution target, with a progress bar. */
export function SlaTimer({ due, start, stopped, now, bar, paused }: { due: string | null; start: string; stopped?: boolean; now: number; bar?: boolean; paused?: boolean }) {
  if (!due) return <span className="muted small">No target</span>;
  if (paused && !stopped) return <span className="sla sla-paused" title={`Target ${formatDateTime(due)}; the clock is paused`}><Clock aria-hidden />Paused</span>;
  const dueMs = new Date(due).getTime();
  const total = Math.max(1, dueMs - new Date(start).getTime());
  const left = dueMs - now;
  const used = Math.min(1, Math.max(0, 1 - left / total));
  const state = left < 0 ? "breached" : used >= 0.75 ? "warn" : "ok";
  if (stopped) return <span className="sla muted"><Clock aria-hidden />Target was {formatDateTime(due)}</span>;
  return (
    <div>
      <span className={`sla sla-${state}`} title={`Resolution target ${formatDateTime(due)}`}>
        <Clock aria-hidden />
        {left < 0 ? `Overdue by ${formatDuration(-left)}` : `${formatDuration(left)} left`}
      </span>
      {bar && <div className={`sla-bar ${state === "ok" ? "" : state}`} aria-hidden><span style={{ width: `${Math.round(used * 100)}%` }} /></div>}
    </div>
  );
}

// ---------- States ----------
export function Skeleton({ width = "100%", height = 14, className }: { width?: number | string; height?: number; className?: string }) {
  return <span className={["skeleton", className].filter(Boolean).join(" ")} style={{ width, height }} aria-hidden />;
}

export function SkeletonRows({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="stack" style={{ padding: 16 }} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="row" style={{ gap: 16 }}>
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} width={c === 1 ? "38%" : `${10 + ((r + c) % 3) * 4}%`} />)}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon = <Inbox />, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "Couldn't load this" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="empty" role="alert">
      <div className="empty-icon" aria-hidden style={{ color: "var(--danger)" }}><AlertCircle /></div>
      <h3>{title}</h3>
      <p>{displayMessage(error)}</p>
      {onRetry && <Button size="sm" icon={<RefreshCw />} onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Banner({ kind = "info", title, children, action, icon }: { kind?: "info" | "warn" | "error" | "critical"; title?: ReactNode; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  const Icon = kind === "info" ? Info : kind === "warn" ? AlertTriangle : AlertCircle;
  return (
    <div className={`banner banner-${kind}`} role={kind === "error" ? "alert" : "status"}>
      {icon ?? <Icon aria-hidden />}
      <div className="banner-body">{title && <strong>{title} </strong>}{children}</div>
      {action}
    </div>
  );
}

// ---------- Layout ----------
export function PageHeader({ title, description, actions, breadcrumb }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; breadcrumb?: ReactNode }) {
  return (
    <div className="page-header">
      <div className="grow">
        {breadcrumb && <nav className="breadcrumb" aria-label="Breadcrumb">{breadcrumb}</nav>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row-wrap">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, footer, flush, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; footer?: ReactNode; flush?: boolean; className?: string; id?: string }) {
  return (
    <section className={["panel", className].filter(Boolean).join(" ")} aria-labelledby={title && id ? `${id}-t` : undefined}>
      {(title || actions) && <div className="panel-header">{typeof title === "string" ? <h2 id={id ? `${id}-t` : undefined}>{title}</h2> : title}{actions}</div>}
      <div className={flush ? "panel-flush" : "panel-body"}>{children}</div>
      {footer && <div className="panel-footer">{footer}</div>}
    </section>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <span>{from}–{to} of {total}</span>
      <div className="row">
        <Button size="sm" icon={<ChevronLeft />} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" />
        <span>Page {page} of {pages}</span>
        <Button size="sm" icon={<ChevronRight />} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page" />
      </div>
    </div>
  );
}

export function SortHeader({ label, field, sort, dir, onSort }: { label: string; field: string; sort: string; dir: "asc" | "desc"; onSort: (f: string) => void }) {
  const active = sort === field;
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button type="button" className="sort-btn" onClick={() => onSort(field)} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      {label}<Icon aria-hidden />
    </button>
  );
}
