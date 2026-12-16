---
title: Database schema
date: 2026-12-11
tags: [architecture, database]
---

# Database schema

SQL Server, created by EF Core migrations in `server/src/Birchwood.HelpDesk.Api/Data/Migrations`:

- `InitialSchema`: all tables, indexes, the ticket number sequence and reference data.
- `AuditLogAppendOnly`: trigger that blocks `UPDATE`/`DELETE` on `AuditLogs`.

The C# model lives in `Domain/Entities.cs`. Enums are stored as integers (values in `Domain/Enums.cs`); the API returns them as names.

```mermaid
erDiagram
    Roles ||--o{ Users : "RoleId"
    Departments ||--o{ Users : ""
    Locations ||--o{ Users : ""
    Users ||--o{ Tickets : "RequesterId"
    Users ||--o{ Tickets : "AssigneeId"
    TicketCategories ||--o{ Tickets : ""
    Locations ||--o{ Tickets : ""
    Departments ||--o{ Tickets : ""
    Assets ||--o{ Tickets : "AssetId (optional)"
    Tickets ||--o{ TicketComments : ""
    Tickets ||--o{ TicketActivities : ""
    Tickets ||--o{ Attachments : ""
    Tickets ||--o{ Notifications : ""
    Users ||--o{ Assets : "AssignedUserId"
    Users ||--o{ TicketComments : "AuthorId"
    Users ||--o{ Notifications : "RecipientUserId"
```

## Tables

| Table | Purpose | Key columns |
|---|---|---|
| `Roles` | Requester (1), IT Staff (2), Administrator (3) | Seeded |
| `Users` | People who have signed in or been pre-created by an Admin | `EntraObjectId` (unique when set), `Email` (unique, lower-case), `RoleId`, `IsActive`, `DepartmentId`, `LocationId`, `LastSignInAt` |
| `Locations` | Sites (plants, distribution center) | `Name` (unique), `Code`, `IsActive`, `SortOrder`. Not seeded in production: Admins add the real sites |
| `Departments` | Departments | `Name` (unique), `IsActive`, `SortOrder`. Not seeded in production |
| `TicketCategories` | The 13 manufacturing-oriented categories | `IsProductionRelated` (Printer / Label Printer, Barcode Scanner, Production Systems) |
| `SlaPolicies` | One row per priority | `FirstResponseMinutes`, `ResolutionMinutes`, `WarningAtPercent`, `EscalateIfUnassignedMinutes`, `EscalationContact`, `NotifyImmediately` |
| `Tickets` | Tickets | `Number` (from sequence `TicketNumbers`, starts 10001, unique), `Subject`, `Description`, `CategoryId`, `LocationId`, `DepartmentId`, `ProductionLine`, `ComputerNameOrAssetTag`, `AssetId`, `ContactInfo`, `BusinessImpact`, `Priority`, `Status`, `RequesterId`, `AssigneeId`, `ResolutionNotes`, SLA timestamps (`FirstResponseDueAt`, `ResolutionDueAt`, `FirstResponseAt`, `ResolvedAt`, `ClosedAt`, `SlaWarningSentAt`, `EscalatedAt`), `RowVersion` |
| `TicketComments` | Public replies and internal notes | `IsInternal` (internal notes are IT-only) |
| `TicketActivities` | Human-readable timeline ("Assigned to Sam Patel by Jordan Lee") | `Type`, `OldValue`, `NewValue`, `IsInternal` |
| `Attachments` | Metadata for uploaded files | `StoredFileName` (random), `OriginalFileName` (sanitized), `ContentType` (decided by the server), `SizeBytes`, `Sha256`, `IsInternal` |
| `Notifications` | Outbox of email/Teams messages | `Event`, `Channel`, `RecipientUserId`/`RecipientAddress`, `Status` (Pending/Sent/Failed/Suppressed), `Attempts`, `LastError` |
| `Assets` | IT asset register | `ComputerName`, `AssetTag` (unique), `SerialNumber`, `Manufacturer`, `Model`, `AssignedUserId`, `LocationId`, `DepartmentId`, `OperatingSystem`, `WarrantyExpiresOn`, `DeployedOn`, `Status`, `Notes` |
| `AuditLogs` | Append-only audit trail | `OccurredAt`, `ActorUserId`, `ActorName`, `Action` (Added/Modified/Deleted or events such as `AccessDenied`, `RoleChanged`, `AttachmentDownloaded`, `UserProvisioned`), `EntityType`, `EntityId`, `Details` (JSON old/new values), `IpAddress`, `CorrelationId` |

Planned in later phases: `KnowledgeArticles` and revisions (Phase 7).

## Rules enforced by the database

- Every foreign key is `ON DELETE NO ACTION` (restrict): history never disappears as a side effect.
- Unique indexes: ticket number, user email, Entra object id, asset tag, names of locations/departments/categories, one SLA policy per priority.
- `TR_AuditLogs_AppendOnly`: an `INSTEAD OF UPDATE, DELETE` trigger that raises an error. Archiving old audit rows is a deliberate DBA task (disable the trigger, archive, re-enable).
- `Tickets.RowVersion` (`rowversion`): concurrency token.

