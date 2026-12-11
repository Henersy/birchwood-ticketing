import { expect, test } from "@playwright/test";

// Works against vite preview (default) or any static host serving the demo, e.g. a GitHub-Pages-like server (DEMO_BASE_URL).
const ORIGIN = new URL(process.env.DEMO_BASE_URL ?? "http://localhost:4173/birchwood-ticketing/").origin + "/";

test("the public demo is labelled, uses only fictional data and never calls an API", async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("./");
  await expect(page.getByText("Demonstration.")).toBeVisible();
  await expect(page.getByText(/Everyone and every ticket here is fictional/)).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: "Jordan Lee" }).click();
  await expect(page.locator(".env-badge.demo")).toBeVisible();

  await page.goto("./desk");
  await expect(page.getByRole("heading", { name: /Overview/ })).toBeVisible();
  await page.goto("./desk/tickets/1048");                               // deep link works (404.html fallback on Pages)
  await expect(page.getByRole("heading", { name: /Zebra label printer/ })).toBeVisible();
  await expect(page.getByTestId("internal-note").first()).toBeVisible();

  // An employee in the demo doesn't see internal notes either.
  await page.getByRole("button", { name: /Jordan Lee/ }).click();
  await page.getByRole("menuitem", { name: "Switch account" }).click();
  await page.getByRole("listitem").filter({ hasText: "Dana Whitfield" }).click();
  await page.goto("./tickets/1048");
  await expect(page.getByRole("heading", { name: /Zebra label printer/ })).toBeVisible();
  await expect(page.getByTestId("internal-note")).toHaveCount(0);
  await expect(page.getByText(/print head calibration/i)).toHaveCount(0);

  // Submitting works entirely in the browser.
  await page.goto("./submit");
  await page.getByLabel("Subject").fill("Demo: scanner beeps but doesn't scan");
  await page.getByLabel("Description").fill("Fictional demo ticket.");
  await page.getByLabel("Category").selectOption({ label: "Barcode Scanner" });
  await page.getByText("Only me (or one person) is affected").click();
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "Demo: scanner beeps but doesn't scan" })).toBeVisible();

  const offsite = requests.filter((u) => !u.startsWith(ORIGIN));
  expect(offsite, "requests leaving the demo").toEqual([]);
  expect(requests.filter((u) => u.includes("/api/")), "API calls").toEqual([]);
  expect(errors).toEqual([]);
  // Only fictional addresses appear.
  const emails = (await page.content()).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
  expect(emails.every((e) => e.endsWith("@birchwood-demo.test"))).toBe(true);
});

test("Phase 3 in the demo: incidents, service catalog and two-stage approvals all run in the browser, never on a server", async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(e.message));
  let current: string | null = null;
  const as = async (name: string) => {
    await page.goto("./");
    if (current) {
      await page.locator(".user-menu-btn").click();
      await page.getByRole("menuitem", { name: "Switch account" }).click();
    }
    await page.getByRole("listitem").filter({ hasText: name }).click();
    current = name;
    await expect(page.locator(".user-menu-btn")).toContainText(name);
  };

  await as("Jordan Lee");
  await page.goto("./desk/incidents");                                   // deep link
  await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
  await page.reload();                                                    // refresh on a deep link (404.html fallback on Pages)
  await expect(page.getByRole("heading", { name: "Incidents" })).toBeVisible();
  // Seeded fictional DC Wi-Fi incident: a table row on desktop, a card on phones.
  await expect(page.locator(`[data-testid="inc-1002"], [data-testid="inc-card-1002"]`).locator("visible=true")).toHaveCount(1);
  await expect(page.getByTestId("live-status")).toHaveCount(0);           // no real-time connection in the demo

  // Dana requests shared-folder access; Morgan (her fictional manager) approves; Alex (admin) approves stage 2.
  await as("Dana Whitfield");
  await page.goto("./request");
  await page.getByTestId("catalog-shared-folder").click();
  await page.getByLabel("Folder path or name").fill("\\\\bw-fs01\\Production\\Demo");
  await page.getByLabel("Access needed").selectOption("Read only");
  await page.getByLabel("Why do you need it?").fill("Demo request.");
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByText("Waiting for approval.").first()).toBeVisible();
  const n = Number(page.url().split("/").pop());

  await as("Morgan Blake");
  await page.goto("./approvals");
  await page.getByTestId(`approval-${n}`).getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId(`approval-${n}`)).toHaveCount(0);
  await as("Alex Morgan");
  await page.goto("./desk/approvals");
  await page.getByTestId(`approval-${n}`).getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId(`approval-${n}`)).toHaveCount(0);
  await as("Dana Whitfield");
  await page.goto(`./tickets/${n}`);
  await expect(page.getByText("Waiting for approval.")).toHaveCount(0);

  expect(requests.filter((u) => !u.startsWith(ORIGIN)), "requests leaving the demo").toEqual([]);
  expect(requests.filter((u) => u.includes("/api/") || u.includes("/hubs/")), "API or hub calls").toEqual([]);
  expect(errors).toEqual([]);
});
