import { expect, test, type Page } from "@playwright/test";

// The public GitHub Pages preview: starts empty, has no made-up people or tickets, and never calls a server.
// Works against vite preview (default) or any static host serving the build (DEMO_BASE_URL).
const ORIGIN = new URL(process.env.DEMO_BASE_URL ?? "http://localhost:4173/birchwood-ticketing/").origin + "/";

function watch(page: Page) {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(e.message));
  return { requests, errors };
}

async function viewAs(page: Page, name: string, switching = false) {
  await page.goto("./");
  if (switching) {
    await page.locator(".user-menu-btn").click();
    await page.getByRole("menuitem", { name: "Switch account" }).click();
  }
  await page.getByRole("listitem").filter({ hasText: name }).click();
  await expect(page.locator(".user-menu-btn")).toContainText(name);
}

test("the preview is labelled, starts empty and offers only the three placeholder views", async ({ page }) => {
  const { requests, errors } = watch(page);
  await page.goto("./");
  await expect(page.getByText("Preview.", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(3);
  for (const n of ["Preview Administrator", "Preview Technician", "Preview Employee"]) await expect(page.getByRole("listitem").filter({ hasText: n })).toBeVisible();

  await viewAs(page, "Preview Technician");
  await expect(page.locator(".env-badge.demo")).toHaveText("Preview");
  await page.goto("./desk/tickets");                                    // deep link (404.html fallback on Pages)
  await page.reload();
  await expect(page.getByText("No tickets here")).toBeVisible();
  await page.goto("./desk/incidents");
  await expect(page.getByText("No active incidents")).toBeVisible();
  await expect(page.getByTestId("live-status")).toHaveCount(0);

  await viewAs(page, "Preview Employee", true);
  await page.goto("./tickets");
  await expect(page.getByText("No open tickets")).toBeVisible();

  expect(requests.filter((u) => !u.startsWith(ORIGIN)), "requests leaving the preview").toEqual([]);
  expect(requests.filter((u) => u.includes("/api/")), "API calls").toEqual([]);
  expect(errors).toEqual([]);
  const emails = (await page.content()).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
  expect(emails.every((e) => e.endsWith("@preview.invalid"))).toBe(true);
});

test("a visitor can try it: submit a ticket, IT sees it, and a new tab starts empty again", async ({ page, context }) => {
  const { requests, errors } = watch(page);
  await viewAs(page, "Preview Employee");
  await page.goto("./submit");
  await page.getByLabel("Subject").fill("Scanner beeps but doesn't scan");
  await page.getByLabel("Description").fill("Trying out the preview.");
  await page.getByLabel("Category").selectOption({ label: "Barcode Scanner" });
  await page.getByText("Only me (or one person) is affected").click();
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "Scanner beeps but doesn't scan" })).toBeVisible();
  const number = page.url().match(/tickets\/(\d+)/)![1];

  await viewAs(page, "Preview Technician", true);
  await page.goto(`./desk/tickets/${number}`);
  await expect(page.getByRole("heading", { name: "Scanner beeps but doesn't scan" })).toBeVisible();

  await viewAs(page, "Preview Employee", true);
  await page.goto("./request/it-change-form");
  await expect(page.getByRole("heading", { name: /IT Personnel Change Form/ })).toBeVisible();

  const other = await context.newPage();               // sessionStorage is per tab: nothing carries over
  await other.goto("./");
  await other.getByRole("listitem").filter({ hasText: "Preview Technician" }).click();
  await other.goto("./desk/tickets");
  await expect(other.getByText("No tickets here")).toBeVisible();

  expect(requests.filter((u) => !u.startsWith(ORIGIN))).toEqual([]);
  expect(errors).toEqual([]);
});
