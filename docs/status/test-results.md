---
title: Test results
date: 2026-12-11
tags: [status, testing]
---

# Test results

## Environment

- Ubuntu 24.04 cloud container, .NET SDK 10.0.116, SQL Server 2022 (Developer edition, Docker image `mssql/server:2022-latest`).
- **Not** tested on Windows Server or IIS, with a real Entra ID tenant, or in a browser. The new front end doesn't exist yet (Phase 2).

## Automated integration tests: 66 passed, 0 failed (run 3 times, 11 Dec 2026)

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

## Manual checks

| Check | Result |
|---|---|
| API started in Development against SQL Server; migrations and fictional seed applied | Pass |
| Smoke test with `curl`: 401 without sign-in; P1 ticket created with a 4 h due date; another requester gets 404; IT dashboard counts and workload; requester gets 403 on dashboard; 26 OpenAPI paths; security headers present | Pass (after two fixes, below) |
| Backup, verify, test restore, drop live database, full restore, audit trigger intact | Pass. See [Backup and restore](../deployment/backup-and-restore.md) |
| `dotnet list package --vulnerable --include-transitive` | No vulnerable packages (after pinning `Microsoft.Bcl.Cryptography` 10.0.16) |

## Bugs found by testing and fixed

1. Development sign-in overwrote a person's stored display name with their email prefix. Fixed: the name is only updated when the token supplies one.
2. The dashboard's workload query couldn't be translated to SQL (500 error). Fixed.
3. Two people replying to the same ticket at the same moment could get a false "changed by someone else" error. Fixed: replies, uploads, reopen and unversioned assignment retry automatically.
4. Listing tickets without `page`/`pageSize` returned 400. Fixed: both are optional.
5. A transitive dependency had a known high-severity vulnerability (GHSA-jhxf-6qff-p2jg). Fixed by pinning the patched version.

## Not yet tested

Mobile responsiveness and the browser UI (Phase 2); real Entra ID tokens; IIS on Windows; actually sending notifications (Phase 4); load testing with 400 users. A short load test is planned before the pilot.

Related: [Phase 1 report](phase-1-report.md), [Security checklist](../deployment/security-checklist.md)
