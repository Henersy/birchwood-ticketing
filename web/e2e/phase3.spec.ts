import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { ADMIN, apiAs, DOMAIN, EMPLOYEE, EMPLOYEE2, pageErrors, session, TECH, TECH2, unique } from "./helpers";

// Each test opens its own browser sessions; close them so long cross-browser runs don't pile up live connections.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

/**
 * Phase 3: real-time sync, duplicate detection, incidents, merging, service requests with approvals,
 * CSV export, notifications, keyboard shortcuts and the new permission boundaries.
 * Several browser sessions (employee, second employee, manager, technicians, administrator) against the real API and SQL Server.
 */
const MANAGER = `morgan.blake@${DOMAIN}`;  // Dana's fictional manager

async function lookups(api: APIRequestContext) { return (await api.get("/api/lookups")).json(); }
async function newTicket(email: string, subject: string, extra: Record<string, unknown> = {}) {
  const api = await apiAs(email);
  const l = await lookups(api);
  const r = await api.post("/api/tickets", { data: { subject, description: "Fictional test ticket for Phase 3 browser tests.",
    categoryId: l.categories.find((c: { name: string }) => c.name.startsWith("Printer"))?.id ?? l.categories[0].id, locationId: l.locations[0].id,
    businessImpact: "SingleEmployeeAffected", ...extra } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}
const noErrors = (...pages: Page[]) => { for (const p of pages) expect(pageErrors(p), "page errors").toEqual([]); };

test("real-time: a reply from the employee appears in the technician's open ticket within seconds (SignalR, not polling)", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Zebra ZT411 on Line 2 not feeding labels ${unique()}`);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${t.number}`);
  await expect(tech.getByTestId("live-status")).toHaveAttribute("data-status", "live", { timeout: 15_000 });
  const emp = await session(browser, EMPLOYEE);
  await emp.goto(`/tickets/${t.number}`);
  const msg = `Label roll replaced, still jamming ${unique()}`;
  await emp.getByLabel("Your reply").fill(msg);
  await emp.getByRole("button", { name: "Send reply" }).click();
  await expect(emp.getByText(msg)).toBeVisible();
  // Polling here is 2 minutes while live, so seeing it within 8 s proves the push worked.
  await expect(tech.getByText(msg)).toBeVisible({ timeout: 8_000 });

  // The other direction: technician assigns, the employee's open page updates.
  await tech.getByRole("button", { name: "Assign to me" }).click();
  await expect(emp.getByText("Jordan Lee", { exact: false }).first()).toBeVisible({ timeout: 8_000 });
  noErrors(tech, emp);
});

