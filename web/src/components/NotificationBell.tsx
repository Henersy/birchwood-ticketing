import { Bell, CheckCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, displayMessage } from "../api/api";
import type { NotificationItem } from "../api/types";
import { useAsync, useNow } from "../lib/hooks";
import { useLive } from "../lib/realtime";
import { useToast } from "./feedback";
import { EmptyState, RelTime } from "./ui";

/**
 * Notification centre: in-app notices for the signed-in person only (assignments, replies, approvals, incidents).
 * Arrives instantly over the real-time connection, otherwise within a minute by polling.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const now = useNow();
  const [pollMs, setPollMs] = useState(60_000);
  const data = useAsync(() => api().notifications(), [], pollMs);
  const live = useLive(["notification", "approvalsChanged"], () => data.reload(), { pollMs: 60_000 });
  useEffect(() => setPollMs(live), [live]);
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const unread = data.data?.unread ?? 0;
  const openItem = async (n: NotificationItem) => {
    try { if (!n.isRead) await api().markNotificationRead(n.id); } catch { /* still navigate */ }
    setOpen(false);
    void data.reload();
    if (n.link) navigate(n.link);
  };
  const readAll = async () => {
    try { await api().markAllNotificationsRead(); await data.reload(); } catch (e) { toast.error(displayMessage(e)); }
  };

  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="btn btn-ghost btn-icon bell-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} onClick={() => { setOpen(!open); if (!open) void data.reload(); }} data-testid="bell" data-unread={unread}>
        <Bell />
        {unread > 0 && <span className="bell-count" aria-hidden>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="menu notif-panel" role="dialog" aria-label="Notifications">
          <div className="spread menu-head">
            <strong>Notifications</strong>
            {unread > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void readAll()}><CheckCheck aria-hidden />Mark all read</button>}
          </div>
          <div className="notif-list">
            {!data.data?.items.length ? <EmptyState icon={<Bell />} title="You're all caught up">New assignments, replies and approvals show up here.</EmptyState>
              : data.data.items.map((n) => (
                <button key={n.id} type="button" className={["notif", !n.isRead && "unread"].filter(Boolean).join(" ")} onClick={() => void openItem(n)}>
                  <span className="notif-dot" aria-hidden />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="notif-title">{n.title}{!n.isRead && <span className="sr-only"> (unread)</span>}</span>
                    {n.body && <span className="notif-body truncate">{n.body}</span>}
                    <span className="muted xsmall"><RelTime iso={n.createdAt} now={now} /></span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
