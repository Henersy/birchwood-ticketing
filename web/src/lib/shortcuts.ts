import { useEffect, useRef } from "react";

/**
 * Keyboard shortcuts for the IT Desk. Single keys ("a", "?") and two-key sequences ("g t").
 * Ignored while typing in a field or when a modifier key is held, so they never get in the way of normal typing.
 */
export function useShortcuts(map: Record<string, () => void>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    let prefix: string | null = null;
    let timer: number | undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if (document.querySelector("dialog[open], .dialog-backdrop")) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const combo = prefix ? `${prefix} ${key}` : key;
      prefix = null;
      window.clearTimeout(timer);
      if (ref.current[combo]) { e.preventDefault(); ref.current[combo]!(); return; }
      if (Object.keys(ref.current).some((k) => k.startsWith(`${key} `))) { prefix = key; timer = window.setTimeout(() => (prefix = null), 1200); }
      else if (e.key === "?" && ref.current["?"]) { e.preventDefault(); ref.current["?"](); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.clearTimeout(timer); };
  }, [enabled]);
}
