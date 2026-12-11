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

The insecure "switch user" button from version 1 does not exist in Entra ID mode. The web app shows a picker of fictional accounts only when the server reports Development mode (Phase 2).

**Sessions and tokens:** the API is stateless and accepts bearer tokens only, with no cookies, so cross-site request forgery doesn't apply. Tokens are short-lived (Entra default about 60–90 minutes) and renewed silently by MSAL in the browser (Phase 2). Disabling the account in Entra ID stops new tokens being issued; deactivating the person in the help desk blocks them immediately.

## Who someone is

On each request `UserProvisioning`:
1. Reads the Entra object id (`oid`), email (`preferred_username`) and name.
2. Finds the `Users` row by object id, or links a row an Admin pre-created by email, or creates a new **Requester**.
3. Makes the person an Administrator only if their object id is listed in `Authorization:BootstrapAdminObjectIds`, and **only when the account is first created or linked**. If another Admin later demotes them, the demotion sticks.
   - Tokens must come from the configured tenant (`tid`), and the app refuses to start with `common`/`organizations` or a non-GUID tenant.
   - B2B guests are never linked to an existing record by email. A sign-in whose email belongs to a different account is denied and audited (`SignInDenied`).
4. Records the role the directory grants (`DirectoryRole`, shown to Admins) and computes the **effective role**:
   - **`Authorization:RoleSource = Combined`** (default): the highest of the database role, any mapped Entra security group (`Authorization:GroupRoles`) and any app role (`HelpDesk.ITStaff`, `HelpDesk.Administrator`).
   - **`RoleSource = Directory`**: only Entra groups and app roles count. In-app role edits are refused (409), so a stale in-app role can never grant access.
   - Blank or unknown group ids grant nothing.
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
  - Virus scanning (`Attachments:Scanner`):
    - `Mode=Command` runs an approved command-line scanner on each upload before it is saved, without a shell, with a timeout. For example Microsoft Defender's `MpCmdRun.exe -Scan -ScanType 3 -File {file} -DisableRemediation`, which is untested here.
    - Results: infected → 400 and an `AttachmentRejectedMalware` audit entry. Scanner error → 503 and `AttachmentScanFailed` (fail closed).
    - With `Required=true` the app won't start unless a scanner is configured.
    - Each file records `ScanStatus` (NotScanned/Clean).
    - Until a scanner is approved, uploads rely on the server's own antivirus.
- **Rate limiting:** per signed-in user (per IP address before sign-in). 300 requests, 30 changes and 10 uploads per minute; over that limit returns 429.
- **Response headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a strict `Content-Security-Policy`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. In production, HSTS and HTTPS redirection are on.
- **Errors:** outside Development, error responses contain a reference id but no stack traces.
- **Secrets:** none are in the repository.
  - Development: connection strings go in user-secrets.
  - Production: environment variables, IIS settings, or Windows authentication to SQL Server (no password at all).
  - A future Entra client secret or certificate belongs in the server's certificate store or a vault.
- **Audit trail:** every insert, update and delete on audited tables is recorded with the actor, IP address, correlation id and old/new values, plus security events. A database trigger makes the log append-only, and the least-privilege role in `server/scripts/sql/app-permissions.sql` denies the app's login `UPDATE`, `DELETE`, `ALTER` and `TAKE OWNERSHIP` on `AuditLogs`, as well as schema changes. A test signs in as that login and checks that 11 tampering statements all fail while normal work succeeds.
  - **Limit:** a database administrator (`sysadmin` or `db_owner`) can still disable the trigger and change rows; no in-database control can stop the server's own administrators. If the company needs tamper evidence against DBAs, turn on SQL Server Audit to a separate, write-once location and consider SQL Server ledger tables (2022+). Keep DBA and help desk admin roles with different people where possible.

## Internal notes never reach employees

Internal comments, internal activity entries and IT-only attachments are removed in the database query for requesters. Tests check every path an employee can use:
- **Ticket responses:** ticket detail, ticket lists, and search on the note's own text (nothing found).
- **Notifications:** adding an internal note creates no notification, and later public-reply notifications don't contain the note text.
- **Files:** an employee asking for an IT-only file by its id gets 404 (end-to-end test).
- **The screen:** the employee's page and raw API response for the same ticket contain neither the note nor the internal file (end-to-end test).

**CSV export** (Phase 3) is IT-only and reuses the same list query; it contains ticket fields only, never conversations, internal notes or files, and neutralises spreadsheet formulas.

The "last updated" leak from Phase 2 is fixed: employees see `PublicUpdatedAt`, which internal notes and IT-only changes don't move (tested end to end).

## Phase 3 boundaries

| Area | Rule (enforced on the server, covered by tests) |
|---|---|
| New endpoints | Every route has an explicit policy: requester routes check ownership; `/api/tickets/{n}/…` IT actions, incidents, export, people search, templates and technicians need IT Staff; settings, schedules, escalation rules and request types need Administrator |
| Related, parent, merged tickets | IT-only. A requester's view of a merged ticket gets a neutral message, not the other ticket's number or requester |
| Duplicate suggestions | A requester only gets their own open tickets and active incident titles; IT gets everything |
| Incidents | Incident pages are IT-only. On their own ticket an employee sees the title, status, ETA and public updates only |
| Approvals | Only the assigned approver can decide (others get 404); a decision can't be repeated (409); rejecting needs a comment; the requester can't approve their own request; a pending request can't be worked on, merged or resolved |
| Real-time hub | Requires sign-in (Entra token or, in development only, the dev user on the hub path). Messages carry numbers only; ticket groups are joined after the same visibility check as the REST API |
| Tags, watchers, favourites, assignment history, SLA history | IT-only fields; removed from requester responses |
| Automation | Auto-assign is off until an Admin turns it on (audited). Nothing in the app changes accounts, groups, devices, mailboxes or production equipment |

Known limit: a deactivated user's open real-time connection isn't closed at once. It only ever receives ticket numbers, and every REST call they then make is refused, so no data leaks; the connection ends at its next reconnect.

## Web app (Phase 2)

- The same IIS site serves the SPA, so the CSP for app pages is `default-src 'self'`, plus the Microsoft sign-in origin for `frame-src`/`connect-src` in Entra mode. API responses keep `default-src 'none'` and `Cache-Control: no-store`.
- Tokens live in `sessionStorage`. `localStorage` holds only the theme. React escapes all text, and the app doesn't use `dangerouslySetInnerHTML`.
- Hiding screens in the browser is cosmetic; the end-to-end tests call the API directly as each role to prove the server refuses.

Related: [Front end](frontend.md), [Decisions](decisions.md), [Entra ID app registration](../deployment/entra-id-app-registration.md), [Security checklist](../deployment/security-checklist.md)
