using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Birchwood.HelpDesk.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase2SecurityAndWorkspace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DirectoryRole",
                table: "Users",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ScanDetail",
                table: "Attachments",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ScanStatus",
                table: "Attachments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ScannedAt",
                table: "Attachments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ImpactPriorityRules",
                columns: table => new
                {
                    Impact = table.Column<int>(type: "int", nullable: false),
                    Label = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImpactPriorityRules", x => x.Impact);
                });

            migrationBuilder.CreateTable(
                name: "SavedViews",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OwnerId = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Query = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SavedViews", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SavedViews_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "ImpactPriorityRules",
                columns: new[] { "Impact", "Label", "Priority", "SortOrder" },
                values: new object[,]
                {
                    { 1, "Production or shipping is stopped", 1, 10 },
                    { 2, "Major outage affecting a whole site", 1, 20 },
                    { 3, "Several people or a whole area can't work normally", 2, 30 },
                    { 4, "Only me (or one person) is affected", 3, 40 },
                    { 5, "General request or question, not urgent", 4, 50 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_SavedViews_OwnerId_Name",
                table: "SavedViews",
                columns: new[] { "OwnerId", "Name" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ImpactPriorityRules");

            migrationBuilder.DropTable(
                name: "SavedViews");

            migrationBuilder.DropColumn(
                name: "DirectoryRole",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ScanDetail",
                table: "Attachments");

            migrationBuilder.DropColumn(
                name: "ScanStatus",
                table: "Attachments");

            migrationBuilder.DropColumn(
                name: "ScannedAt",
                table: "Attachments");
        }
    }
}
