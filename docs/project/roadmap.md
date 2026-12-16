---
title: Roadmap
date: 2026-12-11
tags: [roadmap]
---

# Roadmap

Each phase ends with a report: implemented, tested, incomplete, needs company approval. Anything that touches company infrastructure, Microsoft 365, production servers, paid services or credentials waits for approval.

| Phase | Scope | Status |
|---|---|---|
| 1 | Central backend (ASP.NET Core 10, EF Core, SQL Server), database for all entities, Entra-ready authentication, server-side authorization, audit trail, attachments, SLA engine, notification outbox, backups, deployment docs | **Done**: [Phase 1 report](../status/phase-1-report.md) |
| 2 | Rebuild both portals on the API: employee portal (submit, my open/resolved tickets, search, timeline, uploads, reopen, auto-filled profile), IT Desk (dashboard, filters, assign, bulk assign, internal notes, resolution notes), admin screens (people/roles, locations, departments, categories, SLA, audit). Responsive layout. Development sign-in picker; MSAL.js wiring for Entra ID. GitHub Pages demo switched to a built-in fictional data mode | **Done**: [Phase 2 report](../status/phase-2-report.md) |
| 3 | Advanced ticket management: related/parent/child tickets, duplicates, merging, watchers, tags, templates, bulk changes, escalation, CSV export, advanced search; incident management; technician productivity (views, saved replies, shortcuts, log for employee, availability, suggestions, favourites, notification centre); SLA calendars and escalation rules; service catalog with approvals; real-time updates; demo on GitHub Pages (demo removed 16 Dec 2026; app prepared for the company SQL Server, see [Connect the database](../deployment/connect-database.md)) | **Done**, awaiting approval: [Phase 3 report](../status/phase-3-report.md) |
| 4 | Notifications through Microsoft Graph (email) and Teams (Workflows webhook), shared IT mailbox to ticket, SLA reminders | **Needs approval** (M365 permissions) |
| 5 | Asset management screens; optional read-only sync from Active Directory, Entra ID and Intune | Sync **needs approval** |
| 6 | Reporting: volume over time, first-response and resolution times, by site/category/technician, SLA compliance, recurring issues, production incidents, backlog; report CSV export (ticket export was done in Phase 3) | Planned |
| 7 | Knowledge base: searchable articles, categories, draft/published, employee-facing vs IT-only, linked to tickets, revision history | Planned |
| 8 | Pilot on company infrastructure: Windows Server + IIS, SQL Server, Entra ID registration, HTTPS, DNS | **Needs approval** |

Related: [Audit of version 1](audit-of-version-1.md), [Known issues and remaining work](../status/known-issues-and-remaining-work.md)
