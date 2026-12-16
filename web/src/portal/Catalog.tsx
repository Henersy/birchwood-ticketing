import {
  ClipboardList, FolderLock, HardDrive, KeyRound, Mail, Monitor, Package, Printer, Send, ShieldCheck, Smartphone, UserMinus, UserPlus, Users, Wifi,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, displayMessage } from "../api/api";
import type { CatalogItem } from "../api/types";
import { useSession } from "../auth/session";
import { useToast } from "../components/feedback";
import { Banner, Button, EmptyState, ErrorState, Field, Input, PageHeader, Panel, Select, Skeleton, TextArea } from "../components/ui";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { FilePicker, uploadAll } from "../tickets/parts";

const ICONS: Record<string, LucideIcon> = {
  "key-round": KeyRound, "user-plus": UserPlus, "user-minus": UserMinus, monitor: Monitor, package: Package, "hard-drive": HardDrive, printer: Printer,
  "folder-lock": FolderLock, mail: Mail, users: Users, wifi: Wifi, smartphone: Smartphone, "clipboard-list": ClipboardList,
};
export const catalogIcon = (name: string | null) => ICONS[name ?? ""] ?? ClipboardList;

/** Service catalog: common requests with their own short forms. Submitting creates a ticket; IT fulfils it by hand. */
export function Catalog() {
  useDocumentTitle("Request something");
  const items = useAsync(() => api().catalog(), []);
  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <PageHeader title="Request something" description="Ask IT for access, equipment or setup. Some requests need your manager's approval first; the form tells you which."
        breadcrumb={<><Link to="/">Home</Link><span aria-hidden>/</span><span>Request something</span></>} />
      {items.initialLoading ? <div className="catalog-grid">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={84} />)}</div>
        : items.error ? <div className="panel"><ErrorState error={items.error} onRetry={items.reload} /></div>
        : items.data!.length === 0 ? <div className="panel"><EmptyState title="No requests available">IT hasn't published any request types yet.</EmptyState></div>
        : (
          <div className="catalog-grid">
            {items.data!.map((i) => {
              const Icon = catalogIcon(i.icon);
              return (
                <Link key={i.id} to={`/request/${i.key}`} className="catalog-item" data-testid={`catalog-${i.key}`}>
                  <span className="tile-icon"><Icon aria-hidden /></span>
                  <span>
                    <strong>{i.name}</strong>
                    <p>{i.description}</p>
                    <span className="muted xsmall">{i.approvalStages.length ? `Needs approval: ${i.approvalStages.join(", then ")}` : "No approval needed"}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      <p className="muted small" style={{ marginTop: 16 }}>Something broken instead? <Link to="/submit">Report a problem</Link>.</p>
    </div>
  );
}

export function CatalogRequestForm() {
  const key = useParams().key;
  const items = useAsync(() => api().catalog(), []);
  const item = items.data?.find((i) => i.key === key);
  useDocumentTitle(item?.name ?? "Request");
  if (items.initialLoading) return <div className="page page-narrow stack"><Skeleton height={28} width="50%" /><Skeleton height={300} /></div>;
  if (items.error) return <div className="page page-narrow"><div className="panel"><ErrorState error={items.error} onRetry={items.reload} /></div></div>;
  if (!item) return <div className="page page-narrow"><div className="panel"><EmptyState title="Request type not found" action={<Link to="/request" className="btn">See all requests</Link>} /></div></div>;
  return <RequestForm item={item} />;
}

function RequestForm({ item }: { item: CatalogItem }) {
  const { me, lookups } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [locationId, setLocationId] = useState<number | "">(me?.locationId ?? "");
  const [contact, setContact] = useState(me?.phone ?? "");
  const [details, setDetails] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const Icon = catalogIcon(item.icon);
  const set = (k: string, v: string) => { setAnswers((a) => ({ ...a, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  const required = useMemo(() => item.fields.filter((f) => f.required), [item]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    for (const f of required) if (!(answers[f.key] ?? "").trim() || (f.type === "checkbox" && answers[f.key] !== "true")) errs[f.key] = "This is needed.";
    if (!locationId) errs.location = "Choose where you are.";
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) { document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(); return; }
    setBusy(true); setFormError(undefined);
    try {
      const t = await api().submitRequest({ requestTypeId: item.id, locationId: Number(locationId), departmentId: me?.departmentId ?? null, contactInfo: contact.trim() || null,
        details: details.trim() || null, answers: Object.fromEntries(item.fields.map((f) => [f.key, (answers[f.key] ?? "").trim() || null])) });
      const failed = await uploadAll(t.number, files, false);
      if (failed.length) toast.error(`${t.displayNumber} submitted, but some files didn't upload: ${failed.join("; ")}. You can add them on the ticket.`);
      else toast.success(item.approvalStages.length ? `${t.displayNumber} submitted. It's waiting for approval.` : `${t.displayNumber} submitted. IT has been notified.`);
      navigate(`/tickets/${t.number}`, { replace: true });
    } catch (err) { setFormError(displayMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="page page-narrow">
      <PageHeader title={<span className="row"><span className="tile-icon"><Icon aria-hidden /></span>{item.name}</span>} description={item.description}
        breadcrumb={<><Link to="/">Home</Link><span aria-hidden>/</span><Link to="/request">Request something</Link><span aria-hidden>/</span><span>{item.name}</span></>} />
      <form onSubmit={submit} noValidate className="stack-lg">
        {formError && <Banner kind="error">{formError}</Banner>}
        <Banner kind="info" icon={<ShieldCheck aria-hidden />} title={item.approvalStages.length ? `Needs approval: ${item.approvalStages.join(", then ")}.` : "No approval needed."}>
          {item.fulfilmentNote ?? "IT completes this request by hand."}
        </Banner>
        <Panel title="Details" id="req-fields">
          <div className="form-grid">
            {item.fields.map((f) => (
              f.type === "multi" ? (
                <fieldset key={f.key} className="span-2 check-group" aria-invalid={!!errors[f.key] || undefined}>
                  <legend className="field-label">{f.label}{!f.required && <span className="optional"> (optional)</span>}</legend>
                  {f.help && <p className="muted xsmall">{f.help}</p>}
                  <div className="check-grid">
                    {f.options?.map((o) => {
                      const picked = (answers[f.key] ?? "").split("\n").filter(Boolean);
                      return (
                        <label key={o} className="check"><input type="checkbox" checked={picked.includes(o)}
                          onChange={(e) => set(f.key, (e.target.checked ? [...picked, o] : picked.filter((x) => x !== o)).join("\n"))} />{o}</label>
                      );
                    })}
                  </div>
                  {errors[f.key] && <p className="field-error">{errors[f.key]}</p>}
                </fieldset>
              ) : f.type === "checkbox" ? (
                <label key={f.key} className="check span-2"><input type="checkbox" checked={answers[f.key] === "true"} aria-invalid={!!errors[f.key] || undefined}
                  onChange={(e) => set(f.key, e.target.checked ? "true" : "")} />{f.label}{f.required ? "" : ""}</label>
              ) : (
                <Field key={f.key} label={f.label} optional={!f.required} hint={f.help ?? undefined} error={errors[f.key] || undefined} className={f.type === "textarea" ? "span-2" : undefined}>
                  {(id, d) => f.type === "select" ? (
                    <Select id={id} aria-describedby={d} value={answers[f.key] ?? ""} invalid={!!errors[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                      <option value="">Choose…</option>
                      {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                    </Select>
                  ) : f.type === "textarea" ? (
                    <TextArea id={id} aria-describedby={d} rows={3} maxLength={2000} value={answers[f.key] ?? ""} invalid={!!errors[f.key]} onChange={(e) => set(f.key, e.target.value)} />
                  ) : (
                    <Input id={id} aria-describedby={d} type={f.type === "date" ? "date" : "text"} maxLength={500} value={answers[f.key] ?? ""} invalid={!!errors[f.key]}
                      onChange={(e) => set(f.key, e.target.value)} autoComplete="off" />
                  )}
                </Field>
              )
            ))}
            <Field label="Anything else IT should know" optional className="span-2">
              {(id) => <TextArea id={id} rows={3} maxLength={4000} value={details} onChange={(e) => setDetails(e.target.value)} />}
            </Field>
          </div>
        </Panel>
        <Panel title="Attachments" id="req-files">
          <FilePicker files={files} onChange={setFiles} label={item.key === "it-change-form" ? "Attach the signed form (scan, PDF or photo)" : "Add files"} />
        </Panel>
        <Panel title="Where are you, and how can IT reach you?" id="req-where">
          <div className="form-grid">
            <Field label="Location" error={errors.location || undefined}>
              {(id, d) => (
                <Select id={id} aria-describedby={d} value={locationId} invalid={!!errors.location} onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : "")}>
                  <option value="">Choose a location…</option>
                  {lookups?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Best way to reach you" optional>{(id) => <Input id={id} value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} />}</Field>
          </div>
        </Panel>
        <p className="muted xsmall">Never put a password in a request. IT will never ask you for one.</p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Link to="/request" className="btn">Cancel</Link>
          <Button type="submit" variant="primary" size="lg" icon={<Send />} busy={busy}>Submit request</Button>
        </div>
      </form>
    </div>
  );
}
