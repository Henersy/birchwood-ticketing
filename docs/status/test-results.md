---
title: Test results
date: 2026-12-11
tags: [status, testing]
---

# Test results

## Empty public preview (16 Dec 2026)

The GitHub Pages site is back as an empty preview: no made-up people or tickets, three placeholder views. Local only; github.io can't be reached from the build environment.

| Check | Result |
|---|---|
| Preview tests (desktop and phone): labelled, starts empty, only placeholder emails, no API or outside requests, deep links and refresh, submit a ticket, IT sees it, new tab starts empty | 4 passed (vite preview and a GitHub-Pages-like static server) |
| Every screen opened as Administrator and Employee (32 pages) | No errors |
| Bug found and fixed: first ticket in an empty preview got an invalid number | Fixed |
| Production build contains no preview code | Checked |

## Demo removed, ready for a company database (16 Dec 2026)

Public demo and `DemoApi` removed; the three sites are now seeded by migration `SeedSites` (only into an empty table); new SQL scripts `create-database.sql` and `schema.sql`. Local only.

| Check | Result |
|---|---|
| Fresh database from the scripts with `sqlcmd` (schema run twice) | Passed: 3 sites, 13 request types, 0 people, 0 tickets, audit trigger present |
| Script bugs found by that run, all fixed | `CREATE INDEX` failing under `sqlcmd` (added the `SET` header); `CREATE TRIGGER` inside `IF` (wrapped in `EXEC`); `PublicUpdatedAt` update compiled before the column existed (wrapped in `EXEC`) |
| Production mode, least-privilege login, placeholder Entra settings | `/health` 200; `/api/me` and `/api/tickets` 401; `/api/dev/accounts` 404; `X-Dev-User` header ignored (401) |
| Backend tests (adds `DeploymentScriptTests`: builds a database from the scripts; every migration is in `schema.sql`) | 179 passed |
| Browser tests, Chromium, fresh database | 64 passed |
| Persistence after API restart | 1 passed |
| Firefox, WebKit, Edge | Not rerun |

## Locations and IT Personnel Change Form (16 Dec 2026)

Sites renamed to Columbus, Norcross and Kenosha (development and demo data; real sites are set in Administration). New catalog request "IT Personnel Change Form", shown first, with the sections of the paper form, a "Software needed" checklist (new `multi` field type) and file attachments on every request form for the signed form. Migration `ItPersonnelChangeForm`. Local only.

| Suite | Result |
|---|---|
| Backend, including the new `IT_change_form_checks_its_answers_and_takes_the_signed_form_as_an_attachment` | **177 passed**, 0 failed |
| Browser, Chromium, including 3 new tests in `e2e/change-form.spec.ts` and the form in the tablet and phone layout checks | **64 passed**, 0 failed |
| Public demo | **4 passed** |
| Type check (`tsc -b`) | Pass |

The software choices are placeholders on purpose: the real list is company information and the repository is public. An administrator enters it in Administration > Request types > IT Personnel Change Form > Edit ("Choices for Software needed"), which stores it in the database only. Firefox, WebKit and Edge were not rerun. Screenshots: `screenshots/phase3/35-catalog-with-change-form.png`, `36-it-change-form.png`, `37-mobile-change-form-software.png`.

## Open and close buttons (16 Dec 2026)

Close and Reopen buttons on the IT ticket page (with confirmation) and Close ticket / Reopen ticket buttons on the employee's ticket page. Local only.

| Suite | Result |
|---|---|
| Backend (`dotnet test server`), including the new `Requesters_can_close_their_own_ticket_and_only_their_own` | **176 passed**, 0 failed |
| Browser, Chromium (`npx playwright test`), including 4 new tests in `e2e/open-close.spec.ts` | **61 passed**, 0 failed |
| Public demo (`playwright.demo.config.ts`) | **4 passed** |
| Type check (`tsc -b`) | Pass |

The new browser tests check: IT close with a confirmation (cancel changes nothing); a technician can't reopen a closed ticket but an administrator can; IT reopens a resolved ticket and it is saved straight away; an employee closes their own ticket with a reason that IT then sees; another employee gets 404; an employee reopens a resolved ticket. Firefox, WebKit and Edge were not rerun for this change. Screenshots: `screenshots/phase3/32-it-close-button.png`, `33-it-close-confirm.png`, `34-employee-close-ticket.png`.

## Phase 3 (11 Dec 2026)

Final runs, on the code committed with this report. Local only: this session can't open `github.io`, so the live Pages site was checked with a static server that behaves like GitHub Pages, not on github.io itself.

