using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Birchwood.HelpDesk.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SeedSites : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Only for a new, empty database: a database that already has sites keeps them unchanged.
            migrationBuilder.Sql("""
                IF NOT EXISTS (SELECT 1 FROM dbo.Locations)
                BEGIN
                    SET IDENTITY_INSERT dbo.Locations ON;
                    INSERT INTO dbo.Locations (Id, Name, Code, IsActive, SortOrder, BusinessHoursScheduleId) VALUES
                        (1, N'Columbus', N'COL', 1, 10, NULL),
                        (2, N'Norcross', N'NOR', 1, 20, NULL),
                        (3, N'Kenosha', N'KEN', 1, 30, NULL);
                    SET IDENTITY_INSERT dbo.Locations OFF;
                END
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DELETE FROM dbo.Locations
                WHERE (Id = 1 AND Name = N'Columbus') OR (Id = 2 AND Name = N'Norcross') OR (Id = 3 AND Name = N'Kenosha');
                """);
        }
    }
}
