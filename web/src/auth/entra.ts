import {
  BrowserCacheLocation, InteractionRequiredAuthError, PublicClientApplication, type AccountInfo, type Configuration,
} from "@azure/msal-browser";
import type { ClientConfig } from "../api/types";

/**
 * Microsoft Entra ID sign-in for the single-page app (authorization code flow with PKCE, via MSAL).
 * - Tokens are kept in sessionStorage: they are cleared when the tab closes and are never written to localStorage or cookies.
 * - Redirect flow only (no popups), which works with the site's Cross-Origin-Opener-Policy.
 * - Silent renewal uses a blank same-site page so the app itself is never loaded in a hidden frame.
 * NOT YET TESTED AGAINST A REAL TENANT: requires the app registrations described in docs/deployment/entra-id-app-registration.md.
 */
export async function createEntraAuth(cfg: NonNullable<ClientConfig["entra"]>) {
  const origin = window.location.origin;
  const config: Configuration = {
    auth: {
      clientId: cfg.clientId,
      authority: cfg.authority,
      redirectUri: `${origin}/`,
      postLogoutRedirectUri: `${origin}/`,
    },
    cache: { cacheLocation: BrowserCacheLocation.SessionStorage },
    system: { iframeBridgeTimeout: 10_000 },
  };
  const msal = new PublicClientApplication(config);
  await msal.initialize();
  const result = await msal.handleRedirectPromise();
  if (result?.account) msal.setActiveAccount(result.account);

  const scopes = [cfg.apiScope];
  const account = (): AccountInfo | null => msal.getActiveAccount() ?? msal.getAllAccounts()[0] ?? null;

  return {
    restore: async () => {
      const a = account();
      if (a) msal.setActiveAccount(a);
      return !!a;
    },
    signIn: () => msal.loginRedirect({ scopes, redirectStartPage: window.location.href }),
    signOut: () => msal.logoutRedirect({ account: account() }),
    token: async (): Promise<string> => {
      const a = account();
      if (!a) throw new Error("Not signed in");
      try {
        return (await msal.acquireTokenSilent({ scopes, account: a, redirectUri: `${origin}/auth-redirect.html` })).accessToken;
      } catch (e) {
        if (e instanceof InteractionRequiredAuthError) {
          await msal.acquireTokenRedirect({ scopes, account: a });
        }
        throw e;
      }
    },
  };
}
