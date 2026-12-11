import { Save } from "lucide-react";
import { useState } from "react";
import { api, displayMessage } from "../api/api";
import { useSession } from "../auth/session";
import { useToast } from "../components/feedback";
import { Button, Field, Input, PageHeader, Panel, Select } from "../components/ui";
import { useDocumentTitle } from "../lib/hooks";
import { getTheme, setTheme, type Theme } from "../lib/prefs";

export function Profile() {
  useDocumentTitle("My profile");
  const { me, lookups, refreshMe, mode } = useSession();
  const toast = useToast();
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [locationId, setLocationId] = useState<number | "">(me?.locationId ?? "");
  const [departmentId, setDepartmentId] = useState<number | "">(me?.departmentId ?? "");
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const [busy, setBusy] = useState(false);
  if (!me || !lookups) return null;

  const save = async () => {
    setBusy(true);
    try {
      await api().updateProfile({ phone: phone.trim(), locationId: locationId || 0, departmentId: departmentId || 0 });
      await refreshMe();
      toast.success("Profile saved. New tickets will use these details.");
    } catch (e) { toast.error(displayMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="page page-narrow stack-lg">
      <PageHeader title="My profile" description="These details fill in new tickets automatically." />
      <Panel title="Account" id="acct">
        <dl className="kv">
          <dt>Name</dt><dd>{me.displayName}</dd>
          <dt>Email</dt><dd>{me.email}</dd>
          <dt>Help Desk role</dt><dd>{me.roleLabel}</dd>
          <dt>Signed in with</dt><dd>{mode === "EntraId" ? "Microsoft 365 (single sign-on)" : mode === "Demo" ? "Demonstration account" : "Development account"}</dd>
        </dl>
        <p className="muted xsmall" style={{ marginTop: 12 }}>Name and email come from your company account. Roles are managed by IT.</p>
      </Panel>
      <Panel title="Contact and location" id="contact"
        footer={<div className="row" style={{ justifyContent: "flex-end" }}><Button variant="primary" icon={<Save />} busy={busy} onClick={() => void save()}>Save changes</Button></div>}>
        <div className="form-grid">
          <Field label="Phone or extension" optional>{(id) => <Input id={id} value={phone} maxLength={50} onChange={(e) => setPhone(e.target.value)} />}</Field>
          <span />
          <Field label="Usual location" optional>
            {(id) => (
              <Select id={id} value={locationId} onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : "")}>
                <option value="">Not specified</option>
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
        </div>
      </Panel>
      <Panel title="Display" id="display">
        <Field label="Theme" hint="Saved on this computer only.">
          {(id, d) => (
            <Select id={id} aria-describedby={d} value={theme} style={{ maxWidth: 240 }} onChange={(e) => { const t = e.target.value as Theme; setTheme(t); setThemeState(t); }}>
              <option value="system">Match my computer</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          )}
        </Field>
      </Panel>
    </div>
  );
}
