import {
  BarChart3, BookOpen, Inbox, LayoutDashboard, ListTodo, Monitor, Settings, ShieldAlert, ShieldCheck, Siren, UserCheck,
} from "lucide-react";
import { createContext, useContext } from "react";
import { useNavigate } from "react-router";
import { api } from "../api/api";
import type { Dashboard } from "../api/types";
import { useSession } from "../auth/session";
import { AppShell, type NavGroup } from "../components/shell";
import { useAsync, type AsyncState } from "../lib/hooks";
import { GlobalTicketSearch } from "./GlobalTicketSearch";

/** Dashboard counts shared by the sidebar badges and the overview, refreshed every 30 seconds. */
const DashboardContext = createContext<AsyncState<Dashboard> | null>(null);
export const useDashboard = () => useContext(DashboardContext)!;

export function DeskLayout() {
  const { isAdmin } = useSession();
  const dash = useAsync(() => api().dashboard(), [], 30_000);
  const d = dash.data;
  const navigate = useNavigate();
  const nav: NavGroup[] = [
    { items: [{ to: "/desk", label: "Overview", icon: <LayoutDashboard />, end: true }] },
    {
      title: "Tickets",
      items: [
        { to: "/desk/tickets", label: "All tickets", icon: <ListTodo />, end: true, count: d?.allOpen },
        { to: "/desk/mine", label: "My tickets", icon: <UserCheck />, count: d?.assignedToMe },
        { to: "/desk/unassigned", label: "Unassigned", icon: <Inbox />, count: d?.unassigned },
        { to: "/desk/critical", label: "Critical incidents", icon: <Siren />, count: d?.critical, alert: (d?.critical ?? 0) > 0 },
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
      <AppShell nav={nav} appName="IT Desk" home="/desk"
        topbar={<>
          {(d?.critical ?? 0) > 0 && (
            <button type="button" className="badge pr-P1Critical hide-sm" style={{ border: 0, cursor: "pointer", height: 26 }} onClick={() => navigate("/desk/critical")}>
              <ShieldAlert aria-hidden />{d!.critical} critical open
            </button>
          )}
          <GlobalTicketSearch />
        </>} />
    </DashboardContext.Provider>
  );
}