| Suite | Result |
|---|---|
| Backend integration tests (`dotnet test server`): the 109 Phase 1–2 tests plus 66 new | **175 passed**, 0 failed |
| Browser tests, Chromium (`npx playwright test`): the 44 Phase 2 tests (layout tests now also cover the new pages) plus 13 new Phase 3 tests | **57 passed**, 0 failed, no retries |
| Browser tests, Firefox, WebKit (Safari engine) and Microsoft Edge (`E2E_BROWSERS=1`, desktop suite in each, one retry allowed) | **132 passed**, **3 flaky** (passed on retry), 0 failed |
| Persistence: API stopped and restarted, then `after-restart` project | **1 passed** |
| Public demo (`playwright.demo.config.ts`), desktop and phone: the original test plus a new Phase 3 one (incidents, catalog, two-stage approval, no API or hub calls) | **4 passed** with `vite preview`; **4 passed** against a GitHub-Pages-like static server (deep links and refresh through `404.html`) |
| Type check (`tsc -b`), `npm audit` (production and all) | Pass, 0 vulnerabilities |

The 3 flaky cross-browser results, first attempt: WebKit "internal error" while navigating to `/submit` (duplicate-detection test); Firefox test timeout in the attachment test's sign-in; Edge queue search showing 1 of 3 rows before the search had settled. None reproduced on retry or in Chromium. Listed in [known issues](known-issues-and-remaining-work.md).

### Phase 3 browser tests (`web/e2e/phase3.spec.ts`), several fictional people in separate sessions

| Test | What it proves |
|---|---|
| Real-time reply | An employee's reply appears in the technician's open ticket within 8 s (polling is 2 min while live), and an assignment appears on the employee's page |
| Polling fallback | With the hub blocked, the desk shows "polling" and keeps working |
| Duplicate detection | Dana sees her own similar ticket; Chris, typing the same words, never sees it (screen and API) |
| Incident | Technician declares a major incident from a ticket and links a second employee's ticket; that employee sees only the public summary, no link, not the other ticket; incident API is 403 for employees |
| Merge | UI merge closes the duplicate and points it to the kept ticket; history kept; different requesters without confirmation get 409 |
| Two-stage approval | Pending request can't be worked on (400); a technician or the requester can't decide (404); manager approves in their session; repeat decision 409; admin approves stage 2; IT can then start |
| Rejection | Reject needs a comment; employee sees the rejection; ticket closes |
| CSV export | Downloaded CSV has the ticket, not the internal note; `=HYPERLINK(…)` becomes `'=HYPERLINK(…)`; employee 403, anonymous 401 |
| Notification centre | Assignment raises the unread count; clicking opens the ticket |
| Keyboard shortcuts | `g u`, `g i`, `?` work; typing in a field doesn't trigger them |
| Workspace | Tags, watch, favourite, suggestions (which never assign); employee API response has no tags or watchers |
| Administration | SLA, business hours, escalation and request types show "Demonstration defaults"; technicians get 403 on those APIs; auto-assign off |
| Public timestamp | An internal note doesn't change the employee's `updatedAt`; IT's does change |

### Phase 3 backend tests (new classes or additions)

`Phase3TicketTests` (46: links, parent/child, merge rules and disclosure, watchers, tags, favourites, templates, bulk changes, escalation, export and formula escaping, advanced filters, on-behalf creation, people search, requester-only filter refusal), `IncidentAndApprovalTests` (7), `SlaCalendarTests` (5: business hours, holidays, continuous P1, pauses), `SlaMonitorTests` (2), `RealtimeTests` (4: only allowed people get events, anonymous and deactivated users refused, browser-style token on the hub accepted but not on the API), `RolePrecedenceTests` (3: `MaxLocalRole`), `ConfigurablePolicyTests` (1), `AttachmentScanTests` (3), `DatabasePermissionTests` (14 cases: the app's SQL role can't change history or schema).

### Bugs found by Phase 3 testing, all fixed

| Bug | Fix |
|---|---|
| Real-time never connected in the browser: SignalR sends the credential as `Authorization: Bearer` on its first request, which development sign-in ignored, so every page silently polled | Development sign-in accepts it on the hub path only; new backend test proves the hub accepts it and the API doesn't |
| If the SignalR script failed to load (page navigating away, offline) the error was unhandled | Caught; the page falls back to polling |
| Duplicate suggestions labelled the employee's own ticket "IT is already working on this", and the IT merge shortcut never showed (kind `ticket` vs `Ticket`) | Client types match the server |

## Phase 2 (11 Dec 2026)

Final run, all on the same code that is committed:

| Suite | Result |
|---|---|
| Backend integration tests (`dotnet test server`): the 66 Phase 1 tests unchanged, plus 43 new | **109 passed**, 0 failed |
| Browser tests (`npx playwright test`): 32 desktop tests plus 4 layout tests at desktop, tablet and phone size | **44 passed**, 0 failed |
| Persistence: API process stopped (health check confirmed down), restarted, then `after-restart` project | **1 passed** |
| Public demo build (`playwright.demo.config.ts`), desktop and phone | **2 passed** |
| Type check (`tsc -b`), `npm audit` (production and all) | Pass, 0 vulnerabilities |

