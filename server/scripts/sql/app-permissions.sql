/*
  Birchwood Help Desk: least-privilege database role for the RUNNING application.

  Run this as a database administrator AFTER applying migrations (and again after any migration that adds tables;
  it is safe to re-run). Then make the application's account a member of the role:

      -- Windows / IIS application pool identity (recommended), e.g. a group managed service account:
      CREATE USER [BIRCHWOOD\svc-helpdesk$] FOR LOGIN [BIRCHWOOD\svc-helpdesk$];   -- example name only
      ALTER ROLE helpdesk_app ADD MEMBER [BIRCHWOOD\svc-helpdesk$];

  The application account must NOT be db_owner, db_ddladmin or a member of any role that grants ALTER/CONTROL.
  Migrations are applied by a separate, more privileged deployment account (see docs/deployment/deployment-and-rollback.md).

  What this role can and cannot do:
    - SELECT, INSERT, UPDATE on application tables. DELETE only on link and preference tables (saved views, watchers, tags on tickets,
      related-ticket links, favourites, recently viewed, holidays, business-hours days, technician skills, incident sites, personal
      reply templates). Tickets, comments, incidents, approvals, users and history are never deleted by the app.
    - AuditLogs: SELECT and INSERT only. UPDATE and DELETE are denied here AND blocked by trigger TR_AuditLogs_AppendOnly.
    - No ALTER/CONTROL anywhere, so it cannot TRUNCATE tables, disable or drop the audit trigger, or change the schema.
    - UPDATE on the ticket-number sequence (NEXT VALUE FOR needs it) comes from the schema-level grant.
*/
SET NOCOUNT ON;

IF DATABASE_PRINCIPAL_ID(N'helpdesk_app') IS NULL
    CREATE ROLE helpdesk_app AUTHORIZATION dbo;

GRANT SELECT, INSERT, UPDATE ON SCHEMA::dbo TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.SavedViews TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.TicketWatchers TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.TicketTags TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.TicketLinks TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.FavoriteTickets TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.RecentTickets TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.Holidays TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.BusinessHoursDays TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.TechnicianSkills TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.IncidentLocations TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.ReplyTemplates TO helpdesk_app;
GRANT DELETE ON OBJECT::dbo.ApprovalStageDefinitions TO helpdesk_app;

-- Audit trail: append-only for the application.
-- (Not DENY CONTROL: CONTROL implies every permission, so denying it would also block SELECT and INSERT.)
DENY UPDATE, DELETE, ALTER, TAKE OWNERSHIP ON OBJECT::dbo.AuditLogs TO helpdesk_app;

-- Migration history belongs to the deployment account only.
DENY INSERT, UPDATE, DELETE ON OBJECT::dbo.__EFMigrationsHistory TO helpdesk_app;

-- No schema changes of any kind.
DENY ALTER ON SCHEMA::dbo TO helpdesk_app;
DENY ALTER ANY SCHEMA, ALTER ANY ROLE, ALTER ANY USER, CREATE TABLE, CREATE PROCEDURE, CREATE FUNCTION, CREATE VIEW TO helpdesk_app;

PRINT 'helpdesk_app role permissions applied.';
