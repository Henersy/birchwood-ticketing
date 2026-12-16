import { ChevronDown, Headset, LogOut, Menu, Monitor, Moon, Sun, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { IS_DEMO, useSession } from "../auth/session";
import { getTheme, setTheme, type Theme } from "../lib/prefs";
import { NotificationBell } from "./NotificationBell";
import { Avatar } from "./ui";

export interface NavItem { to: string; label: string; icon: ReactNode; end?: boolean; count?: number; alert?: boolean; soon?: boolean }
export interface NavGroup { title?: string; items: NavItem[] }

export const logoUrl = `${import.meta.env.BASE_URL}logo.png`;

export function AppShell({ nav, appName, home, topbar }: { nav: NavGroup[]; appName: string; home: string; topbar?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  const { environment, mode } = useSession();

  return (
    <div className={["shell", open && "nav-open"].filter(Boolean).join(" ")}>
      <a href="#main" className="skip-link">Skip to content</a>
      <aside className="sidebar" aria-label="Main navigation">
        <Link to={home} className="sidebar-brand">
          <img src={logoUrl} alt="Birchwood Foods" />
          <span>
            <span className="app-name">{appName}</span>
            <span className="app-sub" style={{ display: "block" }}>IT Help Desk</span>
          </span>
        </Link>
        <nav className="nav">
          {nav.map((g, i) => (
            <div key={i} className="stack-sm" style={{ gap: 1 }}>
              {g.title && <div className="nav-section">{g.title}</div>}
              {g.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => ["nav-link", isActive && "active"].filter(Boolean).join(" ")}>
                  {item.icon}
                  <span>{item.label}</span>
                  {item.soon && <span className="soon">Later</span>}
                  {item.count !== undefined && item.count > 0 && <span className={["nav-count", item.alert && "alert"].filter(Boolean).join(" ")}>{item.count}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          {IS_DEMO ? "Preview: not connected to the company system" : mode === "Development" ? `Development environment` : `Birchwood Foods · ${environment}`}
        </div>
      </aside>
      <button type="button" className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button type="button" className="btn btn-ghost btn-icon menu-btn" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu /></button>
          {topbar}
          <div className="topbar-right">
            {IS_DEMO && <span className="env-badge demo" title="Preview: nothing is sent anywhere">Preview</span>}
            {!IS_DEMO && mode === "Development" && <span className="env-badge" title="Development sign-in: fictional accounts">Dev</span>}
            <NotificationBell />
            <ThemeButton />
            <UserMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} style={{ outline: "none" }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function ThemeButton() {
  const [theme, set] = useState<Theme>(getTheme());
  const next: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const label = { system: "Theme: match system", light: "Theme: light", dark: "Theme: dark" }[theme];
  return (
    <button type="button" className="btn btn-ghost btn-icon" title={label} aria-label={`${label}. Change theme`}
      onClick={() => { const t = next[theme]; setTheme(t); set(t); }}>
      <Icon />
    </button>
  );
}

function UserMenu() {
  const { me, signOut, isStaff, mode } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  if (!me) return null;
  const inDesk = location.pathname.startsWith("/desk");
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="user-menu-btn" aria-label={`Account menu for ${me.displayName}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar name={me.displayName} staff={isStaff} />
        <span className="who"><span>{me.displayName}</span><small>{me.roleLabel}</small></span>
        <ChevronDown size={15} className="muted" aria-hidden />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head"><strong>{me.displayName}</strong><div className="muted small truncate">{me.email}</div></div>
          <div className="menu-sep" />
          {isStaff && (inDesk
            ? <Link role="menuitem" className="menu-item" to="/"><UserRound />Employee portal</Link>
            : <Link role="menuitem" className="menu-item" to="/desk"><Headset />IT Desk</Link>)}
          <Link role="menuitem" className="menu-item" to="/profile"><UserRound />My profile</Link>
          <div className="menu-sep" />
          <button role="menuitem" type="button" className="menu-item" onClick={() => void signOut()}>
            <LogOut />{mode === "EntraId" ? "Sign out" : "Switch account"}
          </button>
        </div>
      )}
    </div>
  );
}