## Added in Phase 2 (migration `Phase2SecurityAndWorkspace`)

| Change | Purpose |
|---|---|
| `Users.DirectoryRole` (int, null) | Role granted by Entra groups/app roles at the last sign-in, shown to Admins next to the in-app role |
| `Attachments.ScanStatus`, `ScannedAt`, `ScanDetail` | Result of the malware scan (`NotScanned`/`Clean`; infected files are never stored) |
| `ImpactPriorityRules` (key `Impact`; `Label`, `Priority`, `SortOrder`) | Which starting priority each business-impact answer gives, and the wording employees see. Admin-editable, audited |
| `SavedViews` (`Id`, `OwnerId` → Users, `Name` ≤ 80, `Query` ≤ 1000, `CreatedAt`; unique `OwnerId+Name`) | A technician's saved queue filters. Private to the owner, at most 25 each, only allow-listed filter keys |

The app's database login should be in the `helpdesk_app` role from `server/scripts/sql/app-permissions.sql`: read, insert and update on `dbo`, delete only on `SavedViews`, no changes to `AuditLogs` or the migration history, and no schema changes.

## Added in Phase 3 (migration `Phase3TicketManagement`)

| Table or change | Purpose |
|---|---|
| `Tickets.PublicUpdatedAt` | Last change the requester can see; internal notes don't touch it |
| `Tickets.ParentTicketId`, `MergedIntoTicketId`, `IncidentId`, `EscalationLevel`, `CreatedById`, `RequestTypeId`, `RequestAnswers` (JSON), `ApprovalState`, SLA pause fields | Parent/child, merging, incident link, escalation, tickets logged on someone's behalf, service requests and approvals, paused SLA clocks |
| `TicketLinks` | "Related" links between two tickets (IT-only) |
| `Tags`, `TicketTags` | Free tags (IT-only) |
| `TicketWatchers`, `FavoriteTickets`, `RecentTickets` | Who follows a ticket; each technician's starred and recently opened tickets |
| `TicketTemplates`, `ReplyTemplates` | Starting points for tickets logged by IT, and saved replies (personal or shared by an Admin) |
| `Incidents`, `IncidentLocations`, `IncidentUpdates` | Incident records, affected sites, timeline (each update internal or public) |
| `ServiceRequestTypes`, `ApprovalStageDefinitions`, `TicketApprovals` | The service catalog (12 request types, fields as JSON), their approval stages, and each request's decisions |
| `BusinessHoursSchedules`, `BusinessHoursDays`, `Holidays`, `Locations.ScheduleId` | SLA calendars per site |
| `SlaPolicies.CalendarMode`, `PauseWhileWaitingOnRequester`, `PauseWhilePendingApproval` | How each priority's clock runs |
| `EscalationRules`, `SlaEvents` | Configurable escalation thresholds and the SLA breach/escalation history |
| `TechnicianSkills`, `Users.ManagerId`, `Users.Availability` | Inputs for assignment suggestions and "Manager approval" stages |
| `UserNotifications` | The in-app notification centre (separate from the email/Teams outbox, which stays disabled) |
| `AppSettings` | Key/value settings changed in the app (for now: automatic assignment, off by default) |

All values seeded by this migration (schedules, holidays, escalation rule, request types and their approval stages) are **demonstration defaults**, labelled as such in the admin screens.

## Indexes for common queries

`Tickets(Status, AssigneeId)`, `Tickets(RequesterId)`, `Tickets(CreatedAt)`, `Tickets(UpdatedAt)`, `TicketComments(TicketId, CreatedAt)`, `TicketActivities(TicketId, CreatedAt)`, `Notifications(Status, CreatedAt)`, `AuditLogs(OccurredAt)`, `AuditLogs(EntityType, EntityId)`, `AuditLogs(ActorUserId)`, `Assets(ComputerName)`, `Assets(SerialNumber)`.

## Reference data in every environment

- Roles (3) and categories (13): Computer / Laptop, Printer / Label Printer, Barcode Scanner, Production Systems, Microsoft 365, Active Directory / Account Access, Network / Wi-Fi, Security Cameras, ERP Systems, Mobile Devices, Hardware Requests, Software Requests, Other.
- SLA policies (starting values; Admins can change them):

| Priority | Meaning | First response | Resolution | Warning at | Escalate if unassigned |
|---|---|---|---|---|---|
| P1 Critical | Production or shipping stopped, or major site-wide outage | 15 min | 4 h | 50% | 10 min |
| P2 High | Significant disruption or several employees affected | 1 h | 8 h | 75% | 60 min |
| P3 Medium | Individual employee issue | 4 h | 3 days | 80% | — |
| P4 Low | General or non-urgent request | 1 day | 10 days | 80% | — |

The three sites (Columbus, Norcross, Kenosha) are added by migration `SeedSites` only when the Locations table is empty. Fictional departments, people and assets are added only in Development/Testing (`Data/DevelopmentSeed.cs`, domain `birchwood-demo.test`).

Related: [Architecture overview](architecture-overview.md), [Backup and restore](../deployment/backup-and-restore.md)
