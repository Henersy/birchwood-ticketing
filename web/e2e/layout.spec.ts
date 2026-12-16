import { expect, test, type Page } from "@playwright/test";
import { ADMIN, apiAs, EMPLOYEE, pageErrors, session, TECH, unique } from "./helpers";

/** Runs on the desktop, tablet and mobile projects: every main screen fits the screen and stays usable. */

async function noSideScroll(page: Page, what: string) {
  await page.waitForLoadState("networkidle");
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, `${what}: page is wider than the screen`).toBeLessThanOrEqual(client + 1);
}

let ticket = 0;
test.beforeAll(async () => {
  const emp = await apiAs(EMPLOYEE);
  const lookups = await (await emp.get("/api/lookups")).json();
  ticket = (await (await emp.post("/api/tickets", { data: { subject: `Layout check: Outlook won't open shared calendar ${unique()}`,
    description: "Fictional ticket for layout testing.", categoryId: lookups.categories[4].id, locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json()).number;
});

test("employee portal screens fit and work", async ({ browser }, info) => {
  const page = await session(browser, EMPLOYEE, { ...info.project.use });
  for (const [url, heading] of [["/", /Dana/], ["/submit", "Submit a ticket"], ["/tickets", "My tickets"], [`/tickets/${ticket}`, /Layout check/], ["/profile", /Profile|My profile/],
    ["/request", /Request something/], ["/request/new-employee", /New employee setup/], ["/request/it-change-form", /IT Personnel Change Form/]] as const) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    await noSideScroll(page, url);
  }
  // The submit button is reachable and large enough to tap.
  await page.goto("/submit");
  const submit = page.getByRole("button", { name: "Submit ticket" });
  await submit.scrollIntoViewIfNeeded();
  const box = await submit.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  expect(pageErrors(page)).toEqual([]);
});

test("navigation works at this screen size", async ({ browser }, info) => {
  const page = await session(browser, EMPLOYEE, { ...info.project.use });
  const narrow = (page.viewportSize()?.width ?? 1440) < 960;
  const nav = page.getByRole("complementary", { name: "Main navigation" });
  if (narrow) {
    await expect(nav.getByRole("link", { name: "My tickets" })).not.toBeInViewport();
    await page.getByRole("button", { name: "Open menu" }).click();
  }
  await nav.getByRole("link", { name: "My tickets" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
});

test("IT Desk screens fit and work", async ({ browser }, info) => {
  const page = await session(browser, TECH, { ...info.project.use });
  for (const [url, heading] of [["/desk", /Overview/], ["/desk/tickets", "All tickets"], [`/desk/tickets/${ticket}`, /Layout check/], ["/desk/settings", "Settings"],
    ["/desk/incidents", "Incidents"], ["/desk/watching", "Watching"]] as const) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    await noSideScroll(page, url);
  }
  // The reply box and its two modes are usable on this screen.
  await page.goto(`/desk/tickets/${ticket}`);
  const composer = page.getByTestId("composer");
  await composer.scrollIntoViewIfNeeded();
  await expect(composer.getByRole("tab", { name: "Internal note" })).toBeVisible();
  expect(pageErrors(page)).toEqual([]);
});

test("administration fits", async ({ browser }, info) => {
  const page = await session(browser, ADMIN, { ...info.project.use });
  for (const url of ["/desk/admin/users", "/desk/admin/sla", "/desk/admin/audit", "/desk/admin/calendars", "/desk/admin/escalation",
    "/desk/admin/requests", "/desk/admin/templates", "/desk/admin/automation", "/desk/approvals"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: url.endsWith("approvals") ? "Approvals" : "Administration" })).toBeVisible();
    await noSideScroll(page, url);
  }
});
