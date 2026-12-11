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
| 15 | **SLA targets are calendar minutes (24/7)** | Plants run around the clock; business-hours calendars can be added later | Business-hours calendars now |
| 16 | **Front end will be served by the same IIS site as the API** | Same origin: no CORS, and bearer tokens instead of cookies, so cross-site request forgery doesn't apply | A separate front-end host |
| 17 | **Public repository holds code only** | No secrets or infrastructure details are ever committed; configuration comes from user-secrets, environment variables or IIS. Recommend moving production work to a private repository before go-live | Real config in the repo |

Related: [Architecture overview](architecture-overview.md), [Security model](security-model.md)
