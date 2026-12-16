import { expect, test } from "@playwright/test";
import { apiAs, EMPLOYEE2, pageErrors, session, TECH, TECH2, unique } from "./helpers";

// Each test opens its own browser sessions; close them so long cross-browser runs don't pile up live connections.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

test.describe.configure({ mode: "serial" });
const tag = unique();
let numbers: number[] = [];

test.beforeAll(async () => {
  const emp = await apiAs(EMPLOYEE2);
  const lookups = await (await emp.get("/api/lookups")).json();
  const dc = lookups.locations.find((l: { name: string }) => l.name === "Kenosha").id;
  numbers = [];
  for (const [i, s] of ["Dock 4 handheld scanner", "Dock 5 handheld scanner", "Dock 6 handheld scanner"].entries()) {
    const t = await (await emp.post("/api/tickets", { data: { subject: `${s} offline ${tag}`, description: "Fictional.", categoryId: lookups.categories[2].id,
      locationId: dc, businessImpact: i === 0 ? "ProductionOrShippingStopped" : "MultipleEmployeesAffected" } })).json();
    numbers.push(t.number);
  }
});

test("queue search, filters, sorting and critical marking", async ({ browser }) => {
  const page = await session(browser, TECH);
  await page.goto("/desk/tickets");
  await page.getByLabel("Search tickets", { exact: true }).fill(tag);
  for (const n of numbers) await expect(page.getByTestId(`row-${n}`)).toBeVisible();
  await expect(page.getByTestId(`row-${numbers[0]}`)).toHaveClass(/row-critical/);
  await page.getByLabel("Priority").selectOption("P1Critical");
  await expect(page.getByTestId(`row-${numbers[1]}`)).toHaveCount(0);
  await expect(page.getByTestId(`row-${numbers[0]}`)).toBeVisible();
  await expect(page).toHaveURL(/priority=P1Critical/);
  await page.getByLabel("Priority").selectOption("");
  await page.getByRole("button", { name: /^ID/ }).click();
  await expect(page).toHaveURL(/sort=number/);
  await expect(page.locator("tbody tr")).toHaveCount(3);
  const first = await page.locator("tbody tr").first().getAttribute("data-testid");
  await page.getByRole("button", { name: /^ID/ }).click();
  await expect(page.locator("tbody tr").first()).not.toHaveAttribute("data-testid", first!);
  const order = await page.locator("tbody tr").evaluateAll((rows) => rows.map((r) => Number(r.getAttribute("data-testid")!.slice(4))));
  expect(order).toEqual([...order].sort((x, y) => (order[0]! < order[1]! ? x - y : y - x)));
  // Ticket ID search jumps straight to the ticket.
  await page.getByLabel("Search tickets", { exact: true }).fill(`BW-${numbers[2]}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(pageErrors(page)).toEqual([]);
});

test("bulk assignment to another technician", async ({ browser }) => {
  const page = await session(browser, TECH);
  await page.goto("/desk/unassigned");
  await page.getByLabel("Search tickets", { exact: true }).fill(tag);
  await expect(page).toHaveURL(new RegExp(`q=${tag}`));          // the search has been applied before selecting
  await expect(page.locator("tbody tr")).toHaveCount(numbers.length);
  for (const n of numbers) await page.getByLabel(`Select BW-${n}`).first().check();
  await expect(page.getByRole("region", { name: "Bulk actions" })).toContainText("3 selected");
  await page.getByLabel("Assign selected to").selectOption({ label: "Sam Patel" });
  await page.getByRole("button", { name: "Apply" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Assign" }).click();
  await expect(page.locator(".toast-success").last()).toContainText("Sam Patel");
  await expect(page.getByTestId(`row-${numbers[0]}`)).toHaveCount(0);

  const sam = await session(browser, TECH2);
  await sam.goto("/desk/mine");
  await sam.getByLabel("Search tickets", { exact: true }).fill(tag);
  for (const n of numbers) await expect(sam.getByTestId(`row-${n}`)).toBeVisible();
});

test("saved views keep a technician's filters and are private to them", async ({ browser }) => {
  const page = await session(browser, TECH);
  await page.goto("/desk/tickets?locationId=3&priority=P2High");
  await page.getByRole("button", { name: "Save view" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`Kenosha high ${tag}`);
  await page.getByRole("dialog").getByRole("button", { name: "Save view" }).click();
  await expect(page.locator(".toast-success").last()).toContainText("Saved view");
  await expect(page.getByRole("button", { name: "Delete view" })).toBeVisible();   // the current filters now match the saved view
  await page.goto("/desk/tickets");
  await page.getByLabel("Saved views").selectOption({ label: `Kenosha high ${tag}` });
  await expect(page).toHaveURL(/locationId=3/);
  await expect(page).toHaveURL(/priority=P2High/);
  const other = await apiAs(TECH2);
  const theirs = await (await other.get("/api/saved-views")).json();
  expect(theirs.some((v: { name: string }) => v.name === `Kenosha high ${tag}`)).toBe(false);
  await page.getByRole("button", { name: "Delete view" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete view" }).click();
  await expect(page.getByLabel("Saved views").locator("option", { hasText: `Kenosha high ${tag}` })).toHaveCount(0);
});

test("overview metrics come from the server and match the queue", async ({ browser }) => {
  const page = await session(browser, TECH);
  const api = await apiAs(TECH);
  const dash = await (await api.get("/api/dashboard")).json();
  await page.goto("/desk");
  await expect(page.getByTestId("m-open")).toContainText(String(dash.allOpen));
  await expect(page.getByTestId("m-unassigned")).toContainText(String(dash.unassigned));
  await expect(page.getByTestId("m-critical")).toContainText(String(dash.critical));
  const unassigned = await (await api.get("/api/tickets?view=unassigned&pageSize=1")).json();
  expect(unassigned.totalCount).toBe(dash.unassigned);
});

test("queue auto-refreshes: a ticket submitted elsewhere appears without reloading", async ({ browser }) => {
  const page = await session(browser, TECH);
  await page.goto("/desk/unassigned");
  const emp = await apiAs(EMPLOYEE2);
  const lookups = await (await emp.get("/api/lookups")).json();
  const t = await (await emp.post("/api/tickets", { data: { subject: `Wi-Fi drops in break room ${tag}`, description: "Fictional.", categoryId: lookups.categories[6].id,
    locationId: lookups.locations[0].id, businessImpact: "GeneralRequest" } })).json();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId(`row-${t.number}`)).toBeVisible();
});
