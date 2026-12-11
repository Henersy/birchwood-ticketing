import { expect, request, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export const DOMAIN = "birchwood-demo.test";
export const ADMIN = `alex.morgan@${DOMAIN}`;
export const TECH = `jordan.lee@${DOMAIN}`;
export const TECH2 = `sam.patel@${DOMAIN}`;
export const EMPLOYEE = `dana.whitfield@${DOMAIN}`;
export const EMPLOYEE2 = `chris.romero@${DOMAIN}`;
export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:5114";

/** A separate browser session (own cookies and sessionStorage), signed in through the real sign-in screen. */
export async function session(browser: Browser, email: string, options: Parameters<Browser["newContext"]>[0] = {}): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, ...options });
  const page = await ctx.newPage();
  const errors: string[] = [];
  // WebKit reports requests cancelled by a full page navigation (page.goto) as "Fetch API cannot load … due to access
  // control checks". That is the browser aborting in-flight requests, not an app error, so only that exact message is ignored.
  page.on("pageerror", (e) => { if (!/localhost:\d+\/.* due to access control checks\.$/.test(e.message)) errors.push(e.message); });
  (page as Page & { errors: string[] }).errors = errors;
  await signIn(page, email);
  return page;
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  const name = nameOf(email);
  await page.getByRole("listitem").filter({ hasText: name }).first().click();
  await expect(page.locator(".user-menu-btn")).toContainText(name);
}

export const pageErrors = (page: Page) => (page as Page & { errors?: string[] }).errors ?? [];

/** Direct API access as a fictional user (development sign-in header), for setup and for unauthorized-access checks. */
export async function apiAs(email: string | null): Promise<APIRequestContext> {
  return request.newContext({ baseURL: BASE, extraHTTPHeaders: email ? { "X-Dev-User": email } : {} });
}

const STATE = path.join(import.meta.dirname, "..", ".e2e-state", "state.json");
export function saveState(s: Record<string, unknown>) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  const prev = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {};
  fs.writeFileSync(STATE, JSON.stringify({ ...prev, ...s }, null, 2));
}
export function readState(): Record<string, unknown> { return JSON.parse(fs.readFileSync(STATE, "utf8")); }

export const nameOf = (email: string) => email.split("@")[0]!.split(".").map((p) => p[0]!.toUpperCase() + p.slice(1)).join(" ");
export const unique = () => Date.now().toString(36).slice(-5);
