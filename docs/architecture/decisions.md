---
title: Decisions
date: 2026-12-11
tags: [architecture, adr]
---

# Decisions

Short records of the main choices. Add new entries at the bottom; mark replaced ones "Superseded by #n".

| # | Decision | Why | Alternatives rejected |
|---|---|---|---|
| 1 | **.NET 10 (LTS)** | Supported until November 2028. .NET 8 support ended November 2026; .NET 11 is short-term support | .NET 8, .NET 11 |
| 2 | **One API project, organized by folders** | A small IT team must be able to maintain it; layers can be split later if it grows | Clean-architecture multi-project layout |
| 3 | **Minimal APIs + built-in OpenAPI + Swagger UI** | Little ceremony; the OpenAPI document is generated from the code | MVC controllers |
| 4 | **EF Core code-first migrations; production migrations are a deliberate step** | Schema history is in Git. Production uses a reviewed, idempotent SQL script, not automatic migration at startup | Auto-migrate everywhere; hand-written SQL |
| 5 | **Internal notes are `TicketComment.IsInternal`** | One table keeps the timeline in order; every query for requesters filters internal rows out, and tests prove it | A separate notes table |
| 6 | **Roles = database role, raised by Entra groups or app roles (highest wins)** | Works before Entra groups exist (admins assign roles in the app) and lets IT manage roles centrally in Entra later | Groups only; database only |
| 7 | **No "first user becomes admin"**; first admins come from `Authorization:BootstrapAdminObjectIds` (Entra object ids) | The old rule let whoever opened the page first take control | Keep the old rule |
| 8 | **Development sign-in is a separate scheme that fails closed** | Allowed only when the environment is Development/Testing *and* explicitly enabled; production defaults to Entra ID and refuses to start without tenant settings | A config flag alone |
| 9 | **Another person's ticket returns 404, not 403**, and the attempt is audited | Ticket numbers cannot be probed; security can see attempts | 403 |
| 10 | **Optimistic concurrency on tickets; replies, uploads and unversioned assignment retry automatically** | Conflicting edits are reported instead of lost; harmless parallel actions don't fail | Last write wins; pessimistic locks |
| 11 | **Audit log written inside `SaveChangesAsync`, made append-only by a database trigger** | Every change to audited tables is captured without developers remembering to; nobody can quietly edit history | Manual audit calls; SQL Server Audit only |
| 12 | **Notification outbox, sending disabled; the app refuses to start with `Notifications:Enabled=true`** | Behaviour is testable now; nothing reaches people until Microsoft 365 permissions are approved | Send directly from request handlers |
| 13 | **Attachments as files outside the web root; metadata and SHA-256 in SQL** | Keeps the database small and backups fast; files can't be served by IIS directly | BLOBs in SQL |
| 14 | **Nothing is hard-deleted** | Foreign keys are `RESTRICT`, reference data is deactivated, tickets are Closed. Changed from v1, where admins could delete tickets | Cascading deletes |
| 15 | ~~SLA targets are calendar minutes (24/7)~~ Superseded by #31 | Plants run around the clock; business-hours calendars can be added later | Business-hours calendars now |
| 16 | **Front end will be served by the same IIS site as the API** | Same origin: no CORS, and bearer tokens instead of cookies, so cross-site request forgery doesn't apply | A separate front-end host |
| 17 | **Public repository holds code only** | No secrets or infrastructure details are ever committed; configuration comes from user-secrets, environment variables or IIS. Recommend moving production work to a private repository before go-live | Real config in the repo |
| 18 | **React 19 + TypeScript + Vite for the web app** | ~25 screens, three roles, concurrency handling and an auth layer outgrew plain JavaScript; types mirror the API contracts and catch drift at build time. Five runtime dependencies, no UI kit | Keep vanilla JS; Blazor (heavier download, less suited to a public static demo); Next.js (needs a Node server, not wanted on IIS) |
| 19 | **The SPA is served by the API's own IIS site** (`wwwroot`, GET-only fallback to `index.html`) | Same origin: no CORS, one certificate, one DNS name, strict CSP (`default-src 'self'`) | Separate static site |
| 20 | **MSAL tokens in `sessionStorage`, sent as bearer tokens** | Cleared when the tab closes; no cookies means no cross-site request forgery; nothing in `localStorage` | `localStorage` (survives too long); a server-side session cookie (needs anti-forgery and more server state) |
| 21 | **Demo is a separate build with an in-browser `DemoApi`** | The public site can't call any API, even by mistake; the production bundle contains no demo code | A demo API on the internet |
| 22 | **Optional `Authorization:RoleSource = Directory`** | When IT manages roles only through Entra groups, the app's own role setting is ignored and role edits are refused, so a stale in-app role can't grant access | Always combine both (the default, kept for flexibility) |
| 23 | **Tenant pinned; guests can't be linked to staff accounts by email** | A token from another tenant or a B2B guest with a matching email must not take over an employee's record | Trust email matching |
| 24 | **Attachment scanning is a pluggable command, fail-closed when required** | Works with whatever antivirus the company approves (e.g. Defender's command-line scanner) without a paid SDK | Hard-coding one vendor |
| 25 | **Least-privilege SQL role `helpdesk_app`** (`server/scripts/sql/app-permissions.sql`) | The app can append to the audit log but can't change or delete it, change the schema or drop data | `db_owner` for the app (common, unsafe) |
| 26 | **Impact → starting priority and SLA alerting are data, not code** | Company policy belongs to IT management; Admins change it in the app and the change is audited | Constants in code |
| 27 | ~~Auto-refresh by polling while the tab is visible~~ Superseded by #28 | Simple, works through any proxy, light at this scale (a few technicians) | SignalR now (adds infrastructure; can come later) |
| 28 | **SignalR hub `/hubs/helpdesk` for real-time updates; polling stays as the fallback** (Phase 3) | Changes show up in seconds. Messages carry only a ticket or incident number and an event name; the page then reloads through the normal REST API, so every permission check stays in one place. If the hub can't connect, pages poll as before (every 20–60 s); while connected they poll only every 2 minutes as a safety net | Sending ticket data over the hub (would duplicate the authorization rules); polling only |
| 29 | **Hub groups per role and per person; ticket groups only after a permission check** | Staff join `staff`; everyone joins `user:{id}`; `WatchTicket(n)` joins `ticket:{n}` only if the caller may see that ticket (requesters: their own). A requester never receives an event about someone else's ticket | One broadcast to everyone |
| 30 | **Separate `PublicUpdatedAt` on tickets** (Phase 3) | Employees see, sort and filter by the time of the last *public* change, so internal notes and IT-only changes leave no trace | Hide "last updated" from employees |
| 31 | **SLA calendars: each policy is either Continuous (24/7) or BusinessHours (the site's schedule, minus holidays)** (Phase 3) | Office requests shouldn't go overdue over a weekend, but production-stopping P1/P2 incidents must keep counting at night. Pausing while waiting on the requester or during approval is a per-policy switch. All shipped values are labelled demonstration defaults | One global calendar |
| 32 | **`Authorization:MaxLocalRole` caps what an in-app role can grant** (Phase 3) | When Entra ID manages access, set it to `Requester` (or `ITStaff`) so a local role change can never give more than the directory allows; the app shows Admins the cap. With `RoleSource=Directory` local roles are ignored entirely (#22) | Trusting local roles always |
| 33 | **Duplicate detection suggests, never merges; requesters only ever see their own tickets and incident titles** (Phase 3) | Word-overlap scoring on subject/description plus same asset, category and site. Merging is a separate IT action with a confirmation, and merging tickets from two different requesters needs an extra explicit confirmation | Automatic merging |
| 34 | **Merging closes the merged ticket and keeps both histories** (Phase 3) | Nothing is deleted or moved: the merged ticket points to the kept one, the kept one lists what was merged into it. The requester sees a neutral message, not the other ticket's number | Moving comments across tickets |
| 35 | **Incidents are their own table, linked to many tickets** (Phase 3) | One outage, many employee reports. Employees see only the incident's title, status, ETA and *public* updates on their own ticket, never the other linked tickets | A parent ticket used as an incident |
| 36 | **Service requests = tickets with a request type, answers and approval stages; nothing acts on company systems** (Phase 3) | Approvals are enforced by the server: a request waiting for approval can't be worked on, merged or resolved, only closed. The approver for a "Manager" stage is the requester's manager (falls back to any Administrator); the requester can never approve their own request. Fulfilment (accounts, groups, offboarding) stays manual | Automating account changes (explicitly out of scope) |
| 37 | **Assignment suggestions, auto-assign off by default** (Phase 3) | Suggestions weigh open workload, availability, site and category skills. Auto-assign exists but only runs if an Admin switches it on (audited); Away/Offline technicians are never picked | Always auto-assign |
| 38 | **CSV export reuses the ticket list query and escapes spreadsheet formulas** (Phase 3) | Same permission filter as the queue, ticket fields only (no conversation, internal notes or files), at most 5,000 rows. Cells starting with `= + - @`, tab or carriage return get a leading apostrophe | A separate export query |
| 39 | ~~Demo published from a separate `gh-pages` branch~~ (Phase 3). **Superseded by 40** | | |
| 40 | **Public demo removed; production database set up from SQL scripts** (16 Dec 2026) | The owner asked for the demo to go and the app to be ready for a real database. One front end, no fictional-data code shipped. IT runs `create-database.sql`, `schema.sql` (idempotent migration script) and `app-permissions.sql`; the app never changes the schema in production. Sites are seeded by migration only into an empty table | Keep the demo; let the app migrate on startup (needs schema rights for the app account) |

| 41 | **Public site brought back as an empty preview** (16 Dec 2026) | The owner wants to show the website without the made-up demo people and tickets. Same screens and `DemoApi`, starting empty with placeholder "view as" accounts; still no server calls | No public site; screenshots only |

Related: [Architecture overview](architecture-overview.md), [Security model](security-model.md)
