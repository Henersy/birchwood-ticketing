import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api/api";
import { IS_DEMO, useSession } from "../auth/session";

/**
 * Real-time updates over the ASP.NET Core SignalR hub (/hubs/helpdesk).
 *
 * The hub only ever says *that* something changed ("ticketChanged {number}"); screens then reload through the normal
 * REST API, which re-checks permissions. So a message can never leak data, and if the connection is down (proxy
 * without WebSockets, server restart, the demo) screens keep working on their polling timers.
 */
export type RealtimeEvent = "ticketChanged" | "myTicketChanged" | "incidentChanged" | "notification" | "approvalsChanged";
export type RealtimeStatus = "off" | "connecting" | "live" | "polling";
type Handler = (payload: { number?: number }) => void;

interface Realtime {
  status: RealtimeStatus;
  on: (event: RealtimeEvent, h: Handler) => () => void;
  /** Ask for one ticket's public changes (requesters: only their own; the server checks). */
  watchTicket: (n: number) => () => void;
}

const EVENTS: RealtimeEvent[] = ["ticketChanged", "myTicketChanged", "incidentChanged", "notification", "approvalsChanged"];
const RealtimeContext = createContext<Realtime>({ status: "off", on: () => () => {}, watchTicket: () => () => {} });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { status: session, me } = useSession();
  const [status, setStatus] = useState<RealtimeStatus>("off");
  const handlers = useRef(new Map<RealtimeEvent, Set<Handler>>());
  const watched = useRef(new Map<number, number>());
  const conn = useRef<import("@microsoft/signalr").HubConnection | null>(null);

  useEffect(() => {
    if (IS_DEMO || session !== "signedIn" || !me) return;
    let stopped = false;
    let retry: number | undefined;
    (async () => {
      const token = await api().hubToken().catch(() => null);
      if (!token || stopped) return;
      const signalR = await import("@microsoft/signalr");
      const c = new signalR.HubConnectionBuilder()
        .withUrl(`${import.meta.env.BASE_URL}hubs/helpdesk`, { accessTokenFactory: async () => (await api().hubToken()) ?? "" })
        .withAutomaticReconnect([0, 2_000, 10_000, 30_000, 60_000])
        .configureLogging(signalR.LogLevel.None)
        .build();
      conn.current = c;
      for (const e of EVENTS) c.on(e, (p: { number?: number }) => handlers.current.get(e)?.forEach((h) => h(p ?? {})));
      const rewatch = () => { for (const n of watched.current.keys()) void c.invoke("WatchTicket", n).catch(() => {}); };
      c.onreconnecting(() => setStatus("polling"));
      c.onreconnected(() => { setStatus("live"); rewatch(); EVENTS.forEach((e) => handlers.current.get(e)?.forEach((h) => h({}))); });
      c.onclose(() => { if (!stopped) { setStatus("polling"); retry = window.setTimeout(start, 60_000); } });
      const start = async () => {
        if (stopped) return;
        setStatus("connecting");
        try { await c.start(); if (!stopped) { setStatus("live"); rewatch(); } }
        catch { if (!stopped) { setStatus("polling"); retry = window.setTimeout(start, 60_000); } }
      };
      await start();
    })().catch(() => {
      // The SignalR script couldn't load (offline, or the page was navigating away). Pages keep working by polling.
      if (!stopped) setStatus("polling");
    });
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      void conn.current?.stop();
      conn.current = null;
      setStatus("off");
    };
  }, [session, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Realtime>(() => ({
    status,
    on: (event, h) => {
      const set = handlers.current.get(event) ?? new Set();
      set.add(h);
      handlers.current.set(event, set);
      return () => { set.delete(h); };
    },
    watchTicket: (n) => {
      watched.current.set(n, (watched.current.get(n) ?? 0) + 1);
      if (conn.current?.state === "Connected") void conn.current.invoke("WatchTicket", n).catch(() => {});
      return () => {
        const left = (watched.current.get(n) ?? 1) - 1;
        if (left > 0) { watched.current.set(n, left); return; }
        watched.current.delete(n);
        if (conn.current?.state === "Connected") void conn.current.invoke("UnwatchTicket", n).catch(() => {});
      };
    },
  }), [status]);

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext);

/**
 * Calls `reload` when any of `events` arrives (optionally only for one ticket number), at most once every 500 ms.
 * Returns the polling interval to use: slower while the live connection is up, the normal one as a fallback.
 */
export function useLive(events: RealtimeEvent[], reload: () => unknown, opts: { number?: number; pollMs: number }): number {
  const rt = useRealtime();
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    let timer: number | undefined;
    const fire: Handler = (p) => {
      if (opts.number !== undefined && p.number !== undefined && p.number !== opts.number) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void reloadRef.current(), 500);
    };
    const offs = events.map((e) => rt.on(e, fire));
    return () => { offs.forEach((o) => o()); window.clearTimeout(timer); };
  }, [rt, opts.number, events.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return rt.status === "live" ? Math.max(opts.pollMs * 4, 120_000) : opts.pollMs;
}

/** Subscribes to one ticket's public changes while mounted. */
export function useWatchTicket(n: number) {
  const rt = useRealtime();
  useEffect(() => (Number.isFinite(n) && n > 0 ? rt.watchTicket(n) : undefined), [rt, n]);
}
