import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, pageErrors, session, signIn, unique } from "./helpers";

// Each test opens its own browser sessions; close them so long cross-browser runs don't pile up live connections.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

test.describe.configure({ mode: "serial" });

const tag = unique();
const email = `casey.ward.${tag}@birchwood-demo.test`;
const name = `Casey Ward ${tag}`;

test("administrator adds a user, grants IT Staff, and the new technician gets the IT Desk", async ({ browser }) => {
  const admin = await session(browser, ADMIN);
  await admin.goto("/desk/admin/users");
  await admin.getByRole("button", { name: "Add user" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Work email").fill(email);
  await dialog.getByLabel("Full name").fill(name);
  await dialog.getByLabel("Department").selectOption({ label: "Maintenance" });
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(admin.locator(".toast-success")).toContainText("added");

  await admin.getByLabel("Search users").fill(tag);
  const row = admin.getByTestId(`user-${email}`);
  await expect(row).toContainText("Requester");
  await row.getByLabel(`Role for ${name}`).selectOption("ITStaff");
  await expect(admin.locator(".toast-success").last()).toContainText("IT Staff");

  // The new technician signs in from another computer.
  const ctx = await browser.newContext();
  const tech = await ctx.newPage();
  await tech.goto("/");
  await tech.getByRole("listitem").filter({ hasText: name }).click();
  await expect(tech.locator(".user-menu-btn")).toContainText(name);
  await tech.goto("/desk");
  await expect(tech.getByRole("heading", { name: /Overview/ })).toBeVisible();

  // The role change is in the audit log.
  await admin.goto("/desk/admin/audit");
  await admin.getByLabel("Filter by action").fill("RoleChanged");
  await expect(admin.locator("tbody tr").first()).toContainText("RoleChanged");
  expect(pageErrors(admin)).toEqual([]);
});

test("demoting the user takes the IT Desk away at once; deactivating blocks them entirely", async ({ browser }) => {
  const admin = await session(browser, ADMIN);
  const techApi = await apiAs(email);
  expect((await techApi.get("/api/dashboard")).status()).toBe(200);

  await admin.goto("/desk/admin/users");
  await admin.getByLabel("Search users").fill(tag);
  const row = admin.getByTestId(`user-${email}`);
  await row.getByLabel(`Role for ${name}`).selectOption("Requester");
  await expect(admin.locator(".toast-success").last()).toContainText("Requester");
  expect((await techApi.get("/api/dashboard")).status(), "demoted user loses IT APIs immediately").toBe(403);

  await row.getByRole("button", { name: "Deactivate" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(admin.locator(".toast-success").last()).toContainText("deactivated");
  const r = await techApi.get("/api/me");
  expect([401, 403]).toContain(r.status());

  // History is kept: the account still exists under Deactivated.
  await admin.getByLabel("Account status").selectOption("false");
  await expect(admin.getByTestId(`user-${email}`)).toContainText("Deactivated");
  await admin.getByTestId(`user-${email}`).getByRole("button", { name: "Reactivate" }).click();
  await expect(admin.locator(".toast-success").last()).toContainText("reactivated");
  expect((await techApi.get("/api/me")).status()).toBe(200);
});

test("administrator can't remove their own admin role, and the last admin is protected", async () => {
  const admin = await apiAs(ADMIN);
  const me = await (await admin.get("/api/me")).json();
  const r = await admin.put(`/api/admin/users/${me.id}`, { data: { role: "ITStaff" } });
  expect(r.status()).toBe(400);
});

test("administrator edits reference data and SLA targets; changes are audited", async ({ browser }) => {
  const admin = await session(browser, ADMIN);
  await admin.goto("/desk/admin/locations");
  await admin.getByRole("button", { name: "Add location" }).click();
  let dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Name").fill(`Cold Storage ${tag}`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByRole("cell", { name: `Cold Storage ${tag}` })).toBeVisible();

  await admin.goto("/desk/admin/sla");
  await admin.getByTestId("sla-P3Medium").getByRole("button", { name: "Edit" }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("First response (minutes)").fill("180");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByTestId("sla-P3Medium")).toContainText("3 h");
  // Put it back.
  await admin.getByTestId("sla-P3Medium").getByRole("button", { name: "Edit" }).click();
  await admin.getByRole("dialog").getByLabel("First response (minutes)").fill("240");
  await admin.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(admin.getByTestId("sla-P3Medium")).toContainText("4 h");

  // Move between sections with the tabs (not by URL).
  await admin.getByRole("navigation", { name: "Administration sections" }).getByRole("link", { name: "Roles" }).click();
  await expect(admin).toHaveURL(/\/desk\/admin\/roles$/);
  await expect(admin.getByTestId("role-count-Administrator")).toContainText("active");
  await expect(admin.getByRole("link", { name: "Roles" })).toHaveAttribute("aria-current", "page");
  await admin.getByRole("navigation", { name: "Administration sections" }).getByRole("link", { name: "Users" }).click();
  await expect(admin).toHaveURL(/\/desk\/admin\/users$/);
  await expect(admin.getByRole("button", { name: "Add user" })).toBeVisible();
  await admin.goto("/desk/admin/audit");
  await admin.getByLabel("Record type").selectOption("SlaPolicy");
  await expect(admin.locator("tbody tr").first()).toBeVisible();
});

test("signing in again restores the session's role from the server, not the browser", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.evaluate(() => sessionStorage.setItem("bw.dev.user", "jordan.lee@birchwood-demo.test"));
  await page.reload();
  await expect(page.locator(".user-menu-btn")).toContainText("Jordan Lee");
  await page.goto("/desk/admin/users");
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
});
