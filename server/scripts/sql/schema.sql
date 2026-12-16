/*
  Birchwood Help Desk database schema: every migration in one idempotent script. Safe to run on a new, empty database
  or on an older version (applied migrations are skipped). Run as the DEPLOYMENT account, never the app account.
  Generated with:  dotnet ef migrations script --idempotent -p src/Birchwood.HelpDesk.Api -o scripts/sql/schema.sql  (from server/)
  then this header is put back. Run with SQL Server Management Studio, or:  sqlcmd -I -b -d BirchwoodHelpDesk -i schema.sql
*/
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;
GO

IF OBJECT_ID(N'[__EFMigrationsHistory]') IS NULL
BEGIN
    CREATE TABLE [__EFMigrationsHistory] (
        [MigrationId] nvarchar(150) NOT NULL,
        [ProductVersion] nvarchar(32) NOT NULL,
        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
    );
END;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE SEQUENCE [TicketNumbers] AS int START WITH 10001 INCREMENT BY 1 NO CYCLE;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [AuditLogs] (
        [Id] bigint NOT NULL IDENTITY,
        [OccurredAt] datetimeoffset NOT NULL,
        [ActorUserId] int NULL,
        [ActorName] nvarchar(256) NULL,
        [Action] nvarchar(50) NOT NULL,
        [EntityType] nvarchar(100) NOT NULL,
        [EntityId] nvarchar(64) NULL,
        [Details] nvarchar(max) NULL,
        [IpAddress] nvarchar(64) NULL,
        [CorrelationId] nvarchar(64) NULL,
        CONSTRAINT [PK_AuditLogs] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Departments] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_Departments] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Locations] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [Code] nvarchar(20) NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_Locations] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Roles] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(50) NOT NULL,
        [Description] nvarchar(300) NULL,
        CONSTRAINT [PK_Roles] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [SlaPolicies] (
        [Id] int NOT NULL IDENTITY,
        [Priority] int NOT NULL,
        [Name] nvarchar(100) NOT NULL,
        [FirstResponseMinutes] int NOT NULL,
        [ResolutionMinutes] int NOT NULL,
        [WarningAtPercent] int NOT NULL,
        [EscalateIfUnassignedMinutes] int NULL,
        [EscalationContact] nvarchar(256) NULL,
        [NotifyImmediately] bit NOT NULL,
        CONSTRAINT [PK_SlaPolicies] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [TicketCategories] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [IsProductionRelated] bit NOT NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_TicketCategories] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Users] (
        [Id] int NOT NULL IDENTITY,
        [EntraObjectId] uniqueidentifier NULL,
        [Email] nvarchar(256) NOT NULL,
        [DisplayName] nvarchar(150) NOT NULL,
        [JobTitle] nvarchar(150) NULL,
        [Phone] nvarchar(50) NULL,
        [DepartmentId] int NULL,
        [LocationId] int NULL,
        [RoleId] int NOT NULL,
        [IsActive] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [LastSignInAt] datetimeoffset NULL,
        CONSTRAINT [PK_Users] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Users_Departments_DepartmentId] FOREIGN KEY ([DepartmentId]) REFERENCES [Departments] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Users_Locations_LocationId] FOREIGN KEY ([LocationId]) REFERENCES [Locations] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Users_Roles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [Roles] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Assets] (
        [Id] int NOT NULL IDENTITY,
        [ComputerName] nvarchar(64) NOT NULL,
        [AssetTag] nvarchar(50) NOT NULL,
        [SerialNumber] nvarchar(100) NULL,
        [Manufacturer] nvarchar(100) NULL,
        [Model] nvarchar(100) NULL,
        [AssignedUserId] int NULL,
        [LocationId] int NULL,
        [DepartmentId] int NULL,
        [OperatingSystem] nvarchar(100) NULL,
        [WarrantyExpiresOn] date NULL,
        [DeployedOn] date NULL,
        [Status] int NOT NULL,
        [Notes] nvarchar(2000) NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [UpdatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_Assets] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Assets_Departments_DepartmentId] FOREIGN KEY ([DepartmentId]) REFERENCES [Departments] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Assets_Locations_LocationId] FOREIGN KEY ([LocationId]) REFERENCES [Locations] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Assets_Users_AssignedUserId] FOREIGN KEY ([AssignedUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Tickets] (
        [Id] int NOT NULL IDENTITY,
        [Number] int NOT NULL DEFAULT (NEXT VALUE FOR TicketNumbers),
        [Subject] nvarchar(200) NOT NULL,
        [Description] nvarchar(max) NOT NULL,
        [CategoryId] int NOT NULL,
        [LocationId] int NOT NULL,
        [DepartmentId] int NULL,
        [ProductionLine] nvarchar(100) NULL,
        [ComputerNameOrAssetTag] nvarchar(100) NULL,
        [AssetId] int NULL,
        [ContactInfo] nvarchar(200) NULL,
        [BusinessImpact] int NOT NULL,
        [Priority] int NOT NULL,
        [Status] int NOT NULL,
        [RequesterId] int NOT NULL,
        [AssigneeId] int NULL,
        [ResolutionNotes] nvarchar(4000) NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [UpdatedAt] datetimeoffset NOT NULL,
        [FirstResponseAt] datetimeoffset NULL,
        [ResolvedAt] datetimeoffset NULL,
        [ClosedAt] datetimeoffset NULL,
        [FirstResponseDueAt] datetimeoffset NULL,
        [ResolutionDueAt] datetimeoffset NULL,
        [SlaWarningSentAt] datetimeoffset NULL,
        [EscalatedAt] datetimeoffset NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_Tickets] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Tickets_Assets_AssetId] FOREIGN KEY ([AssetId]) REFERENCES [Assets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Tickets_Departments_DepartmentId] FOREIGN KEY ([DepartmentId]) REFERENCES [Departments] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Tickets_Locations_LocationId] FOREIGN KEY ([LocationId]) REFERENCES [Locations] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Tickets_TicketCategories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [TicketCategories] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Tickets_Users_AssigneeId] FOREIGN KEY ([AssigneeId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Tickets_Users_RequesterId] FOREIGN KEY ([RequesterId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Attachments] (
        [Id] uniqueidentifier NOT NULL,
        [TicketId] int NOT NULL,
        [UploadedById] int NOT NULL,
        [OriginalFileName] nvarchar(255) NOT NULL,
        [StoredFileName] nvarchar(64) NOT NULL,
        [ContentType] nvarchar(100) NOT NULL,
        [SizeBytes] bigint NOT NULL,
        [Sha256] nvarchar(64) NOT NULL,
        [IsInternal] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_Attachments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Attachments_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Attachments_Users_UploadedById] FOREIGN KEY ([UploadedById]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [Notifications] (
        [Id] bigint NOT NULL IDENTITY,
        [Event] int NOT NULL,
        [Channel] int NOT NULL,
        [RecipientUserId] int NULL,
        [RecipientAddress] nvarchar(256) NULL,
        [TicketId] int NULL,
        [Subject] nvarchar(300) NOT NULL,
        [Body] nvarchar(4000) NOT NULL,
        [Status] int NOT NULL,
        [Attempts] int NOT NULL,
        [LastError] nvarchar(1000) NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [SentAt] datetimeoffset NULL,
        CONSTRAINT [PK_Notifications] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Notifications_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Notifications_Users_RecipientUserId] FOREIGN KEY ([RecipientUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [TicketActivities] (
        [Id] bigint NOT NULL IDENTITY,
        [TicketId] int NOT NULL,
        [ActorId] int NULL,
        [Type] int NOT NULL,
        [Description] nvarchar(500) NOT NULL,
        [OldValue] nvarchar(200) NULL,
        [NewValue] nvarchar(200) NULL,
        [IsInternal] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketActivities] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_TicketActivities_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketActivities_Users_ActorId] FOREIGN KEY ([ActorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE TABLE [TicketComments] (
        [Id] int NOT NULL IDENTITY,
        [TicketId] int NOT NULL,
        [AuthorId] int NOT NULL,
        [Body] nvarchar(max) NOT NULL,
        [IsInternal] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketComments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_TicketComments_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketComments_Users_AuthorId] FOREIGN KEY ([AuthorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'Description', N'Name') AND [object_id] = OBJECT_ID(N'[Roles]'))
        SET IDENTITY_INSERT [Roles] ON;
    EXEC(N'INSERT INTO [Roles] ([Id], [Description], [Name])
    VALUES (1, N''Submit tickets, view own tickets, upload screenshots, reply to IT.'', N''Requester''),
    (2, N''View and work all tickets, assign, internal notes, resolve, view assets.'', N''IT Staff''),
    (3, N''All IT Staff permissions plus users, roles, reference data, SLA, audit and reports.'', N''Administrator'')');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'Description', N'Name') AND [object_id] = OBJECT_ID(N'[Roles]'))
        SET IDENTITY_INSERT [Roles] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'EscalateIfUnassignedMinutes', N'EscalationContact', N'FirstResponseMinutes', N'Name', N'NotifyImmediately', N'Priority', N'ResolutionMinutes', N'WarningAtPercent') AND [object_id] = OBJECT_ID(N'[SlaPolicies]'))
        SET IDENTITY_INSERT [SlaPolicies] ON;
    EXEC(N'INSERT INTO [SlaPolicies] ([Id], [EscalateIfUnassignedMinutes], [EscalationContact], [FirstResponseMinutes], [Name], [NotifyImmediately], [Priority], [ResolutionMinutes], [WarningAtPercent])
    VALUES (1, 10, NULL, 15, N''P1 Critical: production/shipping stopped or site-wide outage'', CAST(1 AS bit), 1, 240, 50),
    (2, 60, NULL, 60, N''P2 High: significant disruption or multiple employees'', CAST(0 AS bit), 2, 480, 75),
    (3, NULL, NULL, 240, N''P3 Medium: individual employee issue'', CAST(0 AS bit), 3, 4320, 80),
    (4, NULL, NULL, 1440, N''P4 Low: general or non-urgent request'', CAST(0 AS bit), 4, 14400, 80)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'EscalateIfUnassignedMinutes', N'EscalationContact', N'FirstResponseMinutes', N'Name', N'NotifyImmediately', N'Priority', N'ResolutionMinutes', N'WarningAtPercent') AND [object_id] = OBJECT_ID(N'[SlaPolicies]'))
        SET IDENTITY_INSERT [SlaPolicies] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'IsActive', N'IsProductionRelated', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[TicketCategories]'))
        SET IDENTITY_INSERT [TicketCategories] ON;
    EXEC(N'INSERT INTO [TicketCategories] ([Id], [IsActive], [IsProductionRelated], [Name], [SortOrder])
    VALUES (1, CAST(1 AS bit), CAST(0 AS bit), N''Computer / Laptop'', 10),
    (2, CAST(1 AS bit), CAST(1 AS bit), N''Printer / Label Printer'', 20),
    (3, CAST(1 AS bit), CAST(1 AS bit), N''Barcode Scanner'', 30),
    (4, CAST(1 AS bit), CAST(1 AS bit), N''Production Systems'', 40),
    (5, CAST(1 AS bit), CAST(0 AS bit), N''Microsoft 365'', 50),
    (6, CAST(1 AS bit), CAST(0 AS bit), N''Active Directory / Account Access'', 60),
    (7, CAST(1 AS bit), CAST(0 AS bit), N''Network / Wi-Fi'', 70),
    (8, CAST(1 AS bit), CAST(0 AS bit), N''Security Cameras'', 80),
    (9, CAST(1 AS bit), CAST(0 AS bit), N''ERP Systems'', 90),
    (10, CAST(1 AS bit), CAST(0 AS bit), N''Mobile Devices'', 100),
    (11, CAST(1 AS bit), CAST(0 AS bit), N''Hardware Requests'', 110),
    (12, CAST(1 AS bit), CAST(0 AS bit), N''Software Requests'', 120),
    (13, CAST(1 AS bit), CAST(0 AS bit), N''Other'', 130)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'IsActive', N'IsProductionRelated', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[TicketCategories]'))
        SET IDENTITY_INSERT [TicketCategories] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Assets_AssetTag] ON [Assets] ([AssetTag]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Assets_AssignedUserId] ON [Assets] ([AssignedUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Assets_ComputerName] ON [Assets] ([ComputerName]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Assets_DepartmentId] ON [Assets] ([DepartmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Assets_LocationId] ON [Assets] ([LocationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Assets_SerialNumber] ON [Assets] ([SerialNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Attachments_TicketId] ON [Attachments] ([TicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Attachments_UploadedById] ON [Attachments] ([UploadedById]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_ActorUserId] ON [AuditLogs] ([ActorUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_EntityType_EntityId] ON [AuditLogs] ([EntityType], [EntityId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_OccurredAt] ON [AuditLogs] ([OccurredAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Departments_Name] ON [Departments] ([Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Locations_Name] ON [Locations] ([Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Notifications_RecipientUserId] ON [Notifications] ([RecipientUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Notifications_Status_CreatedAt] ON [Notifications] ([Status], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Notifications_TicketId] ON [Notifications] ([TicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Roles_Name] ON [Roles] ([Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SlaPolicies_Priority] ON [SlaPolicies] ([Priority]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_TicketActivities_ActorId] ON [TicketActivities] ([ActorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_TicketActivities_TicketId_CreatedAt] ON [TicketActivities] ([TicketId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_TicketCategories_Name] ON [TicketCategories] ([Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_TicketComments_AuthorId] ON [TicketComments] ([AuthorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_TicketComments_TicketId_CreatedAt] ON [TicketComments] ([TicketId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_AssetId] ON [Tickets] ([AssetId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_AssigneeId] ON [Tickets] ([AssigneeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_CategoryId] ON [Tickets] ([CategoryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_CreatedAt] ON [Tickets] ([CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_DepartmentId] ON [Tickets] ([DepartmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_LocationId] ON [Tickets] ([LocationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Tickets_Number] ON [Tickets] ([Number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_RequesterId] ON [Tickets] ([RequesterId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_Status_AssigneeId] ON [Tickets] ([Status], [AssigneeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Tickets_UpdatedAt] ON [Tickets] ([UpdatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Users_DepartmentId] ON [Users] ([DepartmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Users_Email] ON [Users] ([Email]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_Users_EntraObjectId] ON [Users] ([EntraObjectId]) WHERE [EntraObjectId] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Users_LocationId] ON [Users] ([LocationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    CREATE INDEX [IX_Users_RoleId] ON [Users] ([RoleId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185540_InitialSchema'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261211185540_InitialSchema', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185617_AuditLogAppendOnly'
)
BEGIN

    EXEC(N'CREATE TRIGGER [dbo].[TR_AuditLogs_AppendOnly] ON [dbo].[AuditLogs]
    INSTEAD OF UPDATE, DELETE
    AS
    BEGIN
        SET NOCOUNT ON;
        THROW 50001, ''AuditLogs is append-only. Entries cannot be changed or deleted.'', 1;
    END');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211185617_AuditLogAppendOnly'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261211185617_AuditLogAppendOnly', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    ALTER TABLE [Users] ADD [DirectoryRole] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    ALTER TABLE [Attachments] ADD [ScanDetail] nvarchar(200) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    ALTER TABLE [Attachments] ADD [ScanStatus] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    ALTER TABLE [Attachments] ADD [ScannedAt] datetimeoffset NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    CREATE TABLE [ImpactPriorityRules] (
        [Impact] int NOT NULL,
        [Label] nvarchar(150) NOT NULL,
        [Priority] int NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_ImpactPriorityRules] PRIMARY KEY ([Impact])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    CREATE TABLE [SavedViews] (
        [Id] int NOT NULL IDENTITY,
        [OwnerId] int NOT NULL,
        [Name] nvarchar(80) NOT NULL,
        [Query] nvarchar(1000) NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_SavedViews] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SavedViews_Users_OwnerId] FOREIGN KEY ([OwnerId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Impact', N'Label', N'Priority', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ImpactPriorityRules]'))
        SET IDENTITY_INSERT [ImpactPriorityRules] ON;
    EXEC(N'INSERT INTO [ImpactPriorityRules] ([Impact], [Label], [Priority], [SortOrder])
    VALUES (1, N''Production or shipping is stopped'', 1, 10),
    (2, N''Major outage affecting a whole site'', 1, 20),
    (3, N''Several people or a whole area can''''t work normally'', 2, 30),
    (4, N''Only me (or one person) is affected'', 3, 40),
    (5, N''General request or question, not urgent'', 4, 50)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Impact', N'Label', N'Priority', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ImpactPriorityRules]'))
        SET IDENTITY_INSERT [ImpactPriorityRules] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SavedViews_OwnerId_Name] ON [SavedViews] ([OwnerId], [Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211194237_Phase2SecurityAndWorkspace'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261211194237_Phase2SecurityAndWorkspace', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE SEQUENCE [IncidentNumbers] AS int START WITH 1001 INCREMENT BY 1 NO CYCLE;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Users] ADD [Availability] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Users] ADD [AvailabilityUpdatedAt] datetimeoffset NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Users] ADD [ManagerId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [ApprovalState] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [CreatedById] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [EscalationLevel] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [IncidentId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [MergedIntoTicketId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [ParentTicketId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [PublicUpdatedAt] datetimeoffset NOT NULL DEFAULT '0001-01-01T00:00:00.0000000+00:00';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    EXEC(N'UPDATE Tickets SET PublicUpdatedAt = UpdatedAt');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [RequestDataJson] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [RequestTypeId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD [SlaPausedAt] datetimeoffset NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [SlaPolicies] ADD [CalendarMode] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [SlaPolicies] ADD [PauseWhilePendingApproval] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [SlaPolicies] ADD [PauseWhileWaitingOnRequester] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [SavedViews] ADD [IsShared] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Locations] ADD [BusinessHoursScheduleId] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [AppSettings] (
        [Key] nvarchar(100) NOT NULL,
        [Value] nvarchar(1000) NOT NULL,
        CONSTRAINT [PK_AppSettings] PRIMARY KEY ([Key])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [BusinessHoursSchedules] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [TimeZone] nvarchar(64) NOT NULL,
        [IsDefault] bit NOT NULL,
        CONSTRAINT [PK_BusinessHoursSchedules] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [EscalationRules] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [Priority] int NULL,
        [Trigger] int NOT NULL,
        [Threshold] int NOT NULL,
        [NotifyContact] nvarchar(256) NULL,
        [NotifyAssignee] bit NOT NULL,
        [IsActive] bit NOT NULL,
        CONSTRAINT [PK_EscalationRules] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [FavoriteTickets] (
        [UserId] int NOT NULL,
        [TicketId] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_FavoriteTickets] PRIMARY KEY ([UserId], [TicketId]),
        CONSTRAINT [FK_FavoriteTickets_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [Incidents] (
        [Id] int NOT NULL IDENTITY,
        [Number] int NOT NULL DEFAULT (NEXT VALUE FOR IncidentNumbers),
        [Title] nvarchar(200) NOT NULL,
        [Description] nvarchar(max) NOT NULL,
        [Status] int NOT NULL,
        [IsMajor] bit NOT NULL,
        [Priority] int NOT NULL,
        [CategoryId] int NULL,
        [OwnerId] int NULL,
        [BusinessImpact] nvarchar(2000) NULL,
        [AffectedProductionLines] nvarchar(500) NULL,
        [StartedAt] datetimeoffset NOT NULL,
        [EstimatedRestorationAt] datetimeoffset NULL,
        [ResolvedAt] datetimeoffset NULL,
        [RootCause] nvarchar(4000) NULL,
        [ResolutionSummary] nvarchar(4000) NULL,
        [PostIncidentReview] nvarchar(max) NULL,
        [ReviewCompletedAt] datetimeoffset NULL,
        [CreatedById] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [UpdatedAt] datetimeoffset NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_Incidents] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Incidents_TicketCategories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [TicketCategories] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Incidents_Users_OwnerId] FOREIGN KEY ([OwnerId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [RecentTickets] (
        [UserId] int NOT NULL,
        [TicketId] int NOT NULL,
        [ViewedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_RecentTickets] PRIMARY KEY ([UserId], [TicketId]),
        CONSTRAINT [FK_RecentTickets_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [ReplyTemplates] (
        [Id] int NOT NULL IDENTITY,
        [OwnerId] int NULL,
        [Name] nvarchar(100) NOT NULL,
        [Body] nvarchar(4000) NOT NULL,
        [IsInternal] bit NOT NULL,
        [UseCount] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_ReplyTemplates] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ReplyTemplates_Users_OwnerId] FOREIGN KEY ([OwnerId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [ServiceRequestTypes] (
        [Id] int NOT NULL IDENTITY,
        [Key] nvarchar(50) NOT NULL,
        [Name] nvarchar(100) NOT NULL,
        [Description] nvarchar(500) NOT NULL,
        [Icon] nvarchar(40) NULL,
        [CategoryId] int NOT NULL,
        [DefaultImpact] int NOT NULL,
        [FieldsJson] nvarchar(max) NOT NULL,
        [FulfilmentNote] nvarchar(1000) NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_ServiceRequestTypes] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ServiceRequestTypes_TicketCategories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [TicketCategories] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [SlaEvents] (
        [Id] bigint NOT NULL IDENTITY,
        [TicketId] int NOT NULL,
        [Kind] int NOT NULL,
        [Target] int NULL,
        [EscalationRuleId] int NULL,
        [Detail] nvarchar(300) NULL,
        [OccurredAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_SlaEvents] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SlaEvents_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [Tags] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(40) NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_Tags] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TechnicianSkills] (
        [UserId] int NOT NULL,
        [CategoryId] int NOT NULL,
        CONSTRAINT [PK_TechnicianSkills] PRIMARY KEY ([UserId], [CategoryId]),
        CONSTRAINT [FK_TechnicianSkills_TicketCategories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [TicketCategories] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TechnicianSkills_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TicketApprovals] (
        [Id] int NOT NULL IDENTITY,
        [TicketId] int NOT NULL,
        [StageOrder] int NOT NULL,
        [StageName] nvarchar(100) NOT NULL,
        [ApproverId] int NOT NULL,
        [Decision] int NOT NULL,
        [Comment] nvarchar(2000) NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [DecidedAt] datetimeoffset NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_TicketApprovals] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_TicketApprovals_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketApprovals_Users_ApproverId] FOREIGN KEY ([ApproverId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TicketLinks] (
        [Id] int NOT NULL IDENTITY,
        [TicketId] int NOT NULL,
        [RelatedTicketId] int NOT NULL,
        [CreatedById] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketLinks] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_TicketLinks_Tickets_RelatedTicketId] FOREIGN KEY ([RelatedTicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketLinks_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TicketTemplates] (
        [Id] int NOT NULL IDENTITY,
        [Name] nvarchar(100) NOT NULL,
        [Subject] nvarchar(200) NOT NULL,
        [Description] nvarchar(max) NOT NULL,
        [CategoryId] int NULL,
        [BusinessImpact] int NULL,
        [Priority] int NULL,
        [Tags] nvarchar(300) NULL,
        [IsActive] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketTemplates] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_TicketTemplates_TicketCategories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [TicketCategories] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TicketWatchers] (
        [TicketId] int NOT NULL,
        [UserId] int NOT NULL,
        [AddedById] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketWatchers] PRIMARY KEY ([TicketId], [UserId]),
        CONSTRAINT [FK_TicketWatchers_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketWatchers_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [UserNotifications] (
        [Id] bigint NOT NULL IDENTITY,
        [UserId] int NOT NULL,
        [Kind] int NOT NULL,
        [Title] nvarchar(200) NOT NULL,
        [Body] nvarchar(500) NULL,
        [Link] nvarchar(200) NULL,
        [TicketId] int NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        [ReadAt] datetimeoffset NULL,
        CONSTRAINT [PK_UserNotifications] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_UserNotifications_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [BusinessHoursDays] (
        [Id] int NOT NULL IDENTITY,
        [ScheduleId] int NOT NULL,
        [DayOfWeek] int NOT NULL,
        [StartMinute] int NOT NULL,
        [EndMinute] int NOT NULL,
        CONSTRAINT [PK_BusinessHoursDays] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_BusinessHoursDays_BusinessHoursSchedules_ScheduleId] FOREIGN KEY ([ScheduleId]) REFERENCES [BusinessHoursSchedules] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [Holidays] (
        [Id] int NOT NULL IDENTITY,
        [ScheduleId] int NOT NULL,
        [Date] date NOT NULL,
        [Name] nvarchar(100) NOT NULL,
        CONSTRAINT [PK_Holidays] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Holidays_BusinessHoursSchedules_ScheduleId] FOREIGN KEY ([ScheduleId]) REFERENCES [BusinessHoursSchedules] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [IncidentLocations] (
        [IncidentId] int NOT NULL,
        [LocationId] int NOT NULL,
        CONSTRAINT [PK_IncidentLocations] PRIMARY KEY ([IncidentId], [LocationId]),
        CONSTRAINT [FK_IncidentLocations_Incidents_IncidentId] FOREIGN KEY ([IncidentId]) REFERENCES [Incidents] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_IncidentLocations_Locations_LocationId] FOREIGN KEY ([LocationId]) REFERENCES [Locations] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [IncidentUpdates] (
        [Id] bigint NOT NULL IDENTITY,
        [IncidentId] int NOT NULL,
        [AuthorId] int NULL,
        [Kind] int NOT NULL,
        [Body] nvarchar(4000) NOT NULL,
        [IsPublic] bit NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_IncidentUpdates] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_IncidentUpdates_Incidents_IncidentId] FOREIGN KEY ([IncidentId]) REFERENCES [Incidents] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_IncidentUpdates_Users_AuthorId] FOREIGN KEY ([AuthorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [ApprovalStageDefinitions] (
        [Id] int NOT NULL IDENTITY,
        [RequestTypeId] int NOT NULL,
        [StageOrder] int NOT NULL,
        [Name] nvarchar(100) NOT NULL,
        [ApproverKind] int NOT NULL,
        [ApproverUserId] int NULL,
        CONSTRAINT [PK_ApprovalStageDefinitions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ApprovalStageDefinitions_ServiceRequestTypes_RequestTypeId] FOREIGN KEY ([RequestTypeId]) REFERENCES [ServiceRequestTypes] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_ApprovalStageDefinitions_Users_ApproverUserId] FOREIGN KEY ([ApproverUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE TABLE [TicketTags] (
        [TicketId] int NOT NULL,
        [TagId] int NOT NULL,
        [CreatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_TicketTags] PRIMARY KEY ([TicketId], [TagId]),
        CONSTRAINT [FK_TicketTags_Tags_TagId] FOREIGN KEY ([TagId]) REFERENCES [Tags] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_TicketTags_Tickets_TicketId] FOREIGN KEY ([TicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Key', N'Value') AND [object_id] = OBJECT_ID(N'[AppSettings]'))
        SET IDENTITY_INSERT [AppSettings] ON;
    EXEC(N'INSERT INTO [AppSettings] ([Key], [Value])
    VALUES (N''Assignment.AutoAssign'', N''false'')');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Key', N'Value') AND [object_id] = OBJECT_ID(N'[AppSettings]'))
        SET IDENTITY_INSERT [AppSettings] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'IsDefault', N'Name', N'TimeZone') AND [object_id] = OBJECT_ID(N'[BusinessHoursSchedules]'))
        SET IDENTITY_INSERT [BusinessHoursSchedules] ON;
    EXEC(N'INSERT INTO [BusinessHoursSchedules] ([Id], [IsDefault], [Name], [TimeZone])
    VALUES (1, CAST(1 AS bit), N''Standard office hours (demonstration default)'', N''America/Chicago'')');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'IsDefault', N'Name', N'TimeZone') AND [object_id] = OBJECT_ID(N'[BusinessHoursSchedules]'))
        SET IDENTITY_INSERT [BusinessHoursSchedules] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'CategoryId', N'DefaultImpact', N'Description', N'FieldsJson', N'FulfilmentNote', N'Icon', N'IsActive', N'Key', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ServiceRequestTypes]'))
        SET IDENTITY_INSERT [ServiceRequestTypes] ON;
    EXEC(N'INSERT INTO [ServiceRequestTypes] ([Id], [CategoryId], [DefaultImpact], [Description], [FieldsJson], [FulfilmentNote], [Icon], [IsActive], [Key], [Name], [SortOrder])
    VALUES (1, 6, 4, N''Locked out or forgot your password. IT will verify who you are before resetting it.'', N''[{"key":"account","label":"Which account?","type":"select","required":true,"options":["Windows / computer sign-in","Microsoft 365 email","ERP","Other"]},{"key":"callback","label":"Phone number IT can call you back on","type":"text","required":true,"help":"IT confirms your identity by phone. Never put a password in a ticket."}]'', N''IT verifies your identity by phone before helping. Never send a password in a ticket.'', N''key-round'', CAST(1 AS bit), N''password-reset'', N''Password reset help'', 10),
    (2, 6, 5, N''Accounts, computer and access for someone starting at Birchwood.'', N''[{"key":"employeeName","label":"New employee\u0027s full name","type":"text","required":true},{"key":"startDate","label":"Start date","type":"date","required":true},{"key":"jobTitle","label":"Job title","type":"text","required":true},{"key":"needsComputer","label":"Needs a computer","type":"checkbox","required":false},{"key":"needsEmail","label":"Needs a Microsoft 365 mailbox","type":"checkbox","required":false},{"key":"systems","label":"Systems and shared folders they need","type":"textarea","required":false}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''user-plus'', CAST(1 AS bit), N''new-employee'', N''New employee setup'', 20),
    (3, 6, 5, N''Someone is leaving: plan account removal and equipment return.'', N''[{"key":"employeeName","label":"Employee\u0027s full name","type":"text","required":true},{"key":"lastDay","label":"Last working day","type":"date","required":true},{"key":"mailbox","label":"What should happen to their email?","type":"select","required":true,"options":["Forward to their manager","Keep for 30 days, then remove","Ask HR"]},{"key":"equipment","label":"Equipment to collect","type":"textarea","required":false}]'', N''IT disables accounts and collects equipment by hand on the agreed date. Nothing is changed automatically.'', N''user-minus'', CAST(1 AS bit), N''offboarding'', N''Employee offboarding'', 30),
    (4, 1, 4, N''Your computer is old, broken or too slow for your work.'', N''[{"key":"assetTag","label":"Current computer name or asset tag","type":"text","required":true},{"key":"reason","label":"Why does it need replacing?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''monitor'', CAST(1 AS bit), N''computer-replacement'', N''Computer replacement'', 40),
    (5, 12, 5, N''Install an approved program on your computer.'', N''[{"key":"software","label":"Software name and version","type":"text","required":true},{"key":"computer","label":"Computer name or asset tag","type":"text","required":true},{"key":"reason","label":"What do you need it for?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''package'', CAST(1 AS bit), N''software-install'', N''Software installation'', 50),
    (6, 11, 5, N''Monitor, keyboard, headset, label printer or other equipment.'', N''[{"key":"item","label":"What do you need?","type":"text","required":true},{"key":"quantity","label":"How many?","type":"text","required":false},{"key":"reason","label":"Why?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''hard-drive'', CAST(1 AS bit), N''hardware-request'', N''Hardware request'', 60),
    (7, 2, 4, N''Connect your computer to an office or label printer.'', N''[{"key":"printer","label":"Printer name or location","type":"text","required":true},{"key":"computer","label":"Your computer name or asset tag","type":"text","required":false}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''printer'', CAST(1 AS bit), N''printer-setup'', N''Printer setup'', 70),
    (8, 6, 5, N''Get access to a department''''s shared folder.'', N''[{"key":"folder","label":"Folder path or name","type":"text","required":true},{"key":"access","label":"Access needed","type":"select","required":true,"options":["Read only","Read and change"]},{"key":"reason","label":"Why do you need it?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''folder-lock'', CAST(1 AS bit), N''shared-folder'', N''Shared folder access'', 80),
    (9, 5, 5, N''Teams, SharePoint, a shared mailbox or another Microsoft 365 app.'', N''[{"key":"service","label":"What do you need access to?","type":"text","required":true},{"key":"reason","label":"Why?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''mail'', CAST(1 AS bit), N''m365-access'', N''Microsoft 365 access'', 90),
    (10, 5, 5, N''Join or leave an email distribution list.'', N''[{"key":"group","label":"Distribution list name","type":"text","required":true},{"key":"action","label":"Join or leave?","type":"select","required":true,"options":["Join","Leave"]}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''users'', CAST(1 AS bit), N''distribution-group'', N''Distribution list membership'', 100),
    (11, 7, 5, N''Wi-Fi, VPN or a network port for a device.'', N''[{"key":"accessType","label":"Type of access","type":"select","required":true,"options":["Wi-Fi","VPN (remote access)","Network port for a device"]},{"key":"device","label":"Device name or asset tag","type":"text","required":false},{"key":"reason","label":"Why do you need it?","type":"textarea","required":true}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''wifi'', CAST(1 AS bit), N''network-access'', N''Network access'', 110),
    (12, 10, 5, N''Set up a company phone, tablet or handheld scanner.'', N''[{"key":"device","label":"Device type","type":"select","required":true,"options":["Company phone","Tablet","Handheld scanner"]},{"key":"apps","label":"Apps or email needed","type":"textarea","required":false}]'', N''IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.'', N''smartphone'', CAST(1 AS bit), N''mobile-device'', N''Mobile device setup'', 120)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'CategoryId', N'DefaultImpact', N'Description', N'FieldsJson', N'FulfilmentNote', N'Icon', N'IsActive', N'Key', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ServiceRequestTypes]'))
        SET IDENTITY_INSERT [ServiceRequestTypes] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    EXEC(N'UPDATE [SlaPolicies] SET [CalendarMode] = 0, [PauseWhilePendingApproval] = CAST(1 AS bit), [PauseWhileWaitingOnRequester] = CAST(0 AS bit)
    WHERE [Id] = 1;
    SELECT @@ROWCOUNT');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    EXEC(N'UPDATE [SlaPolicies] SET [CalendarMode] = 0, [PauseWhilePendingApproval] = CAST(1 AS bit), [PauseWhileWaitingOnRequester] = CAST(0 AS bit)
    WHERE [Id] = 2;
    SELECT @@ROWCOUNT');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    EXEC(N'UPDATE [SlaPolicies] SET [CalendarMode] = 0, [PauseWhilePendingApproval] = CAST(1 AS bit), [PauseWhileWaitingOnRequester] = CAST(0 AS bit)
    WHERE [Id] = 3;
    SELECT @@ROWCOUNT');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    EXEC(N'UPDATE [SlaPolicies] SET [CalendarMode] = 0, [PauseWhilePendingApproval] = CAST(1 AS bit), [PauseWhileWaitingOnRequester] = CAST(0 AS bit)
    WHERE [Id] = 4;
    SELECT @@ROWCOUNT');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'ApproverKind', N'ApproverUserId', N'Name', N'RequestTypeId', N'StageOrder') AND [object_id] = OBJECT_ID(N'[ApprovalStageDefinitions]'))
        SET IDENTITY_INSERT [ApprovalStageDefinitions] ON;
    EXEC(N'INSERT INTO [ApprovalStageDefinitions] ([Id], [ApproverKind], [ApproverUserId], [Name], [RequestTypeId], [StageOrder])
    VALUES (1, 1, NULL, N''Manager approval'', 2, 1),
    (2, 3, NULL, N''IT approval'', 2, 2),
    (3, 1, NULL, N''Manager approval'', 3, 1),
    (4, 3, NULL, N''IT approval'', 3, 2),
    (5, 1, NULL, N''Manager approval'', 4, 1),
    (6, 1, NULL, N''Manager approval'', 5, 1),
    (7, 1, NULL, N''Manager approval'', 6, 1),
    (8, 1, NULL, N''Manager approval'', 8, 1),
    (9, 3, NULL, N''Data owner / IT approval'', 8, 2),
    (10, 1, NULL, N''Manager approval'', 9, 1),
    (11, 1, NULL, N''Manager approval'', 10, 1),
    (12, 1, NULL, N''Manager approval'', 11, 1),
    (13, 3, NULL, N''IT security approval'', 11, 2),
    (14, 1, NULL, N''Manager approval'', 12, 1)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'ApproverKind', N'ApproverUserId', N'Name', N'RequestTypeId', N'StageOrder') AND [object_id] = OBJECT_ID(N'[ApprovalStageDefinitions]'))
        SET IDENTITY_INSERT [ApprovalStageDefinitions] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'DayOfWeek', N'EndMinute', N'ScheduleId', N'StartMinute') AND [object_id] = OBJECT_ID(N'[BusinessHoursDays]'))
        SET IDENTITY_INSERT [BusinessHoursDays] ON;
    EXEC(N'INSERT INTO [BusinessHoursDays] ([Id], [DayOfWeek], [EndMinute], [ScheduleId], [StartMinute])
    VALUES (1, 1, 1020, 1, 420),
    (2, 2, 1020, 1, 420),
    (3, 3, 1020, 1, 420),
    (4, 4, 1020, 1, 420),
    (5, 5, 1020, 1, 420)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'DayOfWeek', N'EndMinute', N'ScheduleId', N'StartMinute') AND [object_id] = OBJECT_ID(N'[BusinessHoursDays]'))
        SET IDENTITY_INSERT [BusinessHoursDays] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Users_ManagerId] ON [Users] ([ManagerId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Tickets_IncidentId] ON [Tickets] ([IncidentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Tickets_MergedIntoTicketId] ON [Tickets] ([MergedIntoTicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Tickets_ParentTicketId] ON [Tickets] ([ParentTicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Tickets_PublicUpdatedAt] ON [Tickets] ([PublicUpdatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Tickets_RequestTypeId] ON [Tickets] ([RequestTypeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Locations_BusinessHoursScheduleId] ON [Locations] ([BusinessHoursScheduleId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_ApprovalStageDefinitions_ApproverUserId] ON [ApprovalStageDefinitions] ([ApproverUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_ApprovalStageDefinitions_RequestTypeId_StageOrder] ON [ApprovalStageDefinitions] ([RequestTypeId], [StageOrder]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_BusinessHoursDays_ScheduleId_DayOfWeek] ON [BusinessHoursDays] ([ScheduleId], [DayOfWeek]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_FavoriteTickets_TicketId] ON [FavoriteTickets] ([TicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Holidays_ScheduleId_Date] ON [Holidays] ([ScheduleId], [Date]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_IncidentLocations_LocationId] ON [IncidentLocations] ([LocationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Incidents_CategoryId] ON [Incidents] ([CategoryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Incidents_Number] ON [Incidents] ([Number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Incidents_OwnerId] ON [Incidents] ([OwnerId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_Incidents_Status] ON [Incidents] ([Status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_IncidentUpdates_AuthorId] ON [IncidentUpdates] ([AuthorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_IncidentUpdates_IncidentId_CreatedAt] ON [IncidentUpdates] ([IncidentId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_RecentTickets_TicketId] ON [RecentTickets] ([TicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_RecentTickets_UserId_ViewedAt] ON [RecentTickets] ([UserId], [ViewedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_ReplyTemplates_OwnerId] ON [ReplyTemplates] ([OwnerId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_ServiceRequestTypes_CategoryId] ON [ServiceRequestTypes] ([CategoryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE UNIQUE INDEX [IX_ServiceRequestTypes_Key] ON [ServiceRequestTypes] ([Key]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_SlaEvents_OccurredAt] ON [SlaEvents] ([OccurredAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_SlaEvents_TicketId_Kind] ON [SlaEvents] ([TicketId], [Kind]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Tags_Name] ON [Tags] ([Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TechnicianSkills_CategoryId] ON [TechnicianSkills] ([CategoryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketApprovals_ApproverId_Decision] ON [TicketApprovals] ([ApproverId], [Decision]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketApprovals_TicketId_StageOrder] ON [TicketApprovals] ([TicketId], [StageOrder]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketLinks_RelatedTicketId] ON [TicketLinks] ([RelatedTicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE UNIQUE INDEX [IX_TicketLinks_TicketId_RelatedTicketId] ON [TicketLinks] ([TicketId], [RelatedTicketId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketTags_TagId] ON [TicketTags] ([TagId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketTemplates_CategoryId] ON [TicketTemplates] ([CategoryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_TicketWatchers_UserId] ON [TicketWatchers] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    CREATE INDEX [IX_UserNotifications_UserId_ReadAt_Id] ON [UserNotifications] ([UserId], [ReadAt], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Locations] ADD CONSTRAINT [FK_Locations_BusinessHoursSchedules_BusinessHoursScheduleId] FOREIGN KEY ([BusinessHoursScheduleId]) REFERENCES [BusinessHoursSchedules] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD CONSTRAINT [FK_Tickets_Incidents_IncidentId] FOREIGN KEY ([IncidentId]) REFERENCES [Incidents] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD CONSTRAINT [FK_Tickets_ServiceRequestTypes_RequestTypeId] FOREIGN KEY ([RequestTypeId]) REFERENCES [ServiceRequestTypes] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD CONSTRAINT [FK_Tickets_Tickets_MergedIntoTicketId] FOREIGN KEY ([MergedIntoTicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Tickets] ADD CONSTRAINT [FK_Tickets_Tickets_ParentTicketId] FOREIGN KEY ([ParentTicketId]) REFERENCES [Tickets] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    ALTER TABLE [Users] ADD CONSTRAINT [FK_Users_Users_ManagerId] FOREIGN KEY ([ManagerId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211205807_Phase3TicketManagement'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261211205807_Phase3TicketManagement', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216160941_ItPersonnelChangeForm'
)
BEGIN
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'CategoryId', N'DefaultImpact', N'Description', N'FieldsJson', N'FulfilmentNote', N'Icon', N'IsActive', N'Key', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ServiceRequestTypes]'))
        SET IDENTITY_INSERT [ServiceRequestTypes] ON;
    EXEC(N'INSERT INTO [ServiceRequestTypes] ([Id], [CategoryId], [DefaultImpact], [Description], [FieldsJson], [FulfilmentNote], [Icon], [IsActive], [Key], [Name], [SortOrder])
    VALUES (13, 6, 5, N''New hire, position change, location change or termination. Fill in the form, or attach a scan or photo of the signed paper form.'', N''[{"key":"changeType","label":"Type of change","type":"select","required":true,"options":["New hire","Position change","Location change","Termination"]},{"key":"effectiveDate","label":"Effective date of change","type":"date","required":true},{"key":"employeeName","label":"Employee name","type":"text","required":true},{"key":"department","label":"Department / position","type":"text","required":false},{"key":"division","label":"Division / location","type":"select","required":false,"options":["Columbus","Norcross","Kenosha"]},{"key":"terminationDate","label":"Termination: access ends on","type":"date","required":false,"help":"Terminations only."},{"key":"copyFrom","label":"Existing or past employee to duplicate","type":"text","required":false,"help":"New hire or position change only. Name, and their department and location if different."},{"key":"computer","label":"Computer needs","type":"select","required":false,"options":["Existing computer","New desktop","New laptop","No computer needed"]},{"key":"existingComputer","label":"Existing computer (shared or previous user)","type":"text","required":false},{"key":"phone","label":"Telephone needs","type":"select","required":false,"options":["None","Existing phone","New desk phone","New PTT / cell / smartphone","Existing radio or cell phone","Voice mail only"],"help":"New devices can take up to 20 days."},{"key":"extension","label":"Phone extension or radio / cell number","type":"text","required":false},{"key":"software","label":"Software needed","type":"multi","required":false,"options":["Microsoft Office","VPN","ERP","Timekeeping","Quality system","Maintenance system (EAM)","Other (list below)"],"help":"Check all that apply."},{"key":"softwareOther","label":"Other software, or EAM license type","type":"text","required":false},{"key":"hrManager","label":"Human resources manager","type":"text","required":false},{"key":"supervisor","label":"Supervisor","type":"text","required":false}]'', N''Account creation and changes take 5 to 10 days to complete; new phones up to 20 days. Attach the signed form if you have it. IT checks it and makes every change by hand. The help desk never changes accounts or devices on its own.'', N''clipboard-list'', CAST(1 AS bit), N''it-change-form'', N''IT Personnel Change Form'', 5)');
    IF EXISTS (SELECT * FROM [sys].[identity_columns] WHERE [name] IN (N'Id', N'CategoryId', N'DefaultImpact', N'Description', N'FieldsJson', N'FulfilmentNote', N'Icon', N'IsActive', N'Key', N'Name', N'SortOrder') AND [object_id] = OBJECT_ID(N'[ServiceRequestTypes]'))
        SET IDENTITY_INSERT [ServiceRequestTypes] OFF;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216160941_ItPersonnelChangeForm'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261216160941_ItPersonnelChangeForm', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216170356_SeedSites'
)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Locations)
    BEGIN
        SET IDENTITY_INSERT dbo.Locations ON;
        INSERT INTO dbo.Locations (Id, Name, Code, IsActive, SortOrder, BusinessHoursScheduleId) VALUES
            (1, N'Columbus', N'COL', 1, 10, NULL),
            (2, N'Norcross', N'NOR', 1, 20, NULL),
            (3, N'Kenosha', N'KEN', 1, 30, NULL);
        SET IDENTITY_INSERT dbo.Locations OFF;
    END
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216170356_SeedSites'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261216170356_SeedSites', N'10.0.16');
END;

COMMIT;
GO

