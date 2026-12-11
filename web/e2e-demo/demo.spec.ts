import { expect, test } from "@playwright/test";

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

  const offsite = requests.filter((u) => !u.startsWith("http://localhost:4173/"));
  expect(offsite, "requests leaving the demo").toEqual([]);
  expect(requests.filter((u) => u.includes("/api/")), "API calls").toEqual([]);
  expect(errors).toEqual([]);
  // Only fictional addresses appear.
  const emails = (await page.content()).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
  expect(emails.every((e) => e.endsWith("@birchwood-demo.test"))).toBe(true);
});
