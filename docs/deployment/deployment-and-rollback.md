---
title: Deployment and rollback
date: 2026-12-11
tags: [deployment, release]
---

# Deployment and rollback

## Releasing a new version

1. **Build and test**: `dotnet test server` passes, and the code is reviewed and merged to `main`.
2. **Generate the database script** on the build machine:

```bash
cd server && dotnet tool restore && dotnet ef migrations script --idempotent -p src/Birchwood.HelpDesk.Api -o migrate-<version>.sql
```

   An idempotent script can run on any older version and skips what is already applied. Have someone review it.
3. **Publish** to a new versioned folder (`D:\Sites\HelpDesk\releases\<version>`). See [IIS deployment](iis-deployment.md).
4. **Maintenance window:** tell users (P1 incidents should go by phone during the window).
5. **Back up** the database and attachments. See [Backup and restore](backup-and-restore.md).
6. **Apply the database script** with a login that has schema rights (not the app's login): `sqlcmd -S <sql-server> -E -C -d BirchwoodHelpDesk -i migrate-<version>.sql`.
7. **Switch the site**: point the IIS site's physical path at the new release folder (IIS restarts the app).
8. **Smoke test:** `/health`; sign in as a requester and as IT; open a recent ticket; submit a test ticket on the pilot location and close it.
9. Keep the previous two release folders.

## Rolling back

| Situation | Action |
|---|---|
| App problem, no database change in this release | Point the site back at the previous release folder. Takes under a minute |
| Release included additive database changes (new tables or columns) | Same as above. The old version ignores the new columns, so leave the database as it is |
| Release changed or removed data or columns | Restore the pre-deployment database backup and attachments, then point the site at the previous release. Data entered since then is lost; write it down |

Rule for developers: make migrations **additive** (add first, remove in a later release) so rolling back the app alone is enough.

Related: [IIS deployment](iis-deployment.md), [Backup and restore](backup-and-restore.md), [Production readiness checklist](production-readiness-checklist.md)
