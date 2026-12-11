import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, EMPLOYEE, EMPLOYEE2, session, TECH, unique } from "./helpers";

// Each test opens its own browser sessions; close them so long cross-browser runs don't pile up live connections.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

/** Restricted pages and APIs. The browser guards are cosmetic; the API checks are what protect data. */

test("an employee can't open the IT Desk or Administration pages", async ({ browser }) => {
  const page = await session(browser, EMPLOYEE);
  await expect(page.getByRole("link", { name: "IT Desk" })).toHaveCount(0);
  for (const url of ["/desk", "/desk/tickets", "/desk/admin/users"]) {
    await page.goto(url);
    await expect(page.getByText("You don't have access to this page")).toBeVisible();
  }
});

test("a technician can use the IT Desk but not Administration", async ({ browser }) => {
  const page = await session(browser, TECH);
  await page.goto("/desk");
  await expect(page.getByRole("heading", { name: /Overview/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  await page.goto("/desk/admin/users");
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
});

test("API: anonymous requests are refused", async () => {
  const anon = await apiAs(null);
  for (const path of ["/api/me", "/api/tickets", "/api/tickets/1", "/api/dashboard", "/api/admin/users", "/api/admin/audit"])
    expect((await anon.get(path)).status(), path).toBe(401);
  expect((await anon.post("/api/tickets", { data: {} })).status()).toBe(401);
});

test("API: a person signing in for the first time starts as a Requester with no IT access", async () => {
  // Mirrors Microsoft Entra ID sign-in: unknown accounts are created as Requesters, never as staff.
  const stranger = await apiAs(`new.starter.${unique()}@birchwood-demo.test`);
  const me = await (await stranger.get("/api/me")).json();
  expect(me.role).toBe("Requester");
  expect((await stranger.get("/api/dashboard")).status()).toBe(403);
  expect((await stranger.get("/api/admin/users")).status()).toBe(403);
});

test("API: employees get 403 on IT and admin endpoints and can't do IT-only actions", async () => {
  const emp = await apiAs(EMPLOYEE);
  const tech = await apiAs(TECH);
  for (const path of ["/api/dashboard", "/api/admin/users", "/api/admin/audit", "/api/admin/sla-policies", "/api/saved-views", "/api/lookups/technicians"])
    expect((await emp.get(path)).status(), path).toBe(403);
  for (const path of ["/api/admin/users", "/api/admin/audit", "/api/admin/settings"])
    expect((await tech.get(path)).status(), `tech ${path}`).toBe(403);

  const lookups = await (await emp.get("/api/lookups")).json();
  const created = await (await emp.post("/api/tickets", { data: {
    subject: `Barcode scanner won't pair ${unique()}`, description: "Fictional test ticket.", categoryId: lookups.categories[2].id,
    locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();
  const n = created.number;
  expect((await emp.post(`/api/tickets/${n}/comments`, { data: { body: "sneaky", isInternal: true } })).status()).toBe(403);
  expect((await emp.patch(`/api/tickets/${n}`, { data: { rowVersion: created.rowVersion, priority: "P1Critical" } })).status()).toBe(403);
  expect((await emp.post(`/api/tickets/${n}/assign`, { data: { assigneeId: 2 } })).status()).toBe(403);
  expect((await emp.post(`/api/tickets/bulk-assign`, { data: { ticketNumbers: [n], assigneeId: 2 } })).status()).toBe(403);
});

test("API: an employee can't see another employee's ticket, its files, or find it by search", async () => {
  const owner = await apiAs(EMPLOYEE2);
  const other = await apiAs(EMPLOYEE);
  const lookups = await (await owner.get("/api/lookups")).json();
  const secret = `Payroll PC ${unique()}`;
  const t = await (await owner.post("/api/tickets", { data: { subject: secret, description: "Fictional.", categoryId: lookups.categories[0].id,
    locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();
  const up = await owner.post(`/api/tickets/${t.number}/attachments`, { multipart: {
    file: { name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("fictional") }, isInternal: "false" } });
  expect(up.status()).toBe(201);
  const att = await up.json();

  expect((await other.get(`/api/tickets/${t.number}`)).status()).toBe(404);
  expect((await other.post(`/api/tickets/${t.number}/comments`, { data: { body: "hi", isInternal: false } })).status()).toBe(404);
  expect((await other.get(`/api/attachments/${att.id}`)).status()).toBe(404);
  const list = await (await other.get(`/api/tickets?view=all&q=${encodeURIComponent(secret)}`)).json();
  expect(list.totalCount).toBe(0);
  expect((await other.get(`/api/tickets?view=all`)).ok()).toBe(true);
  // ...while the owner can.
  expect((await owner.get(`/api/attachments/${att.id}`)).status()).toBe(200);
});

test("attachments: disguised executables and disallowed types are rejected (UI and API)", async ({ browser }) => {
  const emp = await apiAs(EMPLOYEE);
  const lookups = await (await emp.get("/api/lookups")).json();
  const t = await (await emp.post("/api/tickets", { data: { subject: `Laptop dock ${unique()}`, description: "Fictional.", categoryId: lookups.categories[0].id,
    locationId: lookups.locations[0].id, businessImpact: "SingleEmployeeAffected" } })).json();
  const fake = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)]);
  const r1 = await emp.post(`/api/tickets/${t.number}/attachments`, { multipart: { file: { name: "screenshot.png", mimeType: "image/png", buffer: fake } } });
  expect(r1.status()).toBe(400);
  const r2 = await emp.post(`/api/tickets/${t.number}/attachments`, { multipart: { file: { name: "invoice.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") } } });
  expect(r2.status()).toBe(400);

  // The UI reports the server's refusal clearly.
  const page = await session(browser, EMPLOYEE);
  await page.goto(`/tickets/${t.number}`);
  const files = page.getByRole("region", { name: "Attachments" });
  await files.getByTestId("file-input").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: fake });
  await files.getByRole("button", { name: /Upload 1/ }).click();
  await expect(page.locator(".toast-error")).toBeVisible();
  await expect(files.getByText("photo.png", { exact: true })).toHaveCount(0);
});

test("API: responses carry no-store and a locked-down CSP; the admin API is admin-only", async () => {
  const admin = await apiAs(ADMIN);
  const res = await admin.get("/api/me");
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(res.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect((await admin.get("/api/admin/users")).status()).toBe(200);
});
