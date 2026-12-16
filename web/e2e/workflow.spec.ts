import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { apiAs, EMPLOYEE, pageErrors, saveState, session, TECH, unique } from "./helpers";

/**
 * The main help desk flow across separate browser sessions (an employee and a technician),
 * against the real API and SQL Server. Steps run in order and share one ticket.
 */
test.describe.configure({ mode: "serial" });

let employee: Page;
let tech: Page;
let ticketNumber = 0;
const tag = unique();
const subject = `Zebra label printer on Line 3 printing faded labels ${tag}`;
const publicReply = `Heading to Line 3 now, please keep the printer on (${tag}).`;
const internalNote = `INTERNAL ${tag}: print head worn, replacement part BW-SP-0441 in IT stores.`;
const fixture = path.join(import.meta.dirname, "fixtures");

test.beforeAll(async ({ browser }) => {
  fs.mkdirSync(fixture, { recursive: true });
  // A tiny valid PNG (1x1) as the "screenshot".
  fs.writeFileSync(path.join(fixture, "label-photo.png"), Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
  fs.writeFileSync(path.join(fixture, "printer-config.txt"), `Fictional printer config ${tag}\n`);
  employee = await session(browser, EMPLOYEE);
  tech = await session(browser, TECH);
});

test.afterAll(async () => {
  expect(pageErrors(employee), "employee page errors").toEqual([]);
  expect(pageErrors(tech), "technician page errors").toEqual([]);
});

test("employee submits a ticket with a screenshot (profile details filled in automatically)", async () => {
  await employee.getByRole("link", { name: "Submit a ticket" }).first().click();
  await expect(employee.getByRole("heading", { name: "Submit a ticket" })).toBeVisible();
  // Location and department come from the signed-in account.
  await expect(employee.getByLabel("Location")).toHaveValue(/\d+/);
  await expect(employee.getByLabel("Location").locator("option:checked")).toHaveText("Columbus");
  await employee.getByLabel("Subject").fill(subject);
  await employee.getByLabel("Description").fill("Labels on the case packer at Line 3 are too faint for the scanners to read. Started after lunch.");
  await employee.getByLabel("Category").selectOption({ label: "Printer / Label Printer" });
  await employee.getByLabel("Computer name or asset tag").fill("BW-COL-LBL-02");
  await employee.getByText("Several people or a whole area can't work normally").click();
  await employee.getByLabel("Production line").fill("Line 3");
  await employee.getByTestId("file-input").setInputFiles(path.join(fixture, "label-photo.png"));
  await employee.getByRole("button", { name: "Submit ticket" }).click();

  await expect(employee).toHaveURL(/\/tickets\/\d+$/);
  ticketNumber = Number(employee.url().split("/").pop());
  saveState({ ticketNumber, subject, publicReply, internalNote });
  await expect(employee.getByRole("heading", { name: subject })).toBeVisible();
  await expect(employee.getByRole("region", { name: "Attachments" }).getByText("label-photo.png", { exact: true })).toBeVisible();
  await expect(employee.getByText("Waiting for a technician")).toBeVisible();
});

test("technician sees the new ticket in a separate session and assigns it to themselves", async () => {
  await tech.goto("/desk/unassigned");
  const row = tech.getByTestId(`row-${ticketNumber}`);
  await expect(row).toBeVisible();
  await expect(row).toContainText("P2 High");
  await row.getByRole("button", { name: "Assign to me" }).click();
  await expect(tech.getByText(/assigned to you/i).first()).toBeVisible();
  await tech.goto("/desk/mine");
  await expect(tech.getByTestId(`row-${ticketNumber}`)).toBeVisible();
});

test("employee sees the assignment", async () => {
  await employee.reload();
  await expect(employee.getByRole("complementary", { name: "Ticket details" })).toContainText("Jordan Lee");
});

test("technician posts a public reply and an internal note", async () => {
  await tech.goto(`/desk/tickets/${ticketNumber}`);
  await expect(tech.getByRole("heading", { name: subject })).toBeVisible();
  const composer = tech.getByTestId("composer");
  await composer.getByRole("textbox").fill(publicReply);
  await composer.getByRole("button", { name: "Send public reply" }).click();
  await expect(tech.getByTestId("public-reply").filter({ hasText: publicReply })).toBeVisible();

  await composer.getByRole("tab", { name: "Internal note" }).click();
  await expect(composer).toContainText("Only IT staff can see internal notes");
  await composer.getByRole("textbox").fill(internalNote);
  await composer.getByRole("button", { name: "Add internal note" }).click();
  const note = tech.getByTestId("internal-note").filter({ hasText: internalNote });
  await expect(note).toBeVisible();
  await expect(note).toContainText("Internal note · IT only");
});

test("technician uploads an IT-only attachment", async () => {
  const files = tech.getByRole("region", { name: "Attachments" });
  await files.getByTestId("file-input").setInputFiles(path.join(fixture, "printer-config.txt"));
  await files.getByLabel("IT only (internal)").check();
  await files.getByRole("button", { name: /Upload 1/ }).click();
  await expect(files.getByText("printer-config.txt", { exact: true })).toBeVisible();
});

test("employee sees the public reply but not the internal note or IT-only file", async () => {
  await employee.reload();
  await expect(employee.getByText(publicReply)).toBeVisible();
  await expect(employee.getByText(internalNote)).toHaveCount(0);
  await expect(employee.getByTestId("internal-note")).toHaveCount(0);
  await expect(employee.getByText("printer-config.txt")).toHaveCount(0);
  expect(await employee.content()).not.toContain(tag + ": print head");

  // And the API itself never sends it to the employee.
  const api = await apiAs(EMPLOYEE);
  const body = await (await api.get(`/api/tickets/${ticketNumber}`)).text();
  expect(body).toContain(publicReply);
  expect(body).not.toContain("INTERNAL " + tag);
  expect(body).not.toContain("printer-config.txt");
  expect(body).not.toMatch(/"isInternal":\s*true/);

  // Not even by guessing the IT-only file's id.
  const staffView = await (await (await apiAs(TECH)).get(`/api/tickets/${ticketNumber}`)).json();
  const internalFile = staffView.attachments.find((a: { fileName: string }) => a.fileName === "printer-config.txt");
  expect(internalFile.isInternal).toBe(true);
  expect((await api.get(`/api/attachments/${internalFile.id}`)).status()).toBe(404);
  expect((await (await apiAs(TECH)).get(`/api/attachments/${internalFile.id}`)).status()).toBe(200);
});

test("employee downloads their screenshot; the file matches what was uploaded", async () => {
  const [download] = await Promise.all([employee.waitForEvent("download"), employee.getByRole("region", { name: "Attachments" }).getByRole("button", { name: /label-photo\.png/ }).first().click()]);
  const saved = await download.path();
  expect(fs.readFileSync(saved!).equals(fs.readFileSync(path.join(fixture, "label-photo.png")))).toBe(true);
});

test("technician sets Waiting on Requester; employee's reply moves it back to Open", async () => {
  await tech.reload();
  await tech.getByLabel("Status").selectOption("WaitingOnRequester");
  await tech.getByRole("button", { name: "Save changes" }).click();
  await expect(tech.locator(".ticket-title-row")).toContainText("Waiting on Requester");

  await employee.reload();
  await expect(employee.locator(".ticket-title-row, h1").first()).toBeVisible();
  await expect(employee.getByText("Waiting on Requester").first()).toBeVisible();
  const composer = employee.getByTestId("composer");
  await composer.getByRole("textbox").fill("Printer is still on. The labels are readable if you hold them close.");
  await composer.getByRole("button", { name: "Send reply" }).click();
  await expect(employee.getByText("Printer is still on.")).toBeVisible();
  await expect(employee.getByText("Open", { exact: true }).first()).toBeVisible();
});

test("technician resolves with resolution notes", async () => {
  await tech.reload();
  await tech.getByRole("button", { name: "Resolve", exact: true }).click();
  const dialog = tech.getByRole("dialog");
  await dialog.getByRole("button", { name: "Resolve ticket" }).click();
  await expect(dialog.getByText("Describe what fixed the problem.")).toBeVisible();
  await dialog.getByLabel("Resolution notes").fill("Replaced the worn print head and recalibrated media sensors. Test labels scan correctly.");
  await dialog.getByRole("button", { name: "Resolve ticket" }).click();
  await expect(tech.locator(".ticket-title-row")).toContainText("Resolved");
  await expect(tech.getByText("Replaced the worn print head")).toBeVisible();
});

test("employee sees the resolution and reopens the ticket", async () => {
  await employee.reload();
  await expect(employee.getByText("Replaced the worn print head")).toBeVisible();
  await employee.getByRole("button", { name: "Reopen ticket" }).click();
  const dialog = employee.getByRole("dialog");
  await dialog.getByLabel("What's still not working?").fill("Labels are faint again on the second shift.");
  await dialog.getByRole("button", { name: "Reopen ticket" }).click();
  await expect(employee.getByText("Open", { exact: true }).first()).toBeVisible();

  await tech.reload();
  await expect(tech.locator(".ticket-title-row")).toContainText("Open");
  await expect(tech.getByRole("tab", { name: /History/ })).toBeVisible();
  await tech.getByRole("tab", { name: /History/ }).click();
  await expect(tech.getByText(/Reopened by Dana Whitfield/)).toBeVisible();
});

test("employee's ticket list shows the ticket under Open; search finds it", async () => {
  await employee.goto("/tickets");
  await employee.getByLabel("Search my tickets").fill(tag);
  await expect(employee.getByText(subject).first()).toBeVisible();
});
