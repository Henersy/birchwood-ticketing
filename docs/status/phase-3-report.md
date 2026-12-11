---
title: Phase 3 report
date: 2026-12-11
tags: [status, report, phase-3]
---

# Phase 3 report: advanced ticket management and service desk automation

Branch `phase3-ticket-management`, built on `phase2-frontend`. Not merged into `main`. The public demo was rebuilt from this branch and pushed to a separate `gh-pages` branch that holds only the static demo files (no backend code, no configuration). Everything was run on a development machine with fictional people and tickets. No company systems, Microsoft 365 tenant, email, Teams or paid service was used, and every external integration stays off.

## Implemented

**Fixes to Phase 2 known issues**
- Employees now see a separate "last updated" time (`PublicUpdatedAt`) that only public events move, so an internal note leaves no trace.
- `HEAD /` (and other pages) returns 200 for uptime monitors; `/health` still works.
- Entra role precedence: a new per-user `MaxLocalRole` ceiling. In `Combined` mode an in-app role can never go above what the directory allows; in `Directory` mode in-app roles are ignored.
- Real-time updates with ASP.NET Core SignalR (`/hubs/helpdesk`). People join only the groups they're allowed (their own tickets, or the IT group); events carry ticket numbers only and each page reloads through the normal, permission-checked API. Polling stays as the fallback and the header shows "live" or "polling".
- Cross-browser testing in Firefox, WebKit (Safari's engine) and Microsoft Edge as well as Chromium.

**Advanced ticket management**: related tickets, parent and child tickets (cycles refused), duplicate suggestions while typing (employees only ever see their own tickets), merge with confirmation (history kept, merged ticket points to the kept one, confirmation needed across requesters and the other employee is never named), watchers, tags, ticket templates, bulk status, priority, category and assignment (all-or-nothing), escalation, reassignment history, CSV export, advanced search and filters.

**Incident management**: major-incident flag, affected sites and production lines, owner, business impact, start time, estimated restoration, timeline, linked employee tickets, root cause, resolution summary and post-incident review (required before closing). Employees on a linked ticket see only the incident's public summary and status, never the other tickets or people.

**Technician productivity**: personal and shared views, reply templates (personal, shared by admins), keyboard shortcuts (`?` lists them), logging a ticket on behalf of an employee, availability status, workload, assignment suggestions (workload, availability, site, category skills; never assigns by itself unless an administrator turns on auto-assign, which is off), recently viewed, favourites, and a notification centre.

**SLA**: business-hours calendars with holidays and per-site schedules, first-response and resolution targets, configurable pause conditions (for example waiting on the requester), escalation rules with thresholds, SLA breach history, countdowns in the queue and workspace. P1 is continuous (24/7) by default. Every policy is labelled "Demonstration defaults" in the app and in these docs; none is a confirmed Birchwood Foods policy.

**Service catalog**: the 12 request types (password reset assistance, new employee setup, offboarding, computer replacement, software installation, hardware request, printer setup, shared folder access, Microsoft 365 access, distribution group, network access, mobile device setup), each with its own form fields. Nothing is ever done to company systems; a request only creates a ticket for IT to act on by hand.

**Approvals**: configurable stages per request type (the requester's manager, a named person, or any administrator), pending, approved and rejected states, comments (required to reject), and full history. Enforced on the server: a pending request can't be worked on, only the right approver can decide, and a decision can't be repeated.

**Database**: one migration, `Phase3TicketManagement`. New tables and columns are listed in [Database schema](../architecture/database-schema.md#added-in-phase-3); new endpoints in [API overview](../architecture/api-overview.md#added-in-phase-3); decisions #28–#39 in [Architecture decisions](../architecture/decisions.md).

## Public demo

- Link: https://henersy.github.io/birchwood-ticketing/ (same address as before).
- **One setting is needed from you:** in GitHub, open the repository's **Settings → Pages**, set **Branch** to `gh-pages` and folder `/ (root)`, and save. This session can't change Pages settings (the API is blocked here), so until then the site still shows version 2 from `main`.
- The demo runs entirely in the browser with fictional data and is labelled "Demo". Its build has no API address and the tests confirm it makes no API or real-time calls.
- Verified locally only: deep links, page refresh on any page and navigation passed against a static server that behaves like GitHub Pages (including its `404.html` fallback). This session can't open `github.io`, so **the live site itself has not been checked**. After switching the setting you can test it with `DEMO_BASE_URL=https://henersy.github.io/birchwood-ticketing/ npx playwright test -c playwright.demo.config.ts` from `web/`.

## Screenshots

All in [screenshots/phase3](../screenshots/phase3/), taken against the development API with fictional people (no page errors while capturing):

| Area | Files |
|---|---|
| IT overview, queue, bulk actions | `01-overview-incidents-recent`, `02-queue-tags-badges-filters`, `03-queue-bulk-actions` |
| Ticket workspace, suggestions, merge | `04-ticket-workspace`, `05-assignment-suggestions`, `06-merge-dialog` |
| Incidents | `07-incident-list`, `08-major-incident`, `09-resolved-incident-review`, `13-employee-incident-strip`, `31-dark-mode-incident` |
| Productivity | `10-log-ticket-for-employee`, `11-notification-centre`, `12-keyboard-shortcuts` |
| Employee portal | `14-duplicate-suggestion`, `15-service-catalog`, `16-request-form-new-employee`, `17-employee-request-awaiting-approval` |
| Approvals | `18-manager-approvals`, `19-it-approval-stage-2` |
| Administration | `20-admin-business-hours` to `27-admin-user-manager-skills` |
| Phone size | `28-mobile-service-catalog`, `29-mobile-approvals`, `30-mobile-incident-strip` |

## Tests

| Suite | Result |
|---|---|
| Backend (109 earlier + 66 new) | 175 passed, 0 failed |
| Browser, Chromium (44 earlier + 13 new) | 57 passed, 0 failed, no retries |
| Browser, Firefox + WebKit + Edge | 132 passed, 3 flaky (passed on retry), 0 failed |
| Persistence after API restart | 1 passed |
| Public demo (2 earlier + 2 new) | 4 passed locally; 4 passed on the Pages-like server; live github.io not tested |
| Type check, `npm audit` | Pass, 0 vulnerabilities |

Details, the list of new tests and the bugs they found are in [Test results](test-results.md#phase-3-11-dec-2026).

## Security review

Each new endpoint was checked for server-side authorization by a backend test (employees get 403 on every IT endpoint; technicians get 403 on every admin endpoint; anonymous gets 401).

| Area | Finding |
|---|---|
| Ticket ownership | Unchanged; new endpoints use the same ticket-access check. Employees get 404 for other people's tickets. |
| Internal notes | Not in any employee response, notification, export, incident view or real-time event. Notes no longer move the employee's "last updated" time. |
| Export | IT only; never includes internal notes or attachments; every cell quoted, and cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed to stop spreadsheet formulas. Exports are audited. |
| Related tickets, duplicates, merge, incidents | Employees see only their own tickets in suggestions; links and incidents are IT-only; merging never shows one employee another's name or ticket. |
| Approvals | Only the assigned approver for the current stage can decide; requester and technicians can't; repeat decisions refused; pending requests can't be worked. |
| Real-time hub | Requires sign-in; deactivated users refused; groups limited to what the person can see; events carry IDs only. The development sign-in accepts the browser's token on the hub path only, and only in development mode. |
| Audit, concurrency, validation, rate limits, attachments | Existing protections apply to all new endpoints (row versions give 409 on clashing edits, including incidents; input length and enum checks; rate limits; attachment checks unchanged). |

One security-relevant bug was found and fixed: real-time updates never connected in browsers (so pages silently polled), because the development sign-in ignored the header SignalR sends. No disclosure resulted. Details in [Security model](../architecture/security-model.md).

## Known issues

16 items, listed in [Known issues](known-issues-and-remaining-work.md). The main ones:
- Pages must be switched to `gh-pages` by you (above).
- 3 cross-browser test steps needed one retry; no app error was seen.
- Real Entra sign-in and IIS hosting still untested; Entra group limits on local roles are tested in the backend only.
- A deactivated user's open real-time connection isn't closed immediately (it only receives ticket numbers; every API call is refused).
- Duplicate detection uses word overlap, not full-text search.
- Time zone, business hours and holidays are placeholders.

## Still needed for production (needs your approval)

- Merging the development branches into `main`.
- Entra ID app registrations and admin consent, tested first with a test tenant.
- A Windows Server with IIS (with the WebSocket Protocol feature), SQL Server, a service account, certificate and internal DNS name.
- The company's antivirus for upload scanning, and SQL Server Audit or ledger tables.
- Real business hours, holidays, SLA targets, escalation rules, approvers and request types, confirmed by Birchwood Foods.
- Moving production work to a private repository.

## Recommendations for Phase 4

1. Email and Teams notifications through Microsoft Graph (new tickets, assignment, replies, status, resolution, P1 incidents, SLA warnings), sent from the same events that drive the notification centre, so internal notes stay excluded. Needs Graph permissions and approval.
2. Shared IT mailbox to tickets, with replies matched to existing tickets.
3. Close real-time connections when a user is deactivated.
4. Before the pilot, test with a test Entra tenant and on real plant devices (floor PCs, tablets, handheld scanners).

Related: [Phase 2 report](phase-2-report.md), [Test results](test-results.md), [Known issues and remaining work](known-issues-and-remaining-work.md), [Roadmap](../project/roadmap.md), [Security model](../architecture/security-model.md)
