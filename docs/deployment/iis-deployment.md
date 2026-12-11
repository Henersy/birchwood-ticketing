---
title: IIS deployment
date: 2026-12-11
tags: [deployment, iis]
---

# IIS deployment

> [!IMPORTANT]
> Needs company approval. These steps have **not** been run on Windows yet: the API was built and tested on Linux against SQL Server 2022. Expect to adjust details during the pilot.

## Server prerequisites

- Windows Server 2022 or 2025, joined to the domain, with the IIS role (Web Server, plus Request Filtering and Logging).
- **IIS WebSocket Protocol** feature (Server Manager → Web Server → Application Development → WebSocket Protocol), for real-time updates (Phase 3). Without it the app still works: pages fall back to polling every 20–60 seconds. If a reverse proxy or load balancer sits in front of IIS, it must allow WebSocket upgrades on `/hubs/helpdesk`. Use a single server (or sticky sessions) unless a SignalR backplane is added.
- The **ASP.NET Core 10 Hosting Bundle** (installs the runtime and the IIS ASP.NET Core Module). Run `iisreset` after installing.
- SQL Server 2022 (Standard, or Express if under 10 GB) on the same or a separate server.
- A certificate for the site name. See [HTTPS and internal DNS](https-and-internal-dns.md).

## 1. Database and login

Create the database `BirchwoodHelpDesk`. Run the app pool under a **group Managed Service Account** (recommended, for example `DOMAIN\svc-helpdesk$`) or a dedicated domain service account, so no SQL password exists anywhere:

```sql
CREATE LOGIN [DOMAIN\svc-helpdesk$] FROM WINDOWS;
USE BirchwoodHelpDesk;
CREATE USER [DOMAIN\svc-helpdesk$] FOR LOGIN [DOMAIN\svc-helpdesk$];
```

Then run `server/scripts/sql/app-permissions.sql` (after the migrations, as a database administrator). It creates the role `helpdesk_app` with read, insert and update on the app's tables (delete only on saved views), but only `SELECT` and `INSERT` on `AuditLogs`, so the app's account can never change or delete the audit trail. Add the service account to it:

```sql
ALTER ROLE helpdesk_app ADD MEMBER [DOMAIN\svc-helpdesk$];
```

Do **not** add the account to `db_datawriter` or `db_owner`: either would bypass the audit protection. A database administrator can still change anything; see the security model for how to monitor that.

The app's login gets **no** schema-change rights. Migrations are applied by an administrator. See [Deployment and rollback](deployment-and-rollback.md).

## 2. Publish

On a build machine, first build the web app into the API's `wwwroot` folder, then publish:

```bash
cd web && npm ci && npm run build && cd ..
```

```bash
dotnet publish server/src/Birchwood.HelpDesk.Api -c Release -o publish/helpdesk-<version>
```

Copy the folder to the server, for example `D:\Sites\HelpDesk\releases\<version>`. Keeping each release in its own folder makes rollback a path switch.

## 3. IIS site

1. Application pool `HelpDesk`: .NET CLR version **No Managed Code**, pipeline Integrated, identity = the service account. Turn on **Load User Profile** (needed for ASP.NET Core data protection keys).
2. Site `HelpDesk`: physical path = the release folder, HTTPS binding on 443 with the certificate, host name `helpdesk.example.internal` (placeholder).
3. Attachments folder **outside** the site, for example `D:\HelpDeskData\attachments`. Grant the app pool identity *Modify* on it, and nothing on the site folder beyond *Read & execute*.

## 4. Configuration (no secrets in files that are copied around)

Set environment variables for the app pool (IIS Manager → Configuration Editor → `system.applicationHost/applicationPools` → environmentVariables, or `appcmd`). They are stored in `applicationHost.config` on the server only.

| Variable | Example (placeholder) |
|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ConnectionStrings__HelpDesk` | `Server=sql01.example.internal;Database=BirchwoodHelpDesk;Integrated Security=true;Encrypt=true` |
| `AzureAd__TenantId` / `AzureAd__ClientId` / `AzureAd__Audience` | From [Entra ID app registration](entra-id-app-registration.md) |
| `Authorization__BootstrapAdminObjectIds__0` | Entra object id of the first IT administrator |
| `Authorization__GroupRoles__ITStaff__0`, `Authorization__GroupRoles__Administrator__0` | Entra security group object ids |
| `Attachments__StoragePath` | `D:\HelpDeskData\attachments` |
| `HelpDesk__TimeZone` | The company's time zone, for example `Central Standard Time` |
| `Spa__ClientId` | Client id of the *Birchwood Help Desk Web* registration (web app sign-in) |
| `Spa__ApiScope` | `api://<api-client-id>/access_as_user` |
| `Authorization__RoleSource` | `Combined` (default: roles from Entra groups **or** set in the app, highest wins) or `Directory` (Entra groups only; the app's role editor becomes read-only) |
| `Attachments__Scanner__Mode` | `Command` to scan each upload with a command-line scanner, `None` (default) to rely on server antivirus |
| `Attachments__Scanner__Command` | Placeholder example: `C:\Program Files\Windows Defender\MpCmdRun.exe` |
| `Attachments__Scanner__Arguments__0..n` | Placeholder example: `-Scan`, `-ScanType`, `3`, `-File`, `{file}`, `-DisableRemediation` |
| `Attachments__Scanner__Required` | `true` in production: the app refuses to start without a scanner |

The scanner is fail-closed: an upload is refused if the scanner reports a threat, times out or returns an unknown exit code. The Defender arguments above are an untested example; confirm them with IT security on the real server.

Development sign-in cannot be enabled in Production: the app refuses to start.

## 5. web.config additions

`dotnet publish` generates `web.config`. Add an upload limit slightly above the app's 10 MB limit, and remove the server banner:

```xml
<system.webServer>
  <security>
    <requestFiltering removeServerHeader="true">
      <requestLimits maxAllowedContentLength="11534336" />
    </requestFiltering>
  </security>
</system.webServer>
```

## 6. Check

- `https://helpdesk.example.internal/health` returns `{"status":"Healthy"}`.
- Signing in with a test employee account works; `/api/me` shows the expected role.
- Event Viewer and IIS logs show no startup errors. For startup failures, temporarily set `stdoutLogEnabled="true"` in `web.config`.

Related: [HTTPS and internal DNS](https-and-internal-dns.md), [Deployment and rollback](deployment-and-rollback.md), [Production readiness checklist](production-readiness-checklist.md)