test("real-time falls back to polling when the hub can't connect", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5114" });
  await ctx.route("**/hubs/helpdesk/**", (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("listitem").filter({ hasText: "Jordan Lee" }).first().click();
  await expect(page.locator(".user-menu-btn")).toContainText("Jordan Lee");
  await page.goto("/desk");
  await expect(page.getByTestId("live-status")).toHaveAttribute("data-status", "polling", { timeout: 20_000 });
  await expect(page.getByTestId("m-open")).toBeVisible();
  await ctx.close();
});

test("duplicate detection suggests the employee's own open ticket, never another employee's", async ({ browser }) => {
  const tag = unique();
  const subject = `Handheld barcode scanner won't pair with Wi-Fi in dock ${tag}`;
  await newTicket(EMPLOYEE, subject);
  const dana = await session(browser, EMPLOYEE);
  await dana.goto("/submit");
  await dana.getByLabel("Subject").fill(`Barcode scanner won't pair with Wi-Fi in dock ${tag}`);
  await dana.getByLabel("Description").fill("The handheld scanner keeps dropping off the network in the dock area.");
  const box = dana.getByTestId("duplicates");
  await expect(box).toBeVisible({ timeout: 8_000 });
  await expect(box).toContainText(tag);
  await expect(box).toContainText("your ticket");

  const chris = await session(browser, EMPLOYEE2);
  await chris.goto("/submit");
  await chris.getByLabel("Subject").fill(`Barcode scanner won't pair with Wi-Fi in dock ${tag}`);
  await chris.getByLabel("Description").fill("The handheld scanner keeps dropping off the network in the dock area.");
  await chris.waitForTimeout(2_000);
  await expect(chris.getByText(tag, { exact: false }).filter({ hasNot: chris.getByLabel("Subject") })).toHaveCount(0);
  // API check too: Chris's duplicate check never returns Dana's ticket.
  const api = await apiAs(EMPLOYEE2);
  const l = await lookups(api);
  const dups = await (await api.post("/api/tickets/duplicates", { data: { subject: `Barcode scanner won't pair with Wi-Fi in dock ${tag}`, description: "x", categoryId: l.categories[0].id } })).json();
  expect(JSON.stringify(dups)).not.toContain(tag);
  noErrors(dana, chris);
});

test("incident: technician declares a major incident from a ticket, links a second employee's ticket; each employee sees only the public summary", async ({ browser }) => {
  const tag = unique();
  const a = await newTicket(EMPLOYEE, `ERP order screen frozen at Columbus ${tag}`);
  const b = await newTicket(EMPLOYEE2, `Can't print pick lists, ERP not responding ${tag}`);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${a.number}`);
  await tech.getByRole("button", { name: "Incident", exact: true }).click();
  await tech.getByRole("button", { name: "Declare a new incident" }).click();
  await tech.getByLabel("Title").fill(`ERP unavailable at all sites ${tag}`);
  await tech.getByLabel("What's happening").fill("ERP application server not responding. Orders and pick lists blocked.");
  await tech.getByLabel("Incident priority").selectOption({ index: 0 });
  await tech.getByRole("checkbox", { name: /Major incident/ }).check();
  await tech.getByRole("dialog").getByRole("button", { name: "Declare incident" }).click();
  await expect(tech).toHaveURL(/\/desk\/incidents\/\d+$/);
  const incNumber = Number(tech.url().split("/").pop());

  await tech.getByLabel("Ticket numbers to link").fill(`BW-${b.number}`);
  await tech.getByRole("button", { name: "Link tickets" }).click();
  await expect(tech.getByText(`Can't print pick lists, ERP not responding ${tag}`)).toBeVisible();

  const chris = await session(browser, EMPLOYEE2);
  await chris.goto(`/tickets/${b.number}`);
  const strip = chris.getByTestId("incident-strip");
  await expect(strip).toContainText(`ERP unavailable at all sites ${tag}`);
  await expect(strip.getByRole("link")).toHaveCount(0);             // no link to the IT incident page
  await expect(chris.getByText(`ERP order screen frozen at Columbus ${tag}`)).toHaveCount(0);   // Dana's ticket isn't shown
  // The incident itself is IT-only.
  const api = await apiAs(EMPLOYEE2);
  expect((await api.get(`/api/incidents/${incNumber}`)).status()).toBe(403);
  expect((await api.get(`/api/tickets/${a.number}`)).status()).toBe(404);
  noErrors(tech, chris);
});

test("merge: confirmation is required, the merged ticket points to the kept one, history is preserved", async ({ browser }) => {
  const tag = unique();
  const keep = await newTicket(EMPLOYEE, `Outlook keeps asking for password ${tag}`);
  const dup = await newTicket(EMPLOYEE, `Outlook password prompt again ${tag}`);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${dup.number}`);
  await tech.getByRole("button", { name: "Merge", exact: true }).click();
  await tech.getByLabel("Keep this ticket").fill(`BW-${keep.number}`);
  await expect(tech.getByRole("dialog").getByText(`Outlook keeps asking for password ${tag}`)).toBeVisible();
  await tech.getByRole("dialog").getByRole("button", { name: "Merge tickets" }).click();
  await expect(tech.getByText(`BW-${dup.number} merged into BW-${keep.number}.`)).toBeVisible();
  await expect(tech.getByRole("dialog")).toHaveCount(0);
  const api = await apiAs(TECH);
  const merged = await (await api.get(`/api/tickets/${dup.number}`)).json();
  expect(merged.status).toBe("Closed");
  expect(merged.extras.mergedInto.number).toBe(keep.number);
  const kept = await (await api.get(`/api/tickets/${keep.number}`)).json();
  expect(kept.extras.mergedFrom.map((x: { number: number }) => x.number)).toContain(dup.number);
  expect(JSON.stringify(merged.activity)).toContain("erged");

  // Different requesters need explicit confirmation (409 without it).
  const other = await newTicket(EMPLOYEE2, `Outlook password prompt on Kenosha PC ${tag}`);
  const r = await api.post(`/api/tickets/${other.number}/merge`, { data: { targetNumber: keep.number, confirmDifferentRequesters: false } });
  expect(r.status()).toBe(409);
  noErrors(tech);
});

test("service request with two approval stages: manager approves, admin approves, only then IT can work it; nobody else can decide", async ({ browser }) => {
  const tag = unique();
  const dana = await session(browser, EMPLOYEE);
  await dana.goto("/request");
  await dana.getByTestId("catalog-shared-folder").click();
  await dana.getByLabel("Folder path or name").fill(`\\\\bw-fs01\\Production\\Line3-${tag}`);
  await dana.getByLabel("Access needed").selectOption("Read only");
  await dana.getByLabel("Why do you need it?").fill("Need to read the Line 3 changeover checklists.");
  await dana.getByRole("button", { name: "Submit request" }).click();
  await expect(dana).toHaveURL(/\/tickets\/\d+$/);
  const n = Number(dana.url().split("/").pop());
  await expect(dana.getByText("Waiting for approval.").first()).toBeVisible();

  // IT can't start work while approval is pending, and can't decide for the manager.
  const techApi = await apiAs(TECH);
  const cur = await (await techApi.get(`/api/tickets/${n}`)).json();
  expect((await techApi.patch(`/api/tickets/${n}`, { data: { rowVersion: cur.rowVersion, status: "InProgress" } })).status()).toBe(400);
  const approvalId = cur.extras.request.approvals[0].id;
  expect((await techApi.post(`/api/approvals/${approvalId}/decision`, { data: { approve: true } })).status()).toBe(404);
  // The requester can't approve their own request either.
  expect((await (await apiAs(EMPLOYEE)).post(`/api/approvals/${approvalId}/decision`, { data: { approve: true } })).status()).toBe(404);

  // Manager approves in their own session.
  const manager = await session(browser, MANAGER);
  await manager.goto("/approvals");
  const card = manager.getByTestId(`approval-${n}`);
  await expect(card).toContainText(`Line3-${tag}`);
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(manager.getByTestId(`approval-${n}`)).toHaveCount(0);
  // Deciding again is refused.
  expect((await (await apiAs(MANAGER)).post(`/api/approvals/${approvalId}/decision`, { data: { approve: true } })).status()).toBe(409);

  // Stage 2: any administrator.
  const admin = await session(browser, ADMIN);
  await admin.goto("/desk/approvals");
  await admin.getByTestId(`approval-${n}`).getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByTestId(`approval-${n}`)).toHaveCount(0);

  const after = await (await techApi.get(`/api/tickets/${n}`)).json();
  expect(after.extras.request.approvalState).toBe("Approved");
  expect((await techApi.patch(`/api/tickets/${n}`, { data: { rowVersion: after.rowVersion, status: "InProgress" } })).status()).toBe(200);
  await dana.reload();
  await expect(dana.getByText("Waiting for approval.")).toHaveCount(0);
  noErrors(dana, manager, admin);
});

test("rejecting a request needs a comment; the employee sees the rejection and the ticket closes", async ({ browser }) => {
  const api = await apiAs(EMPLOYEE);
  const cat = await (await api.get("/api/catalog")).json();
  const type = cat.find((c: { key: string }) => c.key === "network-access");
  const l = await lookups(api);
  const t = await (await api.post("/api/catalog/requests", { data: { requestTypeId: type.id, locationId: l.locations[0].id,
    answers: { accessType: "VPN (remote access)", reason: `Work from home on weekends ${unique()}` } } })).json();
  const manager = await session(browser, MANAGER);
  await manager.goto("/approvals");
  const card = manager.getByTestId(`approval-${t.number}`);
  await card.getByRole("button", { name: "Reject" }).click();
  await expect(card.getByText("Say why you're rejecting it")).toBeVisible();
  await card.getByLabel("Comment").fill("Not needed for this role. Talk to me first.");
  await card.getByRole("button", { name: "Reject" }).click();
  await expect(manager.getByTestId(`approval-${t.number}`)).toHaveCount(0);
  const dana = await session(browser, EMPLOYEE);
  await dana.goto(`/tickets/${t.number}`);
  await expect(dana.getByText("Not approved.")).toBeVisible();
  await expect(dana.getByText("Not needed for this role. Talk to me first.").first()).toBeVisible();
  const t2 = await (await (await apiAs(EMPLOYEE)).get(`/api/tickets/${t.number}`)).json();
  expect(t2.status).toBe("Closed");
  noErrors(manager, dana);
});

test("CSV export: IT only, no internal notes, spreadsheet formulas neutralised", async ({ browser }) => {
  const tag = unique();
  const evil = `=HYPERLINK("http://example.invalid","click") ${tag}`;
  const t = await newTicket(EMPLOYEE, evil);
  const techApi = await apiAs(TECH);
  const cur = await (await techApi.get(`/api/tickets/${t.number}`)).json();
  await techApi.post(`/api/tickets/${t.number}/comments`, { data: { body: `SECRET-NOTE-${tag}`, isInternal: true } });
  expect(cur.number).toBe(t.number);

  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets?q=${tag}`);
  await expect(tech.getByText(tag).first()).toBeVisible();
  const [dl] = await Promise.all([tech.waitForEvent("download"), tech.getByRole("button", { name: "Export CSV" }).click()]);
  const csv = await (await import("node:fs")).promises.readFile((await dl.path())!, "utf8");
  expect(csv).toContain(tag);
  expect(csv).not.toContain(`SECRET-NOTE-${tag}`);
  expect(csv).toContain(`"'=HYPERLINK`);
  expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);

  expect((await (await apiAs(EMPLOYEE)).get("/api/tickets/export")).status()).toBe(403);
  expect((await (await apiAs(null)).get("/api/tickets/export")).status()).toBe(401);
  noErrors(tech);
});

