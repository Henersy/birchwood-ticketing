import {
  BarChart3, BookOpen, CheckSquare, Eye, Inbox, Keyboard, LayoutDashboard, ListTodo, Monitor, Plus, Settings, ShieldAlert, ShieldCheck, Siren, Star,
  TriangleAlert, UserCheck,
} from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, displayMessage } from "../api/api";
import type { Availability, Dashboard } from "../api/types";
import { IS_DEMO, useSession } from "../auth/session";
import { Dialog, useToast } from "../components/feedback";
import { AppShell, type NavGroup } from "../components/shell";
import { Button, Select } from "../components/ui";
import { useAsync, type AsyncState } from "../lib/hooks";
import { useLive, useRealtime } from "../lib/realtime";
import { useShortcuts } from "../lib/shortcuts";
import { GlobalTicketSearch } from "./GlobalTicketSearch";
import { QuickCreate } from "./QuickCreate";

/** Dashboard counts shared by the sidebar badges and the overview. Live over SignalR, otherwise refreshed every 30 seconds. */
const DashboardContext = createContext<AsyncState<Dashboard> | null>(null);
export const useDashboard = () => useContext(DashboardContext)!;

/** Opens the "log a ticket for an employee" dialog from anywhere in the desk. */
const QuickCreateContext = createContext<() => void>(() => {});
export const useQuickCreate = () => useContext(QuickCreateContext);

export const SHORTCUTS: [string, string][] = [
  ["g o", "Go to Overview"], ["g t", "Go to all tickets"], ["g m", "Go to my tickets"], ["g u", "Go to unassigned"], ["g i", "Go to incidents"],
  ["g f", "Go to favourite tickets"], ["/", "Search tickets"], ["c", "Log a ticket for an employee"], ["?", "Show keyboard shortcuts"],
  ["a", "Ticket: assign to me"], ["r", "Ticket: write a public reply"], ["n", "Ticket: write an internal note"], ["s", "Ticket: star / unstar"],
];

