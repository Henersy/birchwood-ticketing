import { expect, test } from "@playwright/test";
import { apiAs, EMPLOYEE, pageErrors, session, TECH, unique } from "./helpers";

// The IT Personnel Change Form in "Request something", and the three sites.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

test("locations are Columbus, Norcross and Kenosha", async () => {
  const l = await (await (await apiAs(EMPLOYEE)).get("/api/lookups")).json();
  const names: string[] = l.locations.map((x: { name: string }) => x.name);
  expect(names.slice(0, 3)).toEqual(["Columbus", "Norcross", "Kenosha"]); // other tests may add more sites after these
  expect(names.filter((n) => /Plant|Distribution/.test(n))).toEqual([]);
});

test("an employee fills in the IT Personnel Change Form, ticks software and attaches the signed form; IT sees it all", async ({ browser }) => {
  const name = `Casey Fictional ${unique()}`;
  const emp = await session(browser, EMPLOYEE);
  await emp.goto("/request");
  await emp.getByTestId("catalog-it-change-form").click();
  await expect(emp.getByRole("heading", { name: "IT Personnel Change Form" })).toBeVisible();

  // Required fields are checked before sending.
  await emp.getByRole("button", { name: "Submit request" }).click();
  await expect(emp.getByText("This is needed.").first()).toBeVisible();

  await emp.getByLabel("Type of change").selectOption("New hire");
  await emp.getByLabel("Effective date of change").fill("2026-12-21");
  await emp.getByLabel("Employee name").fill(name);
  await emp.getByLabel("Department / position").fill("Benefits coordinator");
  await emp.getByLabel("Division / location").selectOption("Norcross");
  await emp.getByLabel("Existing or past employee to duplicate").fill("Jamie Example");
  await emp.getByLabel("Computer needs").selectOption("Existing computer");
  await emp.getByLabel("Telephone needs").selectOption("Existing phone");
  await emp.getByLabel("Phone extension or radio / cell number").fill("1234");
  await emp.getByRole("checkbox", { name: "Microsoft Office" }).check();
  await emp.getByRole("checkbox", { name: "VPN" }).check();
  await emp.locator('input[type="file"]').setInputFiles({ name: "IT change form - signed.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nfictional test form\n%%EOF") });
  await emp.getByRole("button", { name: "Submit request" }).click();

  await expect(emp).toHaveURL(/\/tickets\/\d+$/);
  const number = Number(emp.url().split("/").pop());
  await expect(emp.getByText("IT Personnel Change Form: New hire")).toBeVisible();
  await expect(emp.getByText("IT change form - signed.pdf", { exact: true })).toBeVisible();

  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${number}`);
  await expect(tech.getByText(name).first()).toBeVisible();
  await expect(tech.getByText("Microsoft Office, VPN").first()).toBeVisible();
  await expect(tech.getByText("IT change form - signed.pdf", { exact: true })).toBeVisible();
  const t = await (await (await apiAs(TECH)).get(`/api/tickets/${number}`)).json();
  expect(t.location).toBe("Columbus"); // the person who sent it is based in Columbus; the form says Norcross
  expect(t.description).toContain("Division / location: Norcross");
  expect(pageErrors(emp)).toEqual([]);
  expect(pageErrors(tech)).toEqual([]);
});

test("an administrator can change the form's software choices", async ({ browser }) => {
  const api = await apiAs(`alex.morgan@birchwood-demo.test`);
  const types = await (await api.get("/api/admin/request-types")).json();
  const form = types.find((t: { item: { key: string } }) => t.item.key === "it-change-form");
  expect(form).toBeTruthy();
  const admin = await session(browser, "alex.morgan@birchwood-demo.test");
  await admin.goto("/desk/admin/requests");
  await admin.getByRole("row", { name: /IT Personnel Change Form/ }).getByRole("button", { name: /Edit/ }).click();
  const dialog = admin.getByRole("dialog");
  const choices = dialog.getByLabel("Choices for “Software needed”");
  await expect(choices).toHaveValue(/Microsoft Office\nVPN/);
  await choices.fill("Microsoft Office\nVPN\nFictional App");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Request type saved.")).toBeVisible();
  const after = (await (await api.get("/api/catalog")).json()).find((i: { key: string }) => i.key === "it-change-form");
  expect(after.fields.find((f: { key: string }) => f.key === "software").options).toEqual(["Microsoft Office", "VPN", "Fictional App"]);
  // Put the defaults back so other tests see the standard form.
  await admin.getByRole("row", { name: /IT Personnel Change Form/ }).getByRole("button", { name: /Edit/ }).click();
  await admin.getByRole("dialog").getByLabel("Choices for “Software needed”").fill("Microsoft Office\nVPN\nERP\nTimekeeping\nQuality system\nMaintenance system (EAM)\nOther (list below)");
  await admin.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Request type saved.").last()).toBeVisible();
  expect(pageErrors(admin)).toEqual([]);
});
