import { useCallback, useEffect, useRef, useState } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** True only for the first load, so refreshes don't flash skeletons. */
  initialLoading: boolean;
  reload: () => Promise<void>;
  setData: (d: T) => void;
}

/**
 * Loads data and keeps it fresh. `pollMs` re-fetches in the background while the tab is visible
 * (the help desk's "automatic refresh"); errors during a background refresh keep the last good data.
 */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], pollMs?: number): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const seq = useRef(0);
  const hasData = useRef(false);

  const run = useCallback(async (background: boolean) => {
    const id = ++seq.current;
    if (!background) setLoading(true);
    try {
      const d = await loadRef.current();
      if (id !== seq.current) return;
      setData(d);
      hasData.current = true;
      setError(undefined);
    } catch (e) {
      if (id !== seq.current) return;
      if (!background || !hasData.current) setError(e);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    hasData.current = false;
    setData(undefined);
    void run(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!pollMs) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void run(true); }, pollMs);
    const onVisible = () => { if (document.visibilityState === "visible") void run(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [pollMs, run]);

  return {
    data, error, loading, initialLoading: loading && !hasData.current,
    reload: () => run(true), setData: (d: T) => { hasData.current = true; setData(d); },
  };
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Birchwood IT Help Desk` : "Birchwood IT Help Desk";
  }, [title]);
}

/** Re-renders every `ms` so relative times and SLA timers stay current. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}
