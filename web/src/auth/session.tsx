import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setApi, type HelpDeskApi } from "../api/api";
import type { ClientConfig, DevAccount, Lookups, Me } from "../api/types";

export const IS_DEMO = import.meta.env.VITE_APP_MODE === "demo";

type Mode = ClientConfig["authMode"];
type Status = "loading" | "signedOut" | "signedIn" | "error";

interface Session {
  status: Status;
  mode: Mode | null;
  environment: string;
  me: Me | null;
  lookups: Lookups | null;
  error: string | null;
  /** Development/demo only: the fictional accounts to choose from. */
  accounts: DevAccount[];
  signIn: (email?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
  isStaff: boolean;
  isAdmin: boolean;
}

const SessionContext = createContext<Session | null>(null);

// Development and demo keep only the chosen fictional email for this tab (not a credential: the server accepts the
// development header only when development sign-in is enabled, which it refuses in production).
const DEV_KEY = "bw.dev.user";
const DEMO_KEY = "bw.demo.user";

interface Backend {
  api: HelpDeskApi;
  signIn: (email?: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  restore: () => Promise<boolean>;
}

async function createBackend(onUnauthorized: () => void): Promise<{ mode: Mode; environment: string; accounts: DevAccount[]; backend: Backend }> {
  if (IS_DEMO) {
    const { DemoApi, demoAccounts } = await import("../api/demo");
    const demo = new DemoApi(() => sessionStorage.getItem(DEMO_KEY));
    return {
      mode: "Demo", environment: "Demo", accounts: demoAccounts(),
      backend: {
        api: demo,
        restore: async () => !!sessionStorage.getItem(DEMO_KEY),
        signIn: async (email) => { if (!email) return false; sessionStorage.setItem(DEMO_KEY, email); return true; },
        signOut: async () => sessionStorage.removeItem(DEMO_KEY),
      },
    };
  }

  const { HttpApi, fetchClientConfig, fetchDevAccounts } = await import("../api/http");
  const config = await fetchClientConfig();

  if (config.authMode === "Development") {
    const accounts = await fetchDevAccounts();
    const api = new HttpApi(async (h) => {
      const email = sessionStorage.getItem(DEV_KEY);
      if (email) h.set("X-Dev-User", email);
    }, onUnauthorized, async () => sessionStorage.getItem(DEV_KEY));
    return {
      mode: "Development", environment: config.environment, accounts,
      backend: {
        api,
        restore: async () => !!sessionStorage.getItem(DEV_KEY),
        signIn: async (email) => { if (!email) return false; sessionStorage.setItem(DEV_KEY, email); return true; },
        signOut: async () => sessionStorage.removeItem(DEV_KEY),
      },
    };
  }

  // Microsoft Entra ID single sign-on (production).
  if (!config.entra) throw new Error("Sign-in isn't configured on the server yet (Spa:ClientId / Spa:ApiScope). Contact IT.");
  const { createEntraAuth } = await import("./entra");
  const entra = await createEntraAuth(config.entra);
  const api = new HttpApi(async (h) => h.set("Authorization", `Bearer ${await entra.token()}`), onUnauthorized, () => entra.token());
  return {
    mode: "EntraId", environment: config.environment, accounts: [],
    backend: { api, restore: entra.restore, signIn: async () => { await entra.signIn(); return false; }, signOut: entra.signOut },
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [mode, setMode] = useState<Mode | null>(null);
  const [environment, setEnvironment] = useState("");
  const [accounts, setAccounts] = useState<DevAccount[]>([]);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async (b: Backend) => {
    const [m, l] = await Promise.all([b.api.me(), b.api.lookups()]);
    setMe(m);
    setLookups(l);
    setStatus("signedIn");
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await createBackend(() => { if (!cancelled) { setStatus("signedOut"); setMe(null); } });
        if (cancelled) return;
        setApi(r.backend.api);
        setMode(r.mode); setEnvironment(r.environment); setAccounts(r.accounts); setBackend(r.backend);
        if (await r.backend.restore()) await loadProfile(r.backend);
        else setStatus("signedOut");
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "The help desk couldn't start.");
        setStatus("error");
      }
    })();
    return () => { cancelled = true; };
  }, [loadProfile]);

  const value = useMemo<Session>(() => ({
    status, mode, environment, me, lookups, error, accounts,
    isStaff: me?.role === "ITStaff" || me?.role === "Administrator",
    isAdmin: me?.role === "Administrator",
    signIn: async (email) => {
      if (!backend) return;
      setError(null);
      try {
        if (await backend.signIn(email)) await loadProfile(backend);
      } catch (e) {
        await backend.signOut();
        setError(e instanceof Error ? e.message : "Sign-in failed.");
        setStatus("signedOut");
      }
    },
    signOut: async () => {
      setMe(null);
      setStatus("signedOut");
      await backend?.signOut();
    },
    refreshMe: async () => { if (backend) setMe(await backend.api.me()); },
  }), [status, mode, environment, me, lookups, error, accounts, backend, loadProfile]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
