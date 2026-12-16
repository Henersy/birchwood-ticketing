import { expect, test, type Page } from "@playwright/test";
import { ADMIN, apiAs, EMPLOYEE, EMPLOYEE2, pageErrors, session, TECH, unique } from "./helpers";

// Open/close buttons on tickets, for IT (Close, Reopen) and employees (Close ticket, Reopen ticket).
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

async function newTicket(email: string, subject: string) {
  const api = await apiAs(email);
  const l = await (await api.get("/api/lookups")).json();
  const r = await api.post("/api/tickets", { data: { subject, description: "Fictional test ticket for the open and close buttons.",
    categoryId: l.categories[0].id, locationId: l.locations[0].id, businessImpact: "SingleEmployeeAffected" } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json() as Promise<{ number: number; displayNumber: string; rowVersion: string }>;
}
const noErrors = (...pages: Page[]) => { for (const p of pages) expect(pageErrors(p), "page errors").toEqual([]); };

test("IT closes a ticket with confirmation; only an administrator can reopen it", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Barcode scanner won't pair with dock ${unique()}`);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${t.number}`);

  // Cancelling the confirmation changes nothing.
  await tech.getByRole("button", { name: "Close", exact: true }).click();
  const dialog = tech.getByRole("dialog");
  await expect(dialog).toContainText(`Close ${t.displayNumber}?`);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(tech.getByRole("button", { name: "Close", exact: true })).toBeVisible();

  await tech.getByRole("button", { name: "Close", exact: true }).click();
  await tech.getByRole("dialog").getByRole("button", { name: "Close ticket" }).click();
  await expect(tech.getByText(`${t.displayNumber} closed.`)).toBeVisible();
  await expect(tech.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  await expect(tech.getByRole("button", { name: "Reopen" })).toHaveCount(0); // technicians can't reopen closed tickets

  // The employee sees it closed, with no close button and replies turned off.
  const emp = await session(browser, EMPLOYEE);
  await emp.goto(`/tickets/${t.number}`);
  await expect(emp.getByText("This ticket is closed, so replies are turned off.")).toBeVisible();
  await expect(emp.getByRole("button", { name: "Close ticket" })).toHaveCount(0);

  // An administrator reopens it.
  const admin = await session(browser, ADMIN);
  await admin.goto(`/desk/tickets/${t.number}`);
  await admin.getByRole("button", { name: "Reopen" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Reopen ticket" }).click();
  await expect(admin.getByText(`${t.displayNumber} reopened.`)).toBeVisible();
  await expect(admin.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  const api = await apiAs(TECH);
  expect((await (await api.get(`/api/tickets/${t.number}`)).json()).status).toBe("Open");
  noErrors(tech, emp, admin);
});

test("IT reopens a resolved ticket straight away", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Outlook keeps asking for password ${unique()}`);
  const api = await apiAs(TECH);
  const r = await api.patch(`/api/tickets/${t.number}`, { data: { rowVersion: t.rowVersion, status: "Resolved", resolutionNotes: "Cleared saved credentials." } });
  expect(r.status()).toBe(200);
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${t.number}`);
  await tech.getByRole("button", { name: "Reopen" }).click();
  await tech.getByRole("dialog").getByRole("button", { name: "Reopen ticket" }).click();
  await expect(tech.getByText(`${t.displayNumber} reopened.`)).toBeVisible();
  expect((await (await api.get(`/api/tickets/${t.number}`)).json()).status).toBe("Open"); // saved, not just changed in the form
  noErrors(tech);
});

test("an employee closes their own ticket; IT sees who closed it; other employees can't", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Label printer offline in shipping ${unique()}`);
  const other = await apiAs(EMPLOYEE2);
  expect((await other.post(`/api/tickets/${t.number}/close`, { data: {} })).status()).toBe(404);

  const emp = await session(browser, EMPLOYEE);
  await emp.goto(`/tickets/${t.number}`);
  await emp.getByRole("button", { name: "Close ticket" }).click();
  const dialog = emp.getByRole("dialog");
  await dialog.getByLabel("Reason (optional)").fill("It came back online after a restart.");
  await dialog.getByRole("button", { name: "Close ticket" }).click();
  await expect(emp.getByText(`${t.displayNumber} closed. IT has been told.`)).toBeVisible();
  await expect(emp.getByText("This ticket is closed, so replies are turned off.")).toBeVisible();
  await expect(emp.getByRole("button", { name: "Close ticket" })).toHaveCount(0);
  await expect(emp.getByRole("button", { name: "Reopen ticket" })).toHaveCount(0);

  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${t.number}`);
  await expect(tech.getByText("Closed by the requester: It came back online after a restart.")).toBeVisible();
  noErrors(emp, tech);
});

test("an employee reopens a resolved ticket from the button at the top", async ({ browser }) => {
  const t = await newTicket(EMPLOYEE, `Wi-Fi drops in the break room ${unique()}`);
  const api = await apiAs(TECH);
  expect((await api.patch(`/api/tickets/${t.number}`, { data: { rowVersion: t.rowVersion, status: "Resolved", resolutionNotes: "Moved to the 5 GHz network." } })).status()).toBe(200);
  const emp = await session(browser, EMPLOYEE);
  await emp.goto(`/tickets/${t.number}`);
  await expect(emp.getByRole("button", { name: "Close ticket" })).toBeVisible(); // can also confirm it's fixed
  await emp.getByRole("button", { name: "Reopen ticket" }).click();
  const dialog = emp.getByRole("dialog");
  await dialog.getByLabel("What's still not working?").fill("Still dropping every hour.");
  await dialog.getByRole("button", { name: "Reopen ticket" }).click();
  await expect(emp.getByText(`${t.displayNumber} reopened. IT has been told.`)).toBeVisible();
  noErrors(emp);
});
