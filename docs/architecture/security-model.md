---
title: Security model
date: 2026-12-11
tags: [architecture, security]
---

# Security model

## Sign-in

| Mode | Where | How |
|---|---|---|
| `EntraId` (default) | Production and any environment without explicit configuration | Microsoft Entra ID access tokens validated by Microsoft.Identity.Web. Employees use their existing Microsoft 365 account (single sign-on). Startup **fails** if `AzureAd:TenantId`/`ClientId` are missing |
| `Development` | Developer PCs and automated tests only | The `X-Dev-User` header names a fictional user. Allowed only when the environment is `Development`/`Testing` **and** `Authentication:Development:Enabled=true`. Any other combination stops the app at startup (covered by tests). Responses carry `X-HelpDesk-Auth-Mode: Development` so the UI can show a warning banner |

The insecure "switch user" button from version 1 does not exist in Entra ID mode; a development-only user picker returns in Phase 2.

**Sessions and tokens:** the API is stateless and accepts bearer tokens only, with no cookies, so cross-site request forgery doesn't apply. Tokens are short-lived (Entra default about 60–90 minutes) and renewed silently by MSAL in the browser (Phase 2). Disabling the account in Entra ID stops new tokens being issued; deactivating the person in the help desk blocks them immediately.

## Who someone is

On each request `UserProvisioning`:
1. Reads the Entra object id (`oid`), email (`preferred_username`) and name.
2. Finds the `Users` row by object id, or links a row an Admin pre-created by email, or creates a new **Requester**.
3. Makes the person an Administrator only if their object id is listed in `Authorization:BootstrapAdminObjectIds`.
4. Computes the **effective role**: the highest of the database role, any mapped Entra security group (`Authorization:GroupRoles`) and any app role (`HelpDesk.ITStaff`, `HelpDesk.Administrator`).
5. Adds the app's own claims (`bw_uid`, `bw_role`), kept separate from token role claims so the two can't be confused.

## Permissions

| Permission | Requester | IT Staff | Administrator |
|---|:-:|:-:|:-:|
| Submit tickets, upload screenshots, reply | ✓ (own tickets) | ✓ | ✓ |
| View tickets | Own only | All | All |
| Reopen a resolved ticket (within 14 days) | Own only | Via status | Via status |
| Change status / priority / category / location, resolve | | ✓ | ✓ |
| Assign, reassign, assign to me, bulk assign | | ✓ | ✓ |
| Internal notes and internal attachments | Never visible | ✓ | ✓ |
| View linked assets; manage the asset register | | ✓ | ✓ |
| Reopen a Closed ticket | | | ✓ |
| Manage users and roles, locations, departments, categories, SLA policies | | | ✓ |
| View the audit log | | | ✓ |

## Where it is enforced

- **Every endpoint** has an authorization policy; the fallback policy denies anything not marked public (only `/health`, plus OpenAPI when enabled).
- **Ownership** is enforced in `TicketService.LoadForCallerAsync`, which every ticket and attachment operation goes through. A requester asking for another person's ticket gets **404** (the same as a missing ticket) and an `AccessDenied` audit entry.
- **Internal content** is filtered in the database query for requesters (comments, activity and attachments), not hidden in the UI.
- **Workflow rules** (allowed status changes, resolution notes required, reopen window, assignable roles) live in `Domain/TicketWorkflow.cs` and the services.
- **Deactivated users** fail every policy.

## Data protection

- **Input:** request bodies are validated (required fields, lengths, enums). Text is trimmed and control/format characters are removed (for example zero-width characters and NULs). Text is stored as plain text and must be HTML-encoded when displayed (Phase 2 UI rule).
- **SQL injection:** all access goes through EF Core with parameterized queries.
- **Attachments:**
  - Allowed types: `.png .jpg .jpeg .gif .webp .pdf .docx .xlsx .txt .log .csv`. Each file's first bytes must match its extension, and text files must be valid UTF-8 without NUL bytes. HTML and SVG are not allowed.
  - Limits: 10 MB per file and 20 files per ticket.
  - Storage: files get a random name in a folder outside the web root (startup refuses a folder inside it), with a SHA-256 hash recorded.
  - Downloads: always served as downloads (`Content-Disposition: attachment`, `nosniff`), only to people allowed to see the ticket, and every download is audited.
  - Virus scanning: there is a hook for an antivirus scanner (`IAttachmentScanner`), but no scanner is connected yet.
- **Rate limiting:** per signed-in user (per IP address before sign-in). 300 requests, 30 changes and 10 uploads per minute; over that limit returns 429.
- **Response headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a strict `Content-Security-Policy`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. In production, HSTS and HTTPS redirection are on.
- **Errors:** outside Development, error responses contain a reference id but no stack traces.
- **Secrets:** none are in the repository.
  - Development: connection strings go in user-secrets.
  - Production: environment variables, IIS settings, or Windows authentication to SQL Server (no password at all).
  - A future Entra client secret or certificate belongs in the server's certificate store or a vault.
- **Audit trail:** every insert, update and delete on audited tables is recorded with the actor, IP address, correlation id and old/new values, plus security events. A database trigger makes the log append-only.

Related: [Decisions](decisions.md), [Entra ID app registration](../deployment/entra-id-app-registration.md), [Security checklist](../deployment/security-checklist.md)
