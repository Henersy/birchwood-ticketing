---
title: Phase 2 report
date: 2026-12-11
tags: [status, report, phase-2]
---

# Phase 2 report: web app on the central backend

Branch `phase2-frontend`, built on `phase1-backend`. Not merged into `main`, and the GitHub Pages site is unchanged; both wait for the owner's approval. Everything was run on a development machine with fictional people and tickets. No company systems, Microsoft 365 tenant or paid service was used.

## Implemented

**Phase 1 security review** (fixes in the backend, tests in `SecurityReviewTests` and `DatabasePermissionTests`):
- Role source setting: `Combined` (Entra groups or in-app role, whichever is higher) or `Directory` (Entra only). Empty or unmapped group settings grant nothing.
- The bootstrap admin is applied only the first time an account is linked, so an administrator can remove that person's admin role later.
- Tokens are pinned to the company tenant; guest accounts and email clashes are refused. Production refuses to start with missing or multi-tenant Entra settings.
- Internal notes checked against every response, list and notification a requester can receive.
- Optional fail-closed upload scanner (any command-line scanner, for example Microsoft Defender). Files record whether they were scanned.
- Least-privilege SQL role `helpdesk_app`: the app's account can add audit entries but can't change or delete them or the schema. A database administrator still can; see [Security model](../architecture/security-model.md).
- Impact-to-priority rules and "notify immediately" flags are now data that admins edit, alongside the SLA targets.

**Web app** (React, TypeScript and Vite in `web/`, served by the API at the same address): see [Web app architecture](../architecture/frontend.md).
- Employee portal: Home (welcome, submit button, common-issue shortcuts, active count, recent tickets, IT contact placeholders), Submit a Ticket (all fields, profile filled in, screenshots), My Tickets (open, resolved, search), ticket page (status, assigned technician, conversation, timeline, replies, more files, reopen), Knowledge Base placeholder, Profile.
- IT Desk with a sidebar: Overview (all nine metrics from the server, technician workload, recent activity), Tickets, My Tickets, Unassigned, Critical Incidents, labelled placeholders for Assets, Knowledge Base and Reports, Administration, Settings.
- Ticket queue: search by number, subject, requester or asset; sortable columns; pagination; filters for status, priority, location, technician, category and dates; bulk assignment; assign to me; refresh every 30 seconds; saved views (private to each technician). P1 tickets have a red marker and a banner without colouring the whole screen.
- Ticket workspace: details, requester, asset, business impact, SLA countdown, attachments (including IT-only files), conversation and history tabs. Public Reply and Internal Note are separate tabs; the note composer, its button and saved notes are pale yellow with a lock icon and an "Internal note · IT only" label. Assign, reassign, resolve (notes required), reopen and status changes. If someone else saved first, the technician's edits are kept and they can load the latest version with their changes on top.
- Administration: users (add, change role, deactivate and reactivate without losing history), roles, locations, departments, categories, SLA targets and impact rules, audit log with filters.
- Skeleton loading, empty states, error messages, confirmation dialogs, toasts, keyboard-reachable controls, optional dark mode.
- Separate builds: the real app (no demo code) and a public demo with fictional data that never calls an API.

## Tested

Final run on the committed code: **109 of 109** backend tests (the 66 from Phase 1 unchanged), **44 of 44** browser tests, **1** persistence test after a real API restart, and **2 of 2** demo tests. Details and the mapping to every checklist item: [Test results](test-results.md). Testing found seven bugs, all fixed.

## Screenshots

From the development app with fictional tickets, in `docs/screenshots/phase2/`:

| Screen | File |
|---|---|
| Employee home | [01-employee-home.png](../screenshots/phase2/01-employee-home.png) |
| Ticket submission | [02-submit-ticket.png](../screenshots/phase2/02-submit-ticket.png) |
| Employee ticket history | [03-employee-ticket-history.png](../screenshots/phase2/03-employee-ticket-history.png) |
| Employee ticket view | [04-employee-ticket-view.png](../screenshots/phase2/04-employee-ticket-view.png) |
| IT overview | [05-it-dashboard.png](../screenshots/phase2/05-it-dashboard.png) |
| Ticket queue | [06-ticket-queue.png](../screenshots/phase2/06-ticket-queue.png) |
| Ticket workspace | [07-ticket-workspace.png](../screenshots/phase2/07-ticket-workspace.png) |
| Internal note composer | [08-internal-note-composer.png](../screenshots/phase2/08-internal-note-composer.png) |
| Administration: users | [09-administration-users.png](../screenshots/phase2/09-administration-users.png) |
| Administration: SLA | [10-administration-sla.png](../screenshots/phase2/10-administration-sla.png) |
| Phone: employee home, ticket, submit, queue | [11](../screenshots/phase2/11-mobile-employee-home.png), [12](../screenshots/phase2/12-mobile-ticket-view.png), [13](../screenshots/phase2/13-mobile-submit.png), [14](../screenshots/phase2/14-mobile-ticket-queue.png) |
| Tablet workspace | [15-tablet-ticket-workspace.png](../screenshots/phase2/15-tablet-ticket-workspace.png) |
| Dark mode | [16-dark-mode-dashboard.png](../screenshots/phase2/16-dark-mode-dashboard.png) |

## Not done

- CSV export of tickets, related tickets, duplicate detection (Phase 3).
- Assets, reports and knowledge base screens (placeholders only; Phases 5–7).
- Sending notifications (still recorded as suppressed; Phase 4).
- Open issues are listed in [Known issues](known-issues-and-remaining-work.md), including: internal notes update the visible "last updated" time, polling instead of instant updates, and `HEAD /` returning 401.

## Needs approval

- Merging `phase2-frontend` into `main` and publishing the new demo to GitHub Pages.
- Entra ID app registrations (API and web app) and admin consent, to test real sign-in.
- The company's scanner choice and command, SQL Server Audit, and the Windows Server/IIS pilot.
- Moving production work to a private repository.

## Recommendations for Phase 3

1. Add CSV export (respecting the same internal-note rules), related tickets and duplicate detection on submit.
2. Give tickets a separate public "last updated" time so internal notes leave no trace for requesters.
3. Fix `HEAD /` and add a server-sent update channel only if polling proves too slow in use.
4. Before the pilot, test sign-in against a test Entra tenant and try the app on a real plant-floor PC, tablet and scanner-equipped device.

Related: [Phase 1 report](phase-1-report.md), [Test results](test-results.md), [Web app architecture](../architecture/frontend.md), [Roadmap](../project/roadmap.md)