test("notification centre: the assigned technician gets an unread notification and can open the ticket from it", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Wi-Fi drops at QA lab bench ${unique()}`);
  const sam = await session(browser, TECH2);
  await sam.goto("/desk");
  const before = Number((await sam.getByTestId("bell").getAttribute("data-unread")) ?? "0");
  const jordan = await apiAs(TECH);
  const team = await (await jordan.get("/api/technicians")).json();
  const samId = team.find((x: { name: string }) => x.name === "Sam Patel").id;
  const cur = await (await jordan.get(`/api/tickets/${t.number}`)).json();
  expect((await jordan.post(`/api/tickets/${t.number}/assign`, { data: { assigneeId: samId, rowVersion: cur.rowVersion } })).status()).toBe(200);
  await expect.poll(async () => Number((await sam.getByTestId("bell").getAttribute("data-unread")) ?? "0"), { timeout: 10_000 }).toBeGreaterThan(before);
  await sam.getByTestId("bell").click();
  const panel = sam.getByRole("dialog", { name: "Notifications" });
  await expect(panel).toContainText(`BW-${t.number}`);
  await panel.locator(".notif.unread").filter({ hasText: `BW-${t.number}` }).first().click();
  await expect(sam).toHaveURL(new RegExp(`/desk/tickets/${t.number}$`));
  noErrors(sam);
});

test("keyboard shortcuts navigate the IT Desk and stay off while typing", async ({ browser }) => {
  const tech = await session(browser, TECH);
  await tech.goto("/desk");
  await expect(tech.getByRole("heading", { name: "Overview" })).toBeVisible();
  // The shortcut listener attaches just after the first render; retry the key presses until it is there.
  await expect(async () => {
    await tech.keyboard.press("g"); await tech.keyboard.press("u");
    await expect(tech).toHaveURL(/\/desk\/unassigned/, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await tech.keyboard.press("g"); await tech.keyboard.press("i");
  await expect(tech).toHaveURL(/\/desk\/incidents/);
  await tech.keyboard.press("Shift+?");
  await expect(tech.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await tech.keyboard.press("Escape");
  await tech.getByLabel("Search incidents").fill("gu");
  await expect(tech).toHaveURL(/\/desk\/incidents/);
  noErrors(tech);
});

test("watchers, tags, favourites and assignment suggestions in the ticket workspace", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Label printer on Line 4 printing blank ${unique()}`);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${t.number}`);
  await tech.getByLabel("Add tag").fill("zebra");
  await tech.getByLabel("Add tag").press("Enter");
  await expect(tech.getByTestId("tags")).toContainText("zebra");
  await tech.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(tech.getByRole("button", { name: "Unwatch" })).toBeVisible();
  await tech.getByRole("button", { name: "Add to favourites" }).click();
  await expect(tech.getByRole("button", { name: "Remove from favourites" })).toBeVisible();
  await tech.getByRole("button", { name: "Suggest a technician" }).click();
  await expect(tech.getByTestId("suggestion").first()).toBeVisible();
  // Suggestions never assign by themselves.
  const api = await apiAs(TECH);
  expect((await (await api.get(`/api/tickets/${t.number}`)).json()).assignee).toBeNull();
  await tech.goto("/desk/favorites");
  await expect(tech.getByText(`BW-${t.number}`).first()).toBeVisible();
  // Employees never see tags or watchers.
  const emp = await (await (await apiAs(EMPLOYEE)).get(`/api/tickets/${t.number}`)).json();
  expect(emp.tags ?? []).toEqual([]);
  expect(JSON.stringify(emp.extras ?? {})).not.toContain("zebra");
  expect(JSON.stringify(emp.extras ?? {})).not.toContain("Jordan Lee");
  noErrors(tech);
});

test("administration: SLA calendars, escalation rules and request types are labelled as demonstration defaults; technicians can't reach them", async ({ browser }) => {
  const admin = await session(browser, ADMIN);
  for (const tab of ["sla", "calendars", "escalation", "requests"]) {
    await admin.goto(`/desk/admin/${tab}`);
    await expect(admin.getByText("Demonstration defaults.")).toBeVisible();
  }
  await admin.goto("/desk/admin/automation");
  await expect(admin.getByTestId("auto-assign")).not.toBeChecked();
  const techApi = await apiAs(TECH);
  for (const p of ["/api/admin/schedules", "/api/admin/escalation-rules", "/api/admin/request-types", "/api/admin/app-settings"]) {
    expect((await techApi.get(p)).status(), p).toBe(403);
  }
  noErrors(admin);
});

test("internal notes don't change the time employees see as 'last updated'", async () => {
  const t = await newTicket(EMPLOYEE, `Shared drive mapping lost ${unique()}`);
  const emp = await apiAs(EMPLOYEE);
  const before = (await (await emp.get(`/api/tickets/${t.number}`)).json()).updatedAt;
  await new Promise((r) => setTimeout(r, 1_100));
  await (await apiAs(TECH)).post(`/api/tickets/${t.number}/comments`, { data: { body: "Internal: checking GPO.", isInternal: true } });
  const after = (await (await emp.get(`/api/tickets/${t.number}`)).json()).updatedAt;
  expect(after).toBe(before);
  const staff = (await (await (await apiAs(TECH)).get(`/api/tickets/${t.number}`)).json()).updatedAt;
  expect(staff).not.toBe(before);
});