The browser tests use real Chromium sessions against the development API and SQL Server 2022. Each person (administrator, two technicians, two employees, plus new accounts made during the test) has their own browser context, so this is the same as separate computers sharing one server.

### Security review of Phase 1 (new backend tests)

| Check | Verified by | Result |
|---|---|---|
| Entra groups and in-app roles can't combine into unintended admin rights; `Directory` mode ignores in-app roles | `SecurityReviewTests` role-source tests | Pass |
| Bootstrap admin applies only the first time an account is linked, so removing a person's admin role sticks | `SecurityReviewTests` | Pass |
| Tokens from another tenant, guest accounts and email conflicts refused | `SecurityReviewTests` | Pass |
| Production refuses to start with missing or multi-tenant Entra settings, or a required scanner that isn't configured | `AuthModeGuardTests`, `SecurityReviewTests` | Pass |
| Revoking access: deactivation and demotion take effect on the next request | `SecurityReviewTests`, `admin.spec` | Pass |
| Internal notes and IT-only files absent from every requester response and requester notification | `SecurityReviewTests`, `workflow.spec` | Pass |
| Upload scanner: clean accepted, infected and scanner errors refused (fail closed) | `SecurityReviewTests` with a test scanner | Pass |
| App database login can't change or delete audit entries or the schema (11 tampering statements fail, normal work succeeds) | `DatabasePermissionTests` | Pass |
| SLA targets and impact-to-priority rules are data, editable by admins | `SecurityReviewTests`, `admin.spec` | Pass |

### Browser tests mapped to the Phase 2 checklist

| Requirement | Test | Result |
|---|---|---|
| Employee submits; profile filled in; screenshot attached | `workflow.spec` 1 | Pass |
| Technician sees it in a separate session and assigns it | `workflow.spec` 2 | Pass |
| Employee sees the assignment | `workflow.spec` 3 | Pass |
| Public reply and internal note; IT-only file | `workflow.spec` 4–5 | Pass |
| Employee can't see the note or the IT-only file (page and API, 404 on the file) | `workflow.spec` 6 | Pass |
| Attachment download matches the upload byte for byte | `workflow.spec` 7 | Pass |
| Status changes; employee reply moves Waiting back to Open | `workflow.spec` 8 | Pass |
| Resolve with notes; employee sees resolution and reopens | `workflow.spec` 9–10 | Pass |
| Employee ticket list and search | `workflow.spec` 11 | Pass |
| Administrator adds a user, grants and removes IT Staff, deactivates; last-admin protection; reference data and SLA edits audited | `admin.spec` (5) | Pass |
| Restricted pages and APIs refused; ownership; disguised files rejected; CSP and no-store headers | `security.spec` (8) | Pass |
| Concurrent edits: stale save refused without losing the editor's changes, merge; background-change warning; parallel assignment | `concurrency.spec` (3) | Pass |
| Queue search, filters, sorting, critical marking, bulk assign, saved views, overview counts match the queue, auto-refresh | `queue.spec` (5) | Pass |
| Desktop, tablet and phone layouts: no sideways scrolling, navigation works | `layout.spec` (4 × 3 sizes) | Pass |
| Data after server restart | `restart.spec` | Pass |
| Public demo: labelled, fictional addresses only, no requests leave the page's own server, internal notes hidden from employees | `demo.spec` | Pass |

### Bugs found by Phase 2 testing and fixed

1. Administration tabs linked to wrong addresses (for example `/desk/admin/users/roles`). Fixed, and a test now clicks every tab.
2. Two search boxes had the same accessible name, confusing screen readers. Renamed.
3. The phone account button had no accessible name. Added.
4. Ticket table cut off on 1440 px screens; closed phone menu left a shadow on the screen edge; wrong active tab highlight. Fixed after reviewing screenshots.
5. Contact field was pre-filled with the email instead of the phone number. Fixed.
6. On phones, ticket details appeared above the conversation. The conversation now comes first.
7. The employee's ticket banner ignored the assigned technician. Fixed.

### Not tested in Phase 2

- Sign-in with a real Microsoft Entra tenant (MSAL is built and type-checked, but only development sign-in was run).
- IIS on Windows Server, and the Microsoft Defender scanner command.
- Real devices: only browser emulation of tablet and phone sizes, in Chromium. Safari and Firefox not run.
- Load with 400 users.

## Phase 1

### Environment

- Ubuntu 24.04 cloud container, .NET SDK 10.0.116, SQL Server 2022 (Developer edition, Docker image `mssql/server:2022-latest`).
- **Not** tested on Windows Server or IIS, with a real Entra ID tenant, or in a browser. The new front end doesn't exist yet (Phase 2).

