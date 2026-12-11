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

Errors use RFC 7807 problem details (`application/problem+json`). Codes: 400 validation or business rule, 401 not signed in, 403 not allowed, 404 not found or not yours, 409 conflict, 429 rate limited.

Related: [Security model](security-model.md), [Architecture overview](architecture-overview.md)
