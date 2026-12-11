import { PhoneCall, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, displayMessage } from "../api/api";
import type { BusinessImpact, PersonSearch, TicketPriority } from "../api/types";
import { useSession } from "../auth/session";
import { Dialog, useToast } from "../components/feedback";
import { Banner, Button, Field, Input, Select, TextArea } from "../components/ui";
import { useAsync, useDebounced } from "../lib/hooks";

/**
 * Quick ticket creation for IT: log a phone call or walk-up on an employee's behalf.
 * The employee becomes the requester (they see it in their portal); the ticket records who logged it.
 */
export function QuickCreate({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lookups } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const templates = useAsync(() => (open ? api().ticketTemplates() : Promise.resolve([])), [open]);
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 250);
  const people = useAsync(() => (dq.length >= 2 ? api().people(dq) : Promise.resolve([] as PersonSearch[])), [dq]);
  const [who, setWho] = useState<PersonSearch | null>(null);
  const [templateId, setTemplateId] = useState<number | "">("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [locationId, setLocationId] = useState<number | "">("");
  const [impact, setImpact] = useState<BusinessImpact>("SingleEmployeeAffected");
  const [priority, setPriority] = useState<TicketPriority | "">("");
  const [assignToMe, setAssignToMe] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQ(""); setWho(null); setTemplateId(""); setSubject(""); setDescription(""); setCategoryId(""); setLocationId("");
    setImpact("SingleEmployeeAffected"); setPriority(""); setAssignToMe(true); setError(undefined);
  }, [open]);

  const applyTemplate = (id: number | "") => {
    setTemplateId(id);
    const t = templates.data?.find((x) => x.id === id);
    if (!t) return;
    setSubject(t.subject); setDescription(t.description);
    if (t.categoryId) setCategoryId(t.categoryId);
    if (t.businessImpact) setImpact(t.businessImpact);
    if (t.priority) setPriority(t.priority);
  };

  const submit = async () => {
    if (!who) { setError("Choose the employee you're logging this for."); return; }
    if (subject.trim().length < 3 || description.trim().length < 3 || !categoryId || !(locationId || who.locationId)) {
      setError("Fill in the subject, description, category and location."); return;
    }
    setBusy(true);
    try {
      const t = await api().createOnBehalf({
        requesterId: who.id, templateId: templateId || null, priority: priority || null, assignToMe,
        ticket: { subject: subject.trim(), description: description.trim(), categoryId: Number(categoryId), locationId: Number(locationId || who.locationId),
          departmentId: who.departmentId, businessImpact: impact },
      });
      toast.success(`${t.displayNumber} logged for ${who.name}.`);
      onClose();
      navigate(`/desk/tickets/${t.number}`);
    } catch (e) { setError(displayMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Log a ticket for an employee" labelledBy="quick-create-title" wide
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<PhoneCall />} busy={busy} onClick={() => void submit()}>Create ticket</Button></>}>
      <div className="stack">
        {error && <Banner kind="error">{error}</Banner>}
        <p className="muted small">For phone calls and walk-ups. The employee is the requester and sees the ticket in their portal; it records that you logged it.</p>
        {who ? (
          <div className="spread panel" style={{ padding: "8px 12px" }}>
            <div><strong>{who.name}</strong><div className="muted xsmall">{who.email} · {who.department ?? "No department"} · {who.location ?? "No site"}</div></div>
            <Button size="sm" variant="ghost" onClick={() => setWho(null)}>Change</Button>
          </div>
        ) : (
          <Field label="Employee" hint="Type at least two letters of their name or email.">
            {(id, d) => (
              <div className="stack-sm">
                <div className="search-input"><Search aria-hidden /><Input id={id} aria-describedby={d} value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder="e.g. Dana" /></div>
                {people.data && people.data.length > 0 && (
                  <ul className="ref-list" aria-label="Matching employees">
                    {people.data.map((p) => (
                      <li key={p.id}><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWho(p); if (p.locationId) setLocationId(p.locationId); }}>
                        {p.name}</button><span className="muted xsmall truncate">{p.email} · {p.location ?? ""}</span></li>
                    ))}
                  </ul>
                )}
                {dq.length >= 2 && people.data?.length === 0 && <span className="muted small">No active employee matches “{dq}”.</span>}
              </div>
            )}
          </Field>
        )}
        <div className="form-grid">
          <Field label="Template" optional>
            {(id) => (
              <Select id={id} value={templateId} onChange={(e) => applyTemplate(e.target.value ? Number(e.target.value) : "")}>
                <option value="">No template</option>
                {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Category">
            {(id) => (
              <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")}>
                <option value="">Choose…</option>
                {lookups?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Subject" className="span-2">{(id) => <Input id={id} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />}</Field>
          <Field label="Description" className="span-2">{(id) => <TextArea id={id} rows={4} value={description} maxLength={8000} onChange={(e) => setDescription(e.target.value)} />}</Field>
          <Field label="Location">
            {(id) => (
              <Select id={id} value={locationId} onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : "")}>
                <option value="">Employee's site</option>
                {lookups?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Business impact">
            {(id) => (
              <Select id={id} value={impact} onChange={(e) => setImpact(e.target.value as BusinessImpact)}>
                {lookups?.businessImpacts.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Priority" optional hint="Leave blank to set it from the impact.">
            {(id) => (
              <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority | "")}>
                <option value="">From impact</option>
                {lookups?.priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            )}
          </Field>
          <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" checked={assignToMe} onChange={(e) => setAssignToMe(e.target.checked)} />Assign to me</label>
        </div>
      </div>
    </Dialog>
  );
}
