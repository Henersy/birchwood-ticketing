-- Restore the Help Desk database from a full backup.
-- To a NEW name (safe test restore):     -v TargetDb="BirchwoodHelpDesk_RestoreTest" Replace="0"
-- Over the live database (real recovery): stop the IIS app pool first, then -v TargetDb="BirchwoodHelpDesk" Replace="1"
--   sqlcmd -S <server> -E -C -i restore.sql -v BackupFile="D:\Backups\HelpDesk\BirchwoodHelpDesk_FULL.bak" TargetDb="..." DataDir="D:\SQLData" Replace="0"
:on error exit
SET NOCOUNT ON;

DECLARE @files TABLE (LogicalName nvarchar(128), PhysicalName nvarchar(260), [Type] char(1), FileGroupName nvarchar(128) NULL,
    Size numeric(20,0), MaxSize numeric(20,0), FileId bigint, CreateLSN numeric(25,0), DropLSN numeric(25,0) NULL,
    UniqueId uniqueidentifier, ReadOnlyLSN numeric(25,0) NULL, ReadWriteLSN numeric(25,0) NULL, BackupSizeInBytes bigint,
    SourceBlockSize int, FileGroupId int, LogGroupGUID uniqueidentifier NULL, DifferentialBaseLSN numeric(25,0) NULL,
    DifferentialBaseGUID uniqueidentifier NULL, IsReadOnly bit, IsPresent bit, TDEThumbprint varbinary(32) NULL, SnapshotUrl nvarchar(360) NULL);
INSERT INTO @files EXEC (N'RESTORE FILELISTONLY FROM DISK = N''$(BackupFile)''');

DECLARE @data sysname = (SELECT LogicalName FROM @files WHERE [Type] = 'D');
DECLARE @log  sysname = (SELECT LogicalName FROM @files WHERE [Type] = 'L');
DECLARE @sql nvarchar(max) = N'RESTORE DATABASE [$(TargetDb)] FROM DISK = N''$(BackupFile)'' WITH CHECKSUM, STATS = 25'
    + N', MOVE N''' + @data + N''' TO N''$(DataDir)/$(TargetDb).mdf'''
    + N', MOVE N''' + @log  + N''' TO N''$(DataDir)/$(TargetDb)_log.ldf'''
    + CASE WHEN '$(Replace)' = '1' THEN N', REPLACE' ELSE N'' END;

IF '$(Replace)' = '1' AND DB_ID(N'$(TargetDb)') IS NOT NULL
    EXEC (N'ALTER DATABASE [$(TargetDb)] SET SINGLE_USER WITH ROLLBACK IMMEDIATE');
EXEC (@sql);
EXEC (N'ALTER DATABASE [$(TargetDb)] SET MULTI_USER');

-- Basic integrity check and a quick row count so the operator can compare with expectations.
DBCC CHECKDB (N'$(TargetDb)') WITH NO_INFOMSGS;
EXEC (N'SELECT (SELECT COUNT(*) FROM [$(TargetDb)].dbo.Tickets) AS Tickets, (SELECT COUNT(*) FROM [$(TargetDb)].dbo.Users) AS Users, (SELECT COUNT(*) FROM [$(TargetDb)].dbo.AuditLogs) AS AuditEntries');
PRINT 'Restore completed: $(TargetDb)';
