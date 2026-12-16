import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { api } from "../api/api";
import { IS_DEMO, useSession } from "../auth/session";
import { Banner, ErrorState, PageHeader, Panel, SkeletonRows } from "../components/ui";
import { formatBytes } from "../lib/format";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { getTheme, setTheme, type Theme } from "../lib/prefs";
import type { ReplyTemplate } from "../api/types";
import { ReplyTemplateDialog, ReplyTemplatesPanel } from "./admin/ServiceDeskAdmin";

function MyReplies() {
  const { isAdmin } = useSession();
  const replies = useAsync(() => api().replyTemplates(), []);
  const [editing, setEditing] = useState<ReplyTemplate | "new" | null>(null);
  return (
    <>
      <ReplyTemplatesPanel replies={replies} onEdit={setEditing} />
      <ReplyTemplateDialog t={editing} canShare={isAdmin} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await replies.reload(); }} />
    </>
  );
}

/** Personal preferences for everyone in the IT Desk; administrators also see the server's current configuration (read-only). */
export function Settings() {
  useDocumentTitle("Settings");
  const { isAdmin } = useSession();
  const [theme, set] = useState<Theme>(getTheme());
  const choose = (t: Theme) => { setTheme(t); set(t); };
  const options: { value: Theme; label: string; icon: React.ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun /> }, { value: "dark", label: "Dark", icon: <Moon /> }, { value: "system", label: "Match my computer", icon: <Monitor /> },
  ];
  return (
    <div className="page page-narrow">
      <PageHeader title="Settings" />
      <div className="stack-lg">
        <Panel title="Appearance">
          <fieldset className="choice-list" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">Theme</legend>
            {options.map((o) => (
              <label key={o.value} className="choice">
                <input type="radio" name="theme" value={o.value} checked={theme === o.value} onChange={() => choose(o.value)} />
                {o.icon}<span>{o.label}</span>
              </label>
            ))}
          </fieldset>
          <p className="muted small" style={{ marginTop: 10 }}>Saved in this browser only.</p>
        </Panel>
        <MyReplies />
        {isAdmin && !IS_DEMO && <ServerSettings />}
      </div>
    </div>
  );
}

function ServerSettings() {
  const s = useAsync(() => api().adminSettings(), []);
  return (
    <Panel title="Server configuration" actions={<span className="badge badge-neutral">Read-only</span>}>
      {s.initialLoading ? <SkeletonRows rows={5} cols={2} /> : s.error ? <ErrorState error={s.error} onRetry={s.reload} /> : (
        <div className="stack">
          <dl className="props">
            <dt>Sign-in</dt><dd>{s.data!.authMode === "EntraId" ? "Microsoft Entra ID (single sign-on)" : "Development accounts (not for production)"}</dd>
            <dt>Role source</dt><dd>{s.data!.roleSource === "Directory" ? "Entra ID groups only" : "Help desk roles + Entra ID groups"}</dd>
            <dt>Reopen window</dt><dd>{s.data!.reopenWindowDays} days after resolution</dd>
            <dt>Time zone</dt><dd>{s.data!.timeZone}</dd>
            <dt>Attachments</dt><dd>Up to {formatBytes(s.data!.maxAttachmentBytes)} each, {s.data!.maxFilesPerTicket} per ticket</dd>
            <dt>Malware scanning</dt><dd>{s.data!.attachmentScanning}</dd>
            <dt>Email / Teams</dt><dd>{s.data!.notificationsEnabled ? "On" : "Off (awaiting Microsoft 365 approval)"}</dd>
            <dt>SLA monitor</dt><dd>{s.data!.slaMonitorEnabled ? "On" : "Off"}</dd>
          </dl>
          <Banner kind="info">These come from the server's configuration (appsettings and environment variables on the IIS server), not from the database, so they can't be changed from the browser. See the deployment guide.</Banner>
        </div>
      )}
    </Panel>
  );
}
