import { expect, test } from "@playwright/test";
import { apiAs, EMPLOYEE, pageErrors, session, TECH, TECH2, unique } from "./helpers";

// Each test opens its own browser sessions; close them so long cross-browser runs don't pile up live connections.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

/** Two technicians editing the same ticket at once: nobody's change is silently overwritten. */
test("a stale save is refused, the editor keeps their changes, and can merge on top of the latest version", async ({ browser }) => {
  const emp = await apiAs(EMPLOYEE);
  const lookups = await (await emp.get("/api/lookups")).json();
  const t = await (await emp.post("/api/tickets", { data: { subject: `Windows PC on QA bench won't boot ${unique()}`, description: "Fictional.",
    categoryId: lookups.categories[0].id, locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();

  const a = await session(browser, TECH);
  const b = await session(browser, TECH2);
  await a.goto(`/desk/tickets/${t.number}`);
  await b.goto(`/desk/tickets/${t.number}`);
  await expect(b.getByRole("heading", { name: t.subject })).toBeVisible();

  // Technician B starts editing (category), then A saves a priority change first.
  await b.getByLabel("Category").selectOption({ label: "Network / Wi-Fi" });
  await a.getByLabel("Priority").selectOption("P2High");
  await a.getByRole("button", { name: "Save changes" }).click();
  await expect(a.locator(".toast-success").last()).toContainText("updated");

  // B saves on the old version: refused, nothing overwritten, edits kept.
  await b.getByRole("button", { name: "Save changes" }).click();
  await expect(b.getByText("Not saved: someone else changed this ticket.")).toBeVisible();
  await expect(b.getByLabel("Category").locator("option:checked")).toHaveText("Network / Wi-Fi");
  let server = await (await apiAs(TECH)).get(`/api/tickets/${t.number}`).then((r) => r.json());
  expect(server.priority).toBe("P2High");
  expect(server.category).not.toBe("Network / Wi-Fi");

  // B loads the latest version keeping their edit, reviews and saves: both changes survive.
  await b.getByRole("button", { name: "Load latest, keep my edits" }).click();
  await expect(b.getByLabel("Priority")).toHaveValue("P2High");
  await expect(b.getByLabel("Category").locator("option:checked")).toHaveText("Network / Wi-Fi");
  await b.getByRole("button", { name: "Save changes" }).click();
  await expect(b.locator(".toast-success").last()).toContainText("updated");
  server = await (await apiAs(TECH)).get(`/api/tickets/${t.number}`).then((r) => r.json());
  expect(server.priority).toBe("P2High");
  expect(server.category).toBe("Network / Wi-Fi");
  expect(pageErrors(a)).toEqual([]);
  expect(pageErrors(b)).toEqual([]);
});

test("background refresh tells an editor that someone else changed the ticket", async ({ browser }) => {
  const emp = await apiAs(EMPLOYEE);
  const lookups = await (await emp.get("/api/lookups")).json();
  const t = await (await emp.post("/api/tickets", { data: { subject: `Teams camera not detected ${unique()}`, description: "Fictional.",
    categoryId: lookups.categories[4].id, locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();
  const b = await session(browser, TECH2);
  await b.goto(`/desk/tickets/${t.number}`);
  await b.getByLabel("Production line").fill("Office");          // unsaved edit
  const other = await apiAs(TECH);
  const cur = await (await other.get(`/api/tickets/${t.number}`)).json();
  expect((await other.patch(`/api/tickets/${t.number}`, { data: { rowVersion: cur.rowVersion, status: "InProgress" } })).status()).toBe(200);
  // Trigger the refresh the app does when the tab becomes visible (instead of waiting 20 s).
  await b.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(b.getByText("Someone else just updated this ticket.")).toBeVisible();
  await expect(b.getByLabel("Production line")).toHaveValue("Office");
});

test("parallel assignment from two technicians ends in one consistent owner", async () => {
  const emp = await apiAs(EMPLOYEE);
  const lookups = await (await emp.get("/api/lookups")).json();
  const t = await (await emp.post("/api/tickets", { data: { subject: `Scanner gun battery ${unique()}`, description: "Fictional.",
    categoryId: lookups.categories[2].id, locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();
  const [r1, r2] = await Promise.all([(await apiAs(TECH)).post(`/api/tickets/${t.number}/assign-to-me`), (await apiAs(TECH2)).post(`/api/tickets/${t.number}/assign-to-me`)]);
  expect([r1.status(), r2.status()].every((s) => s === 200 || s === 409)).toBe(true);
  const final = await (await apiAs(TECH)).get(`/api/tickets/${t.number}`).then((r) => r.json());
  expect(["Jordan Lee", "Sam Patel"]).toContain(final.assignee.name);
  const assignedEvents = final.activity.filter((x: { type: string }) => x.type === "Assigned");
  expect(assignedEvents.at(-1).description).toContain(final.assignee.name);
});