export function DeskLayout() {
  const { isAdmin, me, refreshMe } = useSession();
  const [pollMs, setPollMs] = useState(30_000);
  const dash = useAsync(() => api().dashboard(), [], pollMs);
  const live = useLive(["ticketChanged", "incidentChanged"], () => dash.reload(), { pollMs: 30_000 });
  useEffect(() => setPollMs(live), [live]);
  const incidents = useAsync(() => api().incidents({ status: "active", pageSize: 1 }), [], pollMs);
  useLive(["incidentChanged"], () => incidents.reload(), { pollMs: 60_000 });
  const d = dash.data;
  const navigate = useNavigate();
  const [quick, setQuick] = useState(false);
  const [help, setHelp] = useState(false);

  useShortcuts({
    "g o": () => navigate("/desk"), "g t": () => navigate("/desk/tickets"), "g m": () => navigate("/desk/mine"),
    "g u": () => navigate("/desk/unassigned"), "g i": () => navigate("/desk/incidents"), "g f": () => navigate("/desk/tickets?view=all&favorites=true"),
    "/": () => document.querySelector<HTMLInputElement>(".topbar-search input, .toolbar input[type=search]")?.focus(),
    c: () => setQuick(true), "?": () => setHelp(true),
  });

  const nav: NavGroup[] = [
    { items: [{ to: "/desk", label: "Overview", icon: <LayoutDashboard />, end: true }] },
    {
      title: "Tickets",
      items: [
        { to: "/desk/tickets", label: "All tickets", icon: <ListTodo />, end: true, count: d?.allOpen },
        { to: "/desk/mine", label: "My tickets", icon: <UserCheck />, count: d?.assignedToMe },
        { to: "/desk/unassigned", label: "Unassigned", icon: <Inbox />, count: d?.unassigned },
        { to: "/desk/critical", label: "Critical incidents", icon: <Siren />, count: d?.critical, alert: (d?.critical ?? 0) > 0 },
        { to: "/desk/favorites", label: "Favourites", icon: <Star /> },
        { to: "/desk/watching", label: "Watching", icon: <Eye /> },
      ],
    },
    {
      title: "Service desk",
      items: [
        { to: "/desk/incidents", label: "Incidents", icon: <TriangleAlert />, count: incidents.data?.totalCount, alert: (incidents.data?.totalCount ?? 0) > 0 },
        ...(me?.hasApprovals || isAdmin ? [{ to: "/desk/approvals", label: "Approvals", icon: <CheckSquare /> }] : []),
      ],
    },
    {
      title: "Workspace",
      items: [
        { to: "/desk/assets", label: "Assets", icon: <Monitor />, soon: true },
        { to: "/desk/knowledge", label: "Knowledge base", icon: <BookOpen />, soon: true },
        { to: "/desk/reports", label: "Reports", icon: <BarChart3 />, soon: true },
      ],
    },
    {
      title: "Manage",
      items: [
        ...(isAdmin ? [{ to: "/desk/admin", label: "Administration", icon: <ShieldCheck /> }] : []),
        { to: "/desk/settings", label: "Settings", icon: <Settings /> },
      ],
    },
  ];
  return (
    <DashboardContext.Provider value={dash}>
      <QuickCreateContext.Provider value={() => setQuick(true)}>
        <AppShell nav={nav} appName="IT Desk" home="/desk"
          topbar={<>
            {(d?.critical ?? 0) > 0 && (
              <button type="button" className="badge pr-P1Critical hide-sm" style={{ border: 0, cursor: "pointer", height: 26 }} onClick={() => navigate("/desk/critical")}>
                <ShieldAlert aria-hidden />{d!.critical} critical open
              </button>
            )}
            <GlobalTicketSearch />
            <Button size="sm" icon={<Plus />} onClick={() => setQuick(true)} title="Log a ticket for an employee (c)"><span className="hide-sm">New ticket</span></Button>
            <AvailabilityPicker onChanged={() => void refreshMe()} />
            <LiveStatus />
            <Button size="sm" variant="ghost" icon={<Keyboard />} aria-label="Keyboard shortcuts" className="hide-sm" onClick={() => setHelp(true)} />
          </>} />
        <QuickCreate open={quick} onClose={() => setQuick(false)} />
        <Dialog open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" labelledBy="shortcuts-title"
          actions={<Button onClick={() => setHelp(false)}>Close</Button>}>
          <div className="shortcut-list">
            {SHORTCUTS.map(([k, label]) => (
              <span key={k} style={{ display: "contents" }}>
                <span>{k.split(" ").map((p, i) => <span key={i}>{i > 0 && " then "}<kbd className="kbd">{p}</kbd></span>)}</span>
                <span className="small">{label}</span>
              </span>
            ))}
          </div>
          <p className="muted xsmall" style={{ marginTop: 12 }}>Shortcuts are off while you type in a box.</p>
        </Dialog>
      </QuickCreateContext.Provider>
    </DashboardContext.Provider>
  );
}

function AvailabilityPicker({ onChanged }: { onChanged: () => void }) {
  const { me } = useSession();
  const toast = useToast();
  const [value, setValue] = useState<Availability>(me?.availability ?? "Available");
  useEffect(() => setValue(me?.availability ?? "Available"), [me?.availability]);
  return (
    <label className={`avail avail-${value} hide-sm`} title="Your availability, used for assignment suggestions">
      <span className="sr-only">Your availability</span>
      <Select className="select-sm" value={value} aria-label="Your availability" data-testid="availability"
        onChange={async (e) => {
          const next = e.target.value as Availability;
          setValue(next);
          try { await api().setAvailability(next); onChanged(); toast.success(`You're shown as ${next.toLowerCase()}.`); }
          catch (err) { toast.error(displayMessage(err)); setValue(me?.availability ?? "Available"); }
        }}>
        {(["Available", "Busy", "Away", "Offline"] as Availability[]).map((a) => <option key={a} value={a}>{a}</option>)}
      </Select>
    </label>
  );
}

function LiveStatus() {
  const { status } = useRealtime();
  if (IS_DEMO) return null;
  const label = status === "live" ? "Live updates on" : status === "connecting" ? "Connecting to live updates" : "Live updates unavailable: refreshing every 30 seconds";
  return <span className="hide-sm" title={label} aria-label={label} data-testid="live-status" data-status={status}><span className={["live-dot", status === "live" && "live"].filter(Boolean).join(" ")} /></span>;
}
