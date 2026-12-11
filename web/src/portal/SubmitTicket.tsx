import { AlertTriangle, Send } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, ApiError, displayMessage } from "../api/api";
import type { BusinessImpact } from "../api/types";
import { useSession } from "../auth/session";
import { useToast } from "../components/feedback";
import { Banner, Button, Field, Input, PageHeader, Panel, Select, TextArea } from "../components/ui";
import { useAsync, useDebounced, useDocumentTitle } from "../lib/hooks";
import { FilePicker, uploadAll } from "../tickets/parts";
import { issueByKey } from "./common";

type Errors = Partial<Record<"subject" | "description" | "categoryId" | "locationId" | "businessImpact" | "form", string>>;

export function SubmitTicket() {
  useDocumentTitle("Submit a ticket");
  const { me, lookups } = useSession();
  const [params] = useSearchParams();
  const issue = issueByKey(params.get("issue"));
  const navigate = useNavigate();
  const toast = useToast();

  const presetCategory = issue ? lookups?.categories.find((c) => c.name === issue.category)?.id : undefined;
  const [subject, setSubject] = useState(issue?.subject ?? "");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<number | "">(presetCategory ?? "");
  const [locationId, setLocationId] = useState<number | "">(me?.locationId ?? "");
  const [departmentId, setDepartmentId] = useState<number | "">(me?.departmentId ?? "");
  const [productionLine, setProductionLine] = useState("");
  const [asset, setAsset] = useState("");
  const [contact, setContact] = useState(me?.phone ?? "");   // IT already has the email from the account
  const [impact, setImpact] = useState<BusinessImpact | "">("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const category = lookups?.categories.find((c) => c.id === categoryId);
  const urgent = impact === "ProductionOrShippingStopped" || impact === "SiteWideOutage";
  const showLine = !!category?.isProductionRelated || urgent || /production|sanitation|shipping|warehouse/i.test(
    lookups?.departments.find((d) => d.id === departmentId)?.name ?? "");
  const hint = useMemo(() => issue?.hint, [issue]);
  // Possible duplicates: only the employee's own open tickets and known incidents (titles only). Suggestions; nothing is merged.
  const dupText = useDebounced(`${subject}\u0000${description}\u0000${asset}`, 700);
  const dups = useAsync(async () => {
    const [s, d, a] = dupText.split("\u0000");
    if ((s ?? "").trim().length < 6) return [];
    return api().duplicates({ subject: s, description: d, categoryId: categoryId || undefined, locationId: locationId || undefined, computerNameOrAssetTag: a || undefined });
  }, [dupText]);

  const validate = (): Errors => {
    const e: Errors = {};
    if (subject.trim().length < 3) e.subject = "Give the problem a short title (at least 3 characters).";
    if (description.trim().length < 10) e.description = "Describe what's happening (at least 10 characters).";
    if (!categoryId) e.categoryId = "Choose what the problem is about.";
    if (!locationId) e.locationId = "Choose where you are.";
    if (!impact) e.businessImpact = "Tell us how much this is affecting work.";
    return e;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    setBusy(true);
    try {
      const t = await api().createTicket({
        subject: subject.trim(), description: description.trim(), categoryId: Number(categoryId), locationId: Number(locationId),
        departmentId: departmentId ? Number(departmentId) : null, productionLine: showLine ? productionLine.trim() || null : null,
        computerNameOrAssetTag: asset.trim() || null, contactInfo: contact.trim() || null, businessImpact: impact as BusinessImpact,
      });
      const failed = await uploadAll(t.number, files, false);
      if (failed.length) toast.error(`Ticket ${t.displayNumber} was submitted, but some files didn't upload: ${failed.join("; ")}`);
      else toast.success(`Ticket ${t.displayNumber} submitted. IT has been notified.`);
      navigate(`/tickets/${t.number}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
        const fe: Errors = {};
        for (const [k, v] of Object.entries(err.fieldErrors)) (fe as Record<string, string>)[k.charAt(0).toLowerCase() + k.slice(1)] = v.join(" ");
        setErrors(fe);
      } else setErrors({ form: displayMessage(err) });
    } finally { setBusy(false); }
  };

  if (!lookups) return null;
  return (
    <div className="page page-narrow">
      <PageHeader title="Submit a ticket" description="Tell us what's wrong. The more detail you give, the faster IT can help."
        breadcrumb={<><Link to="/">Home</Link><span aria-hidden>/</span><span>Submit a ticket</span></>} />
      <form onSubmit={submit} noValidate className="stack-lg">
        {errors.form && <Banner kind="error">{errors.form}</Banner>}

        <Panel title="What's the problem?" id="what">
          <div className="form-grid">
            <Field label="Subject" className="span-2" error={errors.subject} hint="A short title, e.g. “Zebra printer on Line 3 printing blank labels”">
              {(id, d) => <Input id={id} aria-describedby={d} value={subject} maxLength={200} invalid={!!errors.subject} onChange={(e) => setSubject(e.target.value)} autoFocus={!issue} />}
            </Field>
            <Field label="Description" className="span-2" error={errors.description} hint={hint ?? "What happened, when it started, and any error message (copy it exactly)."}>
              {(id, d) => <TextArea id={id} aria-describedby={d} value={description} maxLength={8000} rows={6} invalid={!!errors.description}
                onChange={(e) => setDescription(e.target.value)} autoFocus={!!issue} />}
            </Field>
            <Field label="Category" error={errors.categoryId}>
              {(id, d) => (
                <Select id={id} aria-describedby={d} value={categoryId} invalid={!!errors.categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")}>
                  <option value="">Choose a category…</option>
                  {lookups.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Computer name or asset tag" optional hint="On the sticker, e.g. BW-PC-0142 or BW-000231">
              {(id, d) => <Input id={id} aria-describedby={d} value={asset} maxLength={100} onChange={(e) => setAsset(e.target.value)} />}
            </Field>
          </div>
        </Panel>

        {dups.data && dups.data.length > 0 && (
          <div className="dup-box" role="status" aria-live="polite" data-testid="duplicates">
            <strong className="row"><Copy size={16} aria-hidden />This might already be reported</strong>
            <ul>
              {dups.data.map((d) => (
                <li key={`${d.kind}-${d.number}`} className="small">
                  {d.kind === "ticket" ? <><Link to={`/tickets/${d.number}`}>{d.displayNumber}</Link> {d.title} <span className="muted">({d.statusLabel}, your ticket)</span></>
                    : <><strong>{d.title}</strong> <span className="muted">(IT is already working on this)</span></>}
                </li>
              ))}
            </ul>
            <p className="xsmall muted" style={{ marginTop: 6 }}>If it's the same problem, you can reply on your existing ticket instead. Otherwise, carry on.</p>
          </div>
        )}

        <Panel title="How much is this affecting work?" id="impact">
          <fieldset style={{ border: 0, margin: 0, padding: 0 }} aria-invalid={!!errors.businessImpact || undefined}>
            <legend className="sr-only">Business impact</legend>
            <div className="choice-list">
              {lookups.businessImpacts.map((b) => (
                <label key={b.value} className="choice">
                  <input type="radio" name="impact" value={b.value} checked={impact === b.value} onChange={() => setImpact(b.value as BusinessImpact)} />
                  <span>
                    <strong>{b.label}</strong>
                    {b.description === "P1Critical" && <span className="muted small" style={{ display: "block" }}>IT is alerted immediately.</span>}
                  </span>
                </label>
              ))}
            </div>
            {errors.businessImpact && <span className="field-error" role="alert">{errors.businessImpact}</span>}
          </fieldset>
          {urgent && (
            <div style={{ marginTop: 12 }}>
              <Banner kind="warn" icon={<AlertTriangle aria-hidden />} title="Urgent.">
                This will be treated as a critical incident. If you can, also call the IT Help Desk so someone can respond right away.
              </Banner>
            </div>
          )}
        </Panel>

        <Panel title="Where are you, and how can IT reach you?" id="where">
          <div className="form-grid">
            <Field label="Location" error={errors.locationId}>
              {(id, d) => (
                <Select id={id} aria-describedby={d} value={locationId} invalid={!!errors.locationId} onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : "")}>
                  <option value="">Choose a location…</option>
                  {lookups.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Department" optional>
              {(id) => (
                <Select id={id} value={departmentId} onChange={(e) => setDepartmentId(e.target.value ? Number(e.target.value) : "")}>
                  <option value="">Not specified</option>
                  {lookups.departments.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              )}
            </Field>
            {showLine && (
              <Field label="Production line" optional hint="e.g. Line 3, Packaging 2, Dock door 7">
                {(id, d) => <Input id={id} aria-describedby={d} value={productionLine} maxLength={100} onChange={(e) => setProductionLine(e.target.value)} />}
              </Field>
            )}
            <Field label="Best way to reach you" optional className={showLine ? undefined : "span-2"} hint="Phone extension, mobile, or where to find you">
              {(id, d) => <Input id={id} aria-describedby={d} value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} />}
            </Field>
          </div>
        </Panel>

        <Panel title="Screenshots or files" id="files">
          <FilePicker files={files} onChange={setFiles} />
        </Panel>

        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Link to="/" className="btn">Cancel</Link>
          <Button type="submit" variant="primary" size="lg" icon={<Send />} busy={busy}>Submit ticket</Button>
        </div>
      </form>
    </div>
  );
}
