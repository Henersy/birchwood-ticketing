using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Birchwood.HelpDesk.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AuditLogAppendOnly : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The audit trail is append-only: block UPDATE and DELETE even for direct SQL access by the app's login.
            // (Removing old entries for retention is an explicit DBA task: disable the trigger, archive, re-enable.)
            // Wrapped in EXEC: CREATE TRIGGER must be alone in its batch, and the idempotent deployment script
            // (dotnet ef migrations script --idempotent) puts every migration inside an IF block.
            migrationBuilder.Sql(@"
EXEC(N'CREATE TRIGGER [dbo].[TR_AuditLogs_AppendOnly] ON [dbo].[AuditLogs]
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 50001, ''AuditLogs is append-only. Entries cannot be changed or deleted.'', 1;
END');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS [dbo].[TR_AuditLogs_AppendOnly];");
        }
    }
}
