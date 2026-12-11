import { expect, test } from "@playwright/test";
import { EMPLOYEE, readState, session, TECH } from "./helpers";

/**
 * Run only after the API has been stopped and started again (see docs/testing/e2e.md):
 * the ticket from workflow.spec.ts, its replies, notes and files are still there.
 */
test("data survives an API restart", async ({ browser }) => {
  const s = readState() as { ticketNumber: number; subject: string; publicReply: string; internalNote: string };
  const tech = await session(browser, TECH);
  await tech.goto(`/desk/tickets/${s.ticketNumber}`);
  await expect(tech.getByRole("heading", { name: s.subject })).toBeVisible();
  await expect(tech.getByText(s.publicReply)).toBeVisible();
  await expect(tech.getByText(s.internalNote)).toBeVisible();
  await expect(tech.getByRole("region", { name: "Attachments" }).getByText("label-photo.png", { exact: true })).toBeVisible();

  const emp = await session(browser, EMPLOYEE);
  await emp.goto(`/tickets/${s.ticketNumber}`);
  await expect(emp.getByText(s.publicReply)).toBeVisible();
  await expect(emp.getByText(s.internalNote)).toHaveCount(0);
});
