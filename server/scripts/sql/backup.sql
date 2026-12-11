-- Full, compressed, checksummed backup of the Help Desk database, then verified.
-- Run with sqlcmd:  sqlcmd -S <server> -E -C -i backup.sql -v DbName="BirchwoodHelpDesk" BackupFile="D:\Backups\HelpDesk\BirchwoodHelpDesk_FULL.bak"
-- Back up attachments separately (they are files on disk; see docs/deployment/backup-and-restore.md).
:on error exit
SET NOCOUNT ON;

BACKUP DATABASE [$(DbName)]
    TO DISK = N'$(BackupFile)'
    WITH COMPRESSION, CHECKSUM, INIT, FORMAT, STATS = 25,
         NAME = N'$(DbName) full backup';

-- Confirms the backup file is readable and its checksums are valid (does not restore anything).
RESTORE VERIFYONLY FROM DISK = N'$(BackupFile)' WITH CHECKSUM;
PRINT 'Backup completed and verified: $(BackupFile)';
