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
- The **ASP.NET Core 10 Hosting Bundle** (installs the runtime and the IIS ASP.NET Core Module). Run `iisreset` after installing.
- SQL Server 2022 (Standard, or Express if under 10 GB) on the same or a separate server.
- A certificate for the site name. See [HTTPS and internal DNS](https-and-internal-dns.md).

## 1. Database and login

Create the database `BirchwoodHelpDesk`. Run the app pool under a **group Managed Service Account** (recommended, for example `DOMAIN\svc-helpdesk$`) or a dedicated domain service account, so no SQL password exists anywhere:

```sql
CREATE LOGIN [DOMAIN\svc-helpdesk$] FROM WINDOWS;
USE BirchwoodHelpDesk;
CREATE USER [DOMAIN\svc-helpdesk$] FOR LOGIN [DOMAIN\svc-helpdesk$];
ALTER ROLE db_datareader ADD MEMBER [DOMAIN\svc-helpdesk$];
ALTER ROLE db_datawriter ADD MEMBER [DOMAIN\svc-helpdesk$];
```

The app's login gets **no** schema-change rights. Migrations are applied by an administrator. See [Deployment and rollback](deployment-and-rollback.md).

## 2. Publish

On a build machine:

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
