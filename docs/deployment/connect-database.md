---
title: Connect the app to the company SQL Server
date: 2026-12-16
tags: [deployment, database, sql-server]
---

# Connect the app to the company SQL Server

The app is ready to run against an empty SQL Server database. It ships with **no** people, tickets or sample data: only the three sites (Columbus, Norcross, Kenosha), the ticket categories, the SLA defaults and the service-request types. Everyone else appears the first time they sign in with their company account.

> [!IMPORTANT]
> This needs company approval and is done by Birchwood IT on Birchwood servers. Real server names, account names and passwords never go in this repository.

## What you need

- SQL Server 2019 or later (2022 recommended), Standard or Express. Express is enough for this size (10 GB data limit).
- A login that can create a database, used once for setup.
- The account the web app will run as: ideally a group-managed service account (gMSA) on the IIS server, or a SQL login if Windows sign-in isn't possible.
- The scripts in `server/scripts/sql/` from this repository.

## Steps

1. **Create the database.** Open `create-database.sql` in SQL Server Management Studio (SSMS) and run it. It creates `BirchwoodHelpDesk` with full recovery (for point-in-time restore) and snapshot reads. The account examples at the bottom are commented out; fill in your own names there.
2. **Create the tables.** Run `schema.sql` against `BirchwoodHelpDesk`. In SSMS, open it and run it. From a command prompt:
   ```bash
   sqlcmd -S <sql-server> -d BirchwoodHelpDesk -I -b -i schema.sql
   ```
   The script is safe to run again: it skips anything already applied.
3. **Give the app its permissions.** Run `app-permissions.sql`. It creates the `helpdesk_app` role: read and write on the tables, but it cannot change or delete audit log rows or alter the schema. Then add the app's account to that role:
   ```sql
   CREATE LOGIN [DOMAIN\svc-helpdesk$] FROM WINDOWS;
   CREATE USER [DOMAIN\svc-helpdesk$] FOR LOGIN [DOMAIN\svc-helpdesk$];
   ALTER ROLE helpdesk_app ADD MEMBER [DOMAIN\svc-helpdesk$];
   ```
4. **Tell the app where the database is.** Set the connection string as an environment variable on the IIS application (see [IIS deployment](iis-deployment.md)), never in a file in the repository:

   | Variable | Example |
   |---|---|
   | `ConnectionStrings__HelpDesk` | `Server=<sql-server>;Database=BirchwoodHelpDesk;Integrated Security=true;Encrypt=true` |

   With a SQL login instead, use `User Id=...;Password=...` and keep the password only in the server's environment settings. If the server uses its own (not company-issued) certificate, add `TrustServerCertificate=true` only until a proper certificate is installed.
5. **Leave automatic migrations off.** `Database__MigrateOnStartup` stays `false` in production; the app account isn't allowed to change the schema anyway. Upgrades use the script (below).
6. **Set the first administrator.** Put the Entra object id of the first IT administrator in `Authorization__BootstrapAdminObjectIds__0`, or give them the Administrator app role in Entra. See [Entra ID app registration](entra-id-app-registration.md). Nobody becomes an administrator just by signing in first.
7. **Check it.** Browse to `https://<site>/health`. `200` means the app reached the database; `503` means it couldn't (check the server name, firewall port 1433 and the account's permissions). If the connection string is missing, the app refuses to start and says so in the Windows event log.

## Upgrading to a new version

Each new version may add migrations. Before replacing the app files:

1. Back up the database ([Backup and restore](backup-and-restore.md)).
2. Run the new version's `schema.sql` with the setup login. Only the new parts are applied.
3. Deploy the app files ([Deployment and rollback](deployment-and-rollback.md)).

Developers regenerate `schema.sql` after adding a migration:

```bash
dotnet ef migrations script --idempotent -p src/Birchwood.HelpDesk.Api -o scripts/sql/schema.sql
```

then put back the `SET` header at the top of the file (it makes the script work in `sqlcmd`). A backend test fails if a migration is missing from `schema.sql`.

## What was tested (2026-12-16, development container)

- A new database was built from `create-database.sql`, `schema.sql` (run twice) and `app-permissions.sql` with plain `sqlcmd`. Result: 3 sites, 13 request types, 0 people, 0 tickets, audit trigger in place.
- The app ran in Production mode against it with a least-privilege login in `helpdesk_app`: `/health` 200; every ticket API 401 without a sign-in; development sign-in and test accounts unavailable (404/401).
- Not tested: a real company SQL Server, Windows sign-in to SQL, or real Entra sign-in. Those need company approval.

Related: [IIS deployment](iis-deployment.md), [Database schema](../architecture/database-schema.md), [Backup and restore](backup-and-restore.md), [Production readiness checklist](production-readiness-checklist.md)
