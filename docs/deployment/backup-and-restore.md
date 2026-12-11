---
title: Backup and restore
date: 2026-12-11
tags: [deployment, backup, database]
---

# Backup and restore

The help desk has two things to protect: the **SQL Server database** and the **attachments folder**. Back them up together.

## Scripts

`server/scripts/sql/backup.sql` takes a compressed, checksummed full backup and verifies it:

```bash
sqlcmd -S <sql-server> -E -C -i server/scripts/sql/backup.sql -v DbName="BirchwoodHelpDesk" BackupFile="D:\Backups\HelpDesk\BirchwoodHelpDesk_FULL.bak"
```

`server/scripts/sql/restore.sql` restores to a new name (a safe test) or over the live database (real recovery). It then runs `DBCC CHECKDB` and prints ticket, user and audit counts:

```bash
sqlcmd -S <sql-server> -E -C -i server/scripts/sql/restore.sql -v BackupFile="D:\Backups\HelpDesk\BirchwoodHelpDesk_FULL.bak" TargetDb="BirchwoodHelpDesk_RestoreTest" DataDir="D:\SQLData" Replace="0"
```

## Recommended schedule (to agree with IT)

| What | How often | Notes |
|---|---|---|
| Full database backup | Nightly | SQL Server Agent job (Standard edition) or Windows Task Scheduler running `sqlcmd` (Express has no Agent) |
| Transaction log backups | Every 15–30 minutes | Needs the `FULL` recovery model; allows point-in-time restore |
| Attachments folder | Nightly, right after the database backup | `robocopy D:\HelpDeskData\attachments <backup-share>\attachments /MIR /R:2 /W:5` or the company's backup product |
| Off-site/immutable copy | Daily | Follow the company backup policy |
| Test restore | Monthly | Restore to `BirchwoodHelpDesk_RestoreTest`, compare counts, drop it |

Keep backups for at least the period the company requires for audit records.

## Real recovery

1. Stop the `HelpDesk` application pool, or put `app_offline.htm` in the site folder.
2. Restore the database with `Replace="1"` (and the log backups for point-in-time, if used).
3. Restore the attachments folder from the same night.
4. Start the app pool and check `/health`, sign-in and a recent ticket.
5. Write down in the IT log what was lost between the backup and the failure.

## Tested (development, 11 Dec 2026)

Against SQL Server 2022 in Docker with the development database (1 ticket, 6 users, 25 audit entries):

- Backup and `RESTORE VERIFYONLY`: passed.
- Restore to a new name: counts identical, `DBCC CHECKDB` clean.
- Dropped the live database, then restored over the original name: counts identical.
- The append-only audit trigger still blocked `UPDATE` after the restore.

Not yet tested: the Windows paths, SQL Agent scheduling, log backups and point-in-time restore, and attachment folder restore on Windows. Test these in the pilot.

Related: [Database schema](../architecture/database-schema.md), [Deployment and rollback](deployment-and-rollback.md)
