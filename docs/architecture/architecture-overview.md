---
title: Architecture overview
date: 2026-12-11
tags: [architecture]
---

# Architecture overview

```mermaid
flowchart LR
    subgraph Browsers["Company PCs, tablets, phones"]
      EP["Employee portal"]
      IT["IT Desk"]
    end
    EP & IT -- "HTTPS + Entra ID bearer token" --> API
    subgraph IIS["Windows Server / IIS (one site)"]
      API["ASP.NET Core 10 API\n(Birchwood.HelpDesk.Api)"]
      SLA["SLA monitor\n(background service)"]
    end
    API -- "EF Core" --> SQL[("SQL Server\nBirchwoodHelpDesk")]
    SLA --> SQL
    API --> FILES[["Attachment folder\n(outside web root)"]]
    API -. "sign-in tokens" .- ENTRA["Microsoft Entra ID"]
    SQL -. "Notifications outbox\n(sending disabled)" .-> GRAPH["Microsoft Graph / Teams\n(Phase 4, needs approval)"]
```

## Components

| Part | Location | Notes |
|---|---|---|
| API | `server/src/Birchwood.HelpDesk.Api` | One project, organized by folder: `Domain`, `Data`, `Auth`, `Services`, `Endpoints`, `Contracts`, `Infrastructure` |
| Tests | `server/tests/Birchwood.HelpDesk.Tests` | Integration tests run the real API against a real SQL Server |
| Database scripts | `server/scripts/sql` | Backup and restore |
| Database scripts | `server/scripts/sql/` | `create-database.sql`, `schema.sql` (all migrations, safe to rerun), `app-permissions.sql`. See [Connect the database](../deployment/connect-database.md). Versions 1 and 2 of the app are on the `backup/` branches |

## A request, step by step

1. The browser sends a request with an Entra ID access token (development: an `X-Dev-User` header, see [Security model](security-model.md)).
2. Authentication validates the token. `UserProvisioning` finds or creates the person in the `Users` table, works out the effective role, and records who is acting for the audit trail.
3. The endpoint's authorization policy (Requester / ITStaff / Administrator) is checked. Every endpoint requires a signed-in active user unless it is explicitly public (only `/health`).
4. Request bodies are validated (lengths, required fields, enums) and text is cleaned.
5. The service applies business rules: ticket ownership, status workflow, SLA targets, notifications.
6. `SaveChangesAsync` writes the change and its audit-log rows in one transaction.

## Key behaviours

- Ticket numbers come from a SQL Server sequence (`BW-10001`, `BW-10002`, …), so they are unique across servers.
- Optimistic concurrency (`rowversion`) stops two technicians from silently overwriting each other; replies and uploads never conflict.
- The SLA monitor checks open tickets every minute: warnings at the policy's threshold and escalation of unassigned tickets.
- Notifications are written to an outbox table and stay `Suppressed` until sending is approved and configured.

Related: [Decisions](decisions.md), [Database schema](database-schema.md), [API overview](api-overview.md)
