import { BookOpen, CheckSquare, ClipboardList, Home, ListChecks, Plus, UserRound } from "lucide-react";
import { useSession } from "./auth/session";
import { Route, Routes } from "react-router";
import { RequireRole, NotFound } from "./components/guards";
import { AppShell, type NavGroup } from "./components/shell";
import { Administration } from "./desk/admin/Administration";
import { DeskLayout } from "./desk/DeskLayout";
import { IncidentList, IncidentView } from "./desk/Incidents";
import { Overview } from "./desk/Overview";
import { AssetsPlaceholder, KnowledgePlaceholder, ReportsPlaceholder } from "./desk/Placeholders";
import { Settings } from "./desk/Settings";
import { TicketQueue } from "./desk/TicketQueue";
import { TicketWorkspace } from "./desk/TicketWorkspace";
import { Approvals } from "./portal/Approvals";
import { Catalog, CatalogRequestForm } from "./portal/Catalog";
import { MyTickets } from "./portal/MyTickets";
import { PortalHome } from "./portal/PortalHome";
import { Profile } from "./portal/Profile";
import { SubmitTicket } from "./portal/SubmitTicket";
import { TicketView } from "./portal/TicketView";

function portalNav(hasApprovals: boolean): NavGroup[] {
  return [{
    items: [
      { to: "/", label: "Home", icon: <Home />, end: true },
      { to: "/submit", label: "Submit a ticket", icon: <Plus /> },
      { to: "/request", label: "Request something", icon: <ClipboardList /> },
      { to: "/tickets", label: "My tickets", icon: <ListChecks /> },
      ...(hasApprovals ? [{ to: "/approvals", label: "Approvals", icon: <CheckSquare /> }] : []),
      { to: "/help", label: "Knowledge base", icon: <BookOpen />, soon: true },
      { to: "/profile", label: "Profile", icon: <UserRound /> },
    ],
  }];
}

export function App() {
  const { me } = useSession();
  const nav = portalNav(!!me?.hasApprovals);
  return (
    <Routes>
      <Route element={<AppShell nav={nav} appName="Help Desk" home="/" />}>
        <Route index element={<PortalHome />} />
        <Route path="submit" element={<SubmitTicket />} />
        <Route path="tickets" element={<MyTickets />} />
        <Route path="tickets/:number" element={<TicketView />} />
        <Route path="request" element={<Catalog />} />
        <Route path="request/:key" element={<CatalogRequestForm />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="help" element={<KnowledgePlaceholder />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route path="desk" element={<RequireRole role="staff"><DeskLayout /></RequireRole>}>
        <Route index element={<Overview />} />
        <Route path="tickets" element={<TicketQueue preset="open" key="open" />} />
        <Route path="tickets/:number" element={<TicketWorkspace />} />
        <Route path="mine" element={<TicketQueue preset="mine" key="mine" />} />
        <Route path="unassigned" element={<TicketQueue preset="unassigned" key="unassigned" />} />
        <Route path="critical" element={<TicketQueue preset="critical" key="critical" />} />
        <Route path="favorites" element={<TicketQueue preset="favorites" key="favorites" />} />
        <Route path="watching" element={<TicketQueue preset="watching" key="watching" />} />
        <Route path="incidents" element={<IncidentList />} />
        <Route path="incidents/:number" element={<IncidentView />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="assets" element={<AssetsPlaceholder />} />
        <Route path="knowledge" element={<KnowledgePlaceholder staff />} />
        <Route path="reports" element={<ReportsPlaceholder />} />
        <Route path="admin/*" element={<RequireRole role="admin"><Administration /></RequireRole>} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<AppShell nav={nav} appName="Help Desk" home="/" />}>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
