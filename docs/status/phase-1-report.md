---
title: Phase 1 report
date: 2026-12-11
tags: [status, phase-1]
---

# Phase 1 report: backend, database and secure authorization

Branch `phase1-backend`. Version 1 is preserved on the Git branch `backup/v1.0-localstorage` (commit cc3c262), and `main` and the GitHub Pages demo are unchanged.

## Implemented

- **Central API:**
  - ASP.NET Core on .NET 10 LTS, with EF Core 10 and SQL Server: REST endpoints plus OpenAPI/Swagger.
  - Everyone uses one database, so every computer sees the same tickets.
- **Database:** 13 tables:
  - Users, Roles, Tickets, TicketComments (internal notes are comments marked internal), Attachments, Departments, Locations, TicketCategories, TicketActivities, Notifications, Assets, AuditLogs, SlaPolicies.
  - Migrations, a ticket-number sequence, no cascading deletes, and an append-only audit trigger.
  - Reference data: 3 roles, 13 manufacturing categories, and P1–P4 SLA policies. See [Database schema](../architecture/database-schema.md).
- **Sign-in:**
  - Microsoft Entra ID (single sign-on), with user accounts created automatically on first sign-in.
  - Roles from the database plus Entra security groups or app roles; the first admins come from configuration.
  - A development sign-in that can't start in production. The first-user-becomes-admin rule is removed.
- **Server-side permissions:**
  - Requester, IT Staff and Administrator policies on every endpoint.
  - Ticket ownership enforced; another employee's ticket returns 404 and the attempt is audited.
  - Internal content filtered out for requesters. See [Security model](../architecture/security-model.md).
- **Ticket workflow:**
  - Priority from business impact (P1–P4) and SLA due dates.
  - Assign, reassign, assign to me, bulk assign; status rules, with resolution notes required to resolve.
  - Requester reopen within 14 days; a reply on a "waiting" ticket reopens it.
  - Optimistic concurrency, an activity timeline, and an IT dashboard with workload by technician.
  - Filters, views (mine, unassigned, critical, waiting, overdue, resolved today, recent) and pagination.
- **Attachments:** type and content checks, limits, safe storage, access-checked downloads.
- **SLA monitor:** warnings and escalation of unassigned tickets.
- **Notification outbox:** every event recorded; sending is disabled and guarded.
- **Asset register API**, admin APIs (users and roles, locations, departments, categories, SLA policies) and the audit log API.
- **Protection:** rate limiting, security headers, input validation and cleaning, safe error responses.
- **Operations:** backup and restore scripts.
- **Documentation:** this vault, with the architecture, decisions and every deployment guide from section 11.

## Tested

66 automated integration tests against real SQL Server 2022, all passing on three runs. Manual checks: an API smoke test, a backup/restore disaster drill, and a dependency vulnerability scan. Details, including five bugs found and fixed: [Test results](test-results.md).

## Not done yet (next phases)

- **The new screens (Phase 2):** for now, the GitHub Pages site and the HTML pages in the repository are still version 1.
- **Mobile responsiveness:** can only be tested once the screens exist.
- **Saved filters, related and duplicate tickets, export, auto-refresh** (Phase 3).
- **Sending email and Teams notifications; the shared mailbox** (Phase 4).
- **Asset screens and directory sync** (Phase 5), **reports** (Phase 6), **knowledge base** (Phase 7).
- **Application settings screen.**
- See [Known issues and remaining work](known-issues-and-remaining-work.md).

## Needs company approval (not started)

- Microsoft Entra ID app registrations, role assignments, admin consent ([guide](../deployment/entra-id-app-registration.md)).
- A Windows Server/IIS host, a SQL Server database, a service account, a certificate and a DNS name ([IIS](../deployment/iis-deployment.md), [HTTPS and DNS](../deployment/https-and-internal-dns.md)).
- Microsoft Graph permissions and a Teams webhook for notifications (Phase 4).
- Read-only directory and Intune access (Phase 5).
- Data retention periods; moving production work to a private repository.

Related: [Roadmap](../project/roadmap.md), [Audit of version 1](../project/audit-of-version-1.md)
