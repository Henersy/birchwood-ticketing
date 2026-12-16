/*
  Birchwood Help Desk: create the database and its two accounts (run ONCE, as a SQL Server administrator).

  Order of the full setup (details in docs/deployment/connect-database.md):
    1. this script                 -> empty database + logins/users
    2. schema.sql                  -> tables, reference data (categories, SLA defaults, request types, the three sites)
    3. app-permissions.sql         -> least-privilege role for the running app
    4. set ConnectionStrings__HelpDesk on the web server and check https://<site>/health

  Replace every <...> placeholder before running. Nothing here contains a password: Windows accounts are recommended.
  If you must use SQL logins, create them with a strong password typed in at run time, never saved in this repository.
*/
SET NOCOUNT ON;

-- 1. The database. Change the name only if you also change it in the connection string.
IF DB_ID(N'BirchwoodHelpDesk') IS NULL
BEGIN
    CREATE DATABASE BirchwoodHelpDesk;
END
GO

ALTER DATABASE BirchwoodHelpDesk SET RECOVERY FULL;                         -- point-in-time restore (see backup-and-restore.md)
ALTER DATABASE BirchwoodHelpDesk SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;  -- readers don't block technicians saving
GO

USE BirchwoodHelpDesk;
GO

/*
  2. Two accounts, kept separate on purpose:
     - DEPLOYMENT account: applies schema.sql and future migration scripts. Needs db_owner (or db_ddladmin + data rights).
       Use your own admin account or a deployment group; it is not used by the running app.
     - APPLICATION account: the IIS application pool identity. Gets ONLY the helpdesk_app role from app-permissions.sql.

  Windows authentication (recommended): the IIS application pool runs as a group managed service account (gMSA)
  or a domain service account. Uncomment and replace the example names.
*/

-- Application account (IIS app pool identity):
-- IF SUSER_ID(N'<DOMAIN>\<svc-helpdesk>$') IS NULL CREATE LOGIN [<DOMAIN>\<svc-helpdesk>$] FROM WINDOWS;
-- IF DATABASE_PRINCIPAL_ID(N'<DOMAIN>\<svc-helpdesk>$') IS NULL CREATE USER [<DOMAIN>\<svc-helpdesk>$] FOR LOGIN [<DOMAIN>\<svc-helpdesk>$];

-- Deployment account (applies schema changes):
-- IF SUSER_ID(N'<DOMAIN>\<HelpDesk-DB-Deployers>') IS NULL CREATE LOGIN [<DOMAIN>\<HelpDesk-DB-Deployers>] FROM WINDOWS;
-- IF DATABASE_PRINCIPAL_ID(N'<DOMAIN>\<HelpDesk-DB-Deployers>') IS NULL CREATE USER [<DOMAIN>\<HelpDesk-DB-Deployers>] FOR LOGIN [<DOMAIN>\<HelpDesk-DB-Deployers>];
-- ALTER ROLE db_owner ADD MEMBER [<DOMAIN>\<HelpDesk-DB-Deployers>];

/*
  SQL authentication (only if Windows authentication isn't possible). Type the password when you run it; don't save it:
  -- CREATE LOGIN helpdesk_app_login WITH PASSWORD = N'<type a long random password here>', CHECK_POLICY = ON;
  -- CREATE USER helpdesk_app_user FOR LOGIN helpdesk_app_login;
  Then store the password only in the web server's environment variable or a secret store, never in a file in this repository.

  After schema.sql, run app-permissions.sql and then:
  -- ALTER ROLE helpdesk_app ADD MEMBER [<DOMAIN>\<svc-helpdesk>$];      -- or helpdesk_app_user
*/