### Automated integration tests: 66 passed, 0 failed (run 3 times, 11 Dec 2026)

`dotnet test server`. Each test group starts the real API in-process against its own new SQL Server database, created with the real migrations, and deletes it afterwards. No test databases were left behind.

| Requirement (section 12) | Verified by | Result |
|---|---|---|
| Cross-device synchronization, database persistence | `PersistenceTests`: two separate app instances on one database; a ticket created on one is seen and assigned on the other, and the change is visible back on the first | Pass |
| Authentication | `AuthorizationTests.Anonymous_requests_are_rejected` (7 endpoints → 401); `AuthModeGuardTests` (4 startup guards) | Pass |
| Authorization / unauthorized API access | `Requesters_cannot_use_IT_or_admin_endpoints` (9 → 403); `IT_staff_cannot_use_admin_endpoints` (4); deactivated user blocked; Entra group/app-role mapping | Pass |
| No first-user admin | `BootstrapAdminTests` (empty database: first person is Requester; configured bootstrap admin works and is audited) | Pass |
| Ticket ownership restrictions | `Requesters_only_see_their_own_tickets_and_probing_is_audited`: list, search, get, reply and reopen on another person's ticket all fail with 404; `AccessDenied` audited | Pass |
| Ticket assignment | Assign, assign to me, reassign, unassign; requester can't be assignee; bulk assign all-or-nothing; demoting a technician unassigns their tickets | Pass |
| Public replies and private notes | Internal notes, internal activity and internal attachments never returned to requesters; requesters can't create them (403) | Pass |
| Attachment security | Valid PNG accepted; exe renamed .png, PNG renamed .pdf, .exe, .html, .svg and binary .txt rejected; oversized/empty rejected; path parts stripped; random stored names; other requester gets 404; anonymous gets 401; downloads audited | Pass |
| Status transitions | Waiting → requester reply → Open; resolve needs notes; requester reopen within 14 days, refused after; Closed is final for IT Staff, Admin can reopen; requesters can't set status | Pass |
| Audit logs | Modified ticket recorded with actor and old/new values; direct SQL `UPDATE`/`DELETE` on `AuditLogs` blocked by the trigger | Pass |
| Concurrent ticket updates | Stale `rowVersion` → 409 and the first change kept; 20 parallel replies from 4 people all saved | Pass |
| Notification behaviour | Submit (requester and IT), critical incident (Teams and email) rows created as `Suppressed`; SLA warning and escalation rows created once | Pass |
| Error handling / validation | Too-long subject, missing impact, unknown category → 400 with field errors; control characters removed; bad filter values → 400 | Pass |
| SLA | Due dates from policy; warning fires once at the threshold; unassigned P1 escalates after 10 min; overdue view and dashboard count | Pass |
| Rate limiting | 4th write in a minute → 429; other users unaffected | Pass |
| Reference data, SLA admin, assets | Admin CRUD; inactive location rejected on new tickets; SLA change applies to new tickets; asset refresh/warranty flags; asset ↔ ticket link | Pass |
| OpenAPI | `/openapi/v1.json` served when enabled | Pass |

### Manual checks

| Check | Result |
|---|---|
| API started in Development against SQL Server; migrations and fictional seed applied | Pass |
| Smoke test with `curl`: 401 without sign-in; P1 ticket created with a 4 h due date; another requester gets 404; IT dashboard counts and workload; requester gets 403 on dashboard; 26 OpenAPI paths; security headers present | Pass (after two fixes, below) |
| Backup, verify, test restore, drop live database, full restore, audit trigger intact | Pass. See [Backup and restore](../deployment/backup-and-restore.md) |
| `dotnet list package --vulnerable --include-transitive` | No vulnerable packages (after pinning `Microsoft.Bcl.Cryptography` 10.0.16) |

### Bugs found by testing and fixed

1. Development sign-in overwrote a person's stored display name with their email prefix. Fixed: the name is only updated when the token supplies one.
2. The dashboard's workload query couldn't be translated to SQL (500 error). Fixed.
3. Two people replying to the same ticket at the same moment could get a false "changed by someone else" error. Fixed: replies, uploads, reopen and unversioned assignment retry automatically.
4. Listing tickets without `page`/`pageSize` returned 400. Fixed: both are optional.
5. A transitive dependency had a known high-severity vulnerability (GHSA-jhxf-6qff-p2jg). Fixed by pinning the patched version.

### Not tested in Phase 1

Real Entra ID tokens; IIS on Windows; actually sending notifications (Phase 4); load testing with 400 users. A short load test is planned before the pilot.

Related: [Phase 1 report](phase-1-report.md), [Security checklist](../deployment/security-checklist.md)
