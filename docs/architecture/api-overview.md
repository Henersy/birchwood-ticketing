---
title: API overview
date: 2026-12-11
tags: [architecture, api]
---

# API overview

The full, always-current reference is the OpenAPI document at `/openapi/v1.json`, with Swagger UI at `/swagger`. Both are on in Development; turn them on elsewhere with `OpenApi:Enabled`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/health` | Anyone | Database reachable? (for monitoring) |
| GET | `/api/me` | Signed in | Profile, effective role, permissions, sign-in mode |
| GET | `/api/lookups` | Signed in | Categories, locations, departments, priorities, statuses, business-impact choices |
| GET | `/api/lookups/technicians` | IT | Assignable people |
| GET | `/api/tickets` | Signed in | List, paged. Requesters: own only, views `open`/`resolved`/`all`. IT: views `mine`, `unassigned`, `open`, `critical`, `waiting`, `overdue`, `resolved-today`, `recent`, `all`. Filters: `status`, `priority`, `assignee` (id/`me`/`none`), `categoryId`, `locationId`, `departmentId`, `createdFrom`, `createdTo`, `q`. `sort` = `updated`/`created`/`priority`/`due`; `page`, `pageSize` (max 100) |
| POST | `/api/tickets` | Signed in | Submit. Priority suggested from `businessImpact` |
| GET | `/api/tickets/{number}` | Owner or IT | Detail with timeline, comments, attachments (internal items removed for requesters) |
| PATCH | `/api/tickets/{number}` | IT | Status, priority, category, location, department, production line, asset link, resolution notes. Requires `rowVersion`; 409 if someone changed it first |
| POST | `/api/tickets/{number}/assign` | IT | Assign/reassign/unassign (`assigneeId` null). Optional `rowVersion` |
| POST | `/api/tickets/{number}/assign-to-me` | IT | |
| POST | `/api/tickets/bulk-assign` | IT | Up to 100 tickets; all or nothing |
| POST | `/api/tickets/{number}/comments` | Owner or IT | Public reply; IT may set `isInternal` |
| POST | `/api/tickets/{number}/reopen` | Owner | Within 14 days of resolution |
| POST | `/api/tickets/{number}/close` | Owner | Requester closes their own ticket (optional reason); IT closes by changing the status. A closed ticket can only be reopened by an administrator |
| POST | `/api/tickets/{number}/attachments` | Owner or IT | Multipart `file`; IT may set `isInternal` |
| GET | `/api/attachments/{id}` | Owner or IT | Download (always as a file) |
| GET | `/api/dashboard` | IT | Counts per view, open P1 list, workload by technician |
| GET/POST/PUT | `/api/assets…` | IT | Asset register and the tickets linked to each asset |
| GET/POST/PUT | `/api/admin/users…` | Admin | People, roles, activation, pre-creating someone by email |
| GET/POST/PUT | `/api/admin/{categories,locations,departments}…` | Admin | Reference data (deactivate rather than delete) |
| GET/PUT | `/api/admin/sla-policies…` | Admin | SLA targets and escalation |
| GET | `/api/admin/audit` | Admin | Search the audit trail |
| GET | `/api/admin/roles` | Admin | Roles with member counts (Phase 2) |
| GET | `/api/admin/settings` | Admin | Read-only server settings: role source, sign-in mode, limits, scanner (Phase 2) |
| GET/PUT | `/api/admin/impact-rules…` | Admin | Business impact → priority and "alert immediately" rules (Phase 2) |
| GET | `/api/client-config` | Anyone | Sign-in mode and the web app's Entra identifiers; no secrets (Phase 2) |
| GET | `/api/dev/accounts` | Anyone, **Development mode only** | Fictional accounts for the sign-in picker; not mapped in Entra mode (Phase 2) |
| PUT | `/api/me` | Signed in | Update your own phone and contact details only (Phase 2) |
| GET/POST/DELETE | `/api/saved-views…` | IT Staff | Each technician's private saved queue filters (Phase 2) |


### Added in Phase 3

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/api/tickets/duplicates` | Signed in | Possible duplicates for a draft ticket (requesters: own tickets and incident titles only) |
| POST | `/api/tickets/bulk-update` | IT Staff | Change status, priority or category of many tickets (each checked and audited) |
| GET | `/api/tickets/export` | IT Staff | CSV of the tickets matching the queue filters (max 5,000; formula-safe) |
| POST | `/api/tickets/on-behalf` | IT Staff | Log a ticket for an employee (optionally from a ticket template) |
| GET | `/api/tickets/{n}/suggestions` | IT Staff | Suggested technicians, with reasons; never assigns |
| POST/DELETE | `/api/tickets/{n}/links[/{related}]` | IT Staff | Related tickets |
| PUT | `/api/tickets/{n}/parent` | IT Staff | Set or clear the parent ticket |
| POST | `/api/tickets/{n}/merge` | IT Staff | Merge into another ticket (409 unless confirmed when requesters differ) |
| PUT/DELETE | `/api/tickets/{n}/watchers/{userId}` | IT Staff | Watchers |
| PUT | `/api/tickets/{n}/tags` | IT Staff | Tags |
| PUT/DELETE | `/api/tickets/{n}/favorite` | IT Staff | Star a ticket for yourself |
| POST | `/api/tickets/{n}/escalate` | IT Staff | Manual escalation, optionally raising priority |
| GET | `/api/tags`, `/api/sla-events` | IT Staff | Tag list; SLA breach and escalation history |
| GET/POST/PATCH | `/api/incidents…` | IT Staff | Incidents: list, detail, declare, update (row-version checked) |
| POST | `/api/incidents/{n}/updates`, `/tickets`, `/tickets/remove` | IT Staff | Timeline updates (internal or public); link and unlink tickets |
| GET | `/api/catalog` | Signed in | Service catalog |
| POST | `/api/catalog/requests` | Signed in | Submit a service request (answers validated against the request type) |
| GET | `/api/approvals?pending=` | Signed in | Approvals assigned to you |
| POST | `/api/approvals/{id}/decision` | The assigned approver | Approve or reject (comment required to reject) |
| GET | `/api/ticket-templates` | IT Staff | Ticket templates |
| GET/POST/PUT/DELETE | `/api/reply-templates…` | IT Staff | Saved replies (sharing with all of IT: Admin only) |
| GET | `/api/people?q=` | IT Staff | Find active people by name or email (2–100 characters, top 20) |
| GET | `/api/technicians` | IT Staff | Technicians with availability, skills and workload |
| PUT | `/api/me/availability` | IT Staff | Your availability |
| GET | `/api/me/recent` | IT Staff | Tickets you opened recently |
| GET/POST | `/api/notifications…` | Signed in | Your in-app notifications; mark read / all read |
| GET/PUT | `/api/admin/app-settings` | Admin | Automatic assignment (off by default) |
| GET/POST/PUT | `/api/admin/schedules…`, `/holidays…`, `/locations/{id}/schedule` | Admin | SLA business hours, holidays, schedule per site |
| GET/POST/PUT | `/api/admin/escalation-rules…` | Admin | Escalation thresholds |
| GET/PUT | `/api/admin/request-types…`, `/ticket-templates…` | Admin | Request types and approval stages; ticket templates |
| PUT | `/api/admin/users/{id}/skills` | Admin | Category skills used by suggestions |
| WebSocket | `/hubs/helpdesk` | Signed in | SignalR: `ticketChanged`, `myTicketChanged`, `incidentChanged`, `notification`, `approvalsChanged` (numbers only); `WatchTicket(n)` / `UnwatchTicket(n)` |

`HEAD` now works on `/health` and on app pages, for uptime monitors (Phase 3).

Errors use RFC 7807 problem details (`application/problem+json`). Codes: 400 validation or business rule, 401 not signed in, 403 not allowed, 404 not found or not yours, 409 conflict, 429 rate limited.

Related: [Security model](security-model.md), [Architecture overview](architecture-overview.md)
