using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Birchwood.HelpDesk.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase3TicketManagement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence<int>(
                name: "IncidentNumbers",
                startValue: 1001L);

            migrationBuilder.AddColumn<int>(
                name: "Availability",
                table: "Users",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "AvailabilityUpdatedAt",
                table: "Users",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ManagerId",
                table: "Users",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ApprovalState",
                table: "Tickets",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "CreatedById",
                table: "Tickets",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EscalationLevel",
                table: "Tickets",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "IncidentId",
                table: "Tickets",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MergedIntoTicketId",
                table: "Tickets",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ParentTicketId",
                table: "Tickets",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PublicUpdatedAt",
                table: "Tickets",
                type: "datetimeoffset",
                nullable: false,
                defaultValue: new DateTimeOffset(new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)));

            // Existing tickets: the public "last updated" time starts as the full one.
            // EXEC: the column is added just above, so in the idempotent script this must compile at run time.
            migrationBuilder.Sql("EXEC(N'UPDATE Tickets SET PublicUpdatedAt = UpdatedAt');");

            migrationBuilder.AddColumn<string>(
                name: "RequestDataJson",
                table: "Tickets",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RequestTypeId",
                table: "Tickets",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "SlaPausedAt",
                table: "Tickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CalendarMode",
                table: "SlaPolicies",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "PauseWhilePendingApproval",
                table: "SlaPolicies",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "PauseWhileWaitingOnRequester",
                table: "SlaPolicies",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "IsShared",
                table: "SavedViews",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "BusinessHoursScheduleId",
                table: "Locations",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AppSettings",
                columns: table => new
                {
                    Key = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Value = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AppSettings", x => x.Key);
                });

            migrationBuilder.CreateTable(
                name: "BusinessHoursSchedules",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    TimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BusinessHoursSchedules", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "EscalationRules",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: true),
                    Trigger = table.Column<int>(type: "int", nullable: false),
                    Threshold = table.Column<int>(type: "int", nullable: false),
                    NotifyContact = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    NotifyAssignee = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EscalationRules", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "FavoriteTickets",
                columns: table => new
                {
                    UserId = table.Column<int>(type: "int", nullable: false),
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FavoriteTickets", x => new { x.UserId, x.TicketId });
                    table.ForeignKey(
                        name: "FK_FavoriteTickets_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Incidents",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Number = table.Column<int>(type: "int", nullable: false, defaultValueSql: "NEXT VALUE FOR IncidentNumbers"),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    IsMajor = table.Column<bool>(type: "bit", nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: false),
                    CategoryId = table.Column<int>(type: "int", nullable: true),
                    OwnerId = table.Column<int>(type: "int", nullable: true),
                    BusinessImpact = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    AffectedProductionLines = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    StartedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    EstimatedRestorationAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ResolvedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    RootCause = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    ResolutionSummary = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    PostIncidentReview = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: true),
                    ReviewCompletedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    CreatedById = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Incidents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Incidents_TicketCategories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "TicketCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Incidents_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "RecentTickets",
                columns: table => new
                {
                    UserId = table.Column<int>(type: "int", nullable: false),
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    ViewedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecentTickets", x => new { x.UserId, x.TicketId });
                    table.ForeignKey(
                        name: "FK_RecentTickets_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ReplyTemplates",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OwnerId = table.Column<int>(type: "int", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    IsInternal = table.Column<bool>(type: "bit", nullable: false),
                    UseCount = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReplyTemplates", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ReplyTemplates_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ServiceRequestTypes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Key = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Icon = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    CategoryId = table.Column<int>(type: "int", nullable: false),
                    DefaultImpact = table.Column<int>(type: "int", nullable: false),
                    FieldsJson = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: false),
                    FulfilmentNote = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceRequestTypes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ServiceRequestTypes_TicketCategories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "TicketCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SlaEvents",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Target = table.Column<int>(type: "int", nullable: true),
                    EscalationRuleId = table.Column<int>(type: "int", nullable: true),
                    Detail = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    OccurredAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SlaEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SlaEvents_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Tags",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Tags", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "TechnicianSkills",
                columns: table => new
                {
                    UserId = table.Column<int>(type: "int", nullable: false),
                    CategoryId = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TechnicianSkills", x => new { x.UserId, x.CategoryId });
                    table.ForeignKey(
                        name: "FK_TechnicianSkills_TicketCategories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "TicketCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TechnicianSkills_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TicketApprovals",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    StageOrder = table.Column<int>(type: "int", nullable: false),
                    StageName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ApproverId = table.Column<int>(type: "int", nullable: false),
                    Decision = table.Column<int>(type: "int", nullable: false),
                    Comment = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    DecidedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketApprovals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TicketApprovals_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TicketApprovals_Users_ApproverId",
                        column: x => x.ApproverId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TicketLinks",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    RelatedTicketId = table.Column<int>(type: "int", nullable: false),
                    CreatedById = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketLinks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TicketLinks_Tickets_RelatedTicketId",
                        column: x => x.RelatedTicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TicketLinks_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TicketTemplates",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: false),
                    CategoryId = table.Column<int>(type: "int", nullable: true),
                    BusinessImpact = table.Column<int>(type: "int", nullable: true),
                    Priority = table.Column<int>(type: "int", nullable: true),
                    Tags = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketTemplates", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TicketTemplates_TicketCategories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "TicketCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TicketWatchers",
                columns: table => new
                {
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    AddedById = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketWatchers", x => new { x.TicketId, x.UserId });
                    table.ForeignKey(
                        name: "FK_TicketWatchers_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TicketWatchers_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "UserNotifications",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Link = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    TicketId = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ReadAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserNotifications", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UserNotifications_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BusinessHoursDays",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ScheduleId = table.Column<int>(type: "int", nullable: false),
                    DayOfWeek = table.Column<int>(type: "int", nullable: false),
                    StartMinute = table.Column<int>(type: "int", nullable: false),
                    EndMinute = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BusinessHoursDays", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BusinessHoursDays_BusinessHoursSchedules_ScheduleId",
                        column: x => x.ScheduleId,
                        principalTable: "BusinessHoursSchedules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Holidays",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ScheduleId = table.Column<int>(type: "int", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Holidays", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Holidays_BusinessHoursSchedules_ScheduleId",
                        column: x => x.ScheduleId,
                        principalTable: "BusinessHoursSchedules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "IncidentLocations",
                columns: table => new
                {
                    IncidentId = table.Column<int>(type: "int", nullable: false),
                    LocationId = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IncidentLocations", x => new { x.IncidentId, x.LocationId });
                    table.ForeignKey(
                        name: "FK_IncidentLocations_Incidents_IncidentId",
                        column: x => x.IncidentId,
                        principalTable: "Incidents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_IncidentLocations_Locations_LocationId",
                        column: x => x.LocationId,
                        principalTable: "Locations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "IncidentUpdates",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    IncidentId = table.Column<int>(type: "int", nullable: false),
                    AuthorId = table.Column<int>(type: "int", nullable: true),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Body = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    IsPublic = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IncidentUpdates", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IncidentUpdates_Incidents_IncidentId",
                        column: x => x.IncidentId,
                        principalTable: "Incidents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_IncidentUpdates_Users_AuthorId",
                        column: x => x.AuthorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ApprovalStageDefinitions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    RequestTypeId = table.Column<int>(type: "int", nullable: false),
                    StageOrder = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ApproverKind = table.Column<int>(type: "int", nullable: false),
                    ApproverUserId = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ApprovalStageDefinitions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ApprovalStageDefinitions_ServiceRequestTypes_RequestTypeId",
                        column: x => x.RequestTypeId,
                        principalTable: "ServiceRequestTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ApprovalStageDefinitions_Users_ApproverUserId",
                        column: x => x.ApproverUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TicketTags",
                columns: table => new
                {
                    TicketId = table.Column<int>(type: "int", nullable: false),
                    TagId = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TicketTags", x => new { x.TicketId, x.TagId });
                    table.ForeignKey(
                        name: "FK_TicketTags_Tags_TagId",
                        column: x => x.TagId,
                        principalTable: "Tags",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TicketTags_Tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "Tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "AppSettings",
                columns: new[] { "Key", "Value" },
                values: new object[] { "Assignment.AutoAssign", "false" });

            migrationBuilder.InsertData(
                table: "BusinessHoursSchedules",
                columns: new[] { "Id", "IsDefault", "Name", "TimeZone" },
                values: new object[] { 1, true, "Standard office hours (demonstration default)", "America/Chicago" });

            migrationBuilder.InsertData(
                table: "ServiceRequestTypes",
                columns: new[] { "Id", "CategoryId", "DefaultImpact", "Description", "FieldsJson", "FulfilmentNote", "Icon", "IsActive", "Key", "Name", "SortOrder" },
                values: new object[,]
                {
                    { 1, 6, 4, "Locked out or forgot your password. IT will verify who you are before resetting it.", "[{\"key\":\"account\",\"label\":\"Which account?\",\"type\":\"select\",\"required\":true,\"options\":[\"Windows / computer sign-in\",\"Microsoft 365 email\",\"ERP\",\"Other\"]},{\"key\":\"callback\",\"label\":\"Phone number IT can call you back on\",\"type\":\"text\",\"required\":true,\"help\":\"IT confirms your identity by phone. Never put a password in a ticket.\"}]", "IT verifies your identity by phone before helping. Never send a password in a ticket.", "key-round", true, "password-reset", "Password reset help", 10 },
                    { 2, 6, 5, "Accounts, computer and access for someone starting at Birchwood.", "[{\"key\":\"employeeName\",\"label\":\"New employee\\u0027s full name\",\"type\":\"text\",\"required\":true},{\"key\":\"startDate\",\"label\":\"Start date\",\"type\":\"date\",\"required\":true},{\"key\":\"jobTitle\",\"label\":\"Job title\",\"type\":\"text\",\"required\":true},{\"key\":\"needsComputer\",\"label\":\"Needs a computer\",\"type\":\"checkbox\",\"required\":false},{\"key\":\"needsEmail\",\"label\":\"Needs a Microsoft 365 mailbox\",\"type\":\"checkbox\",\"required\":false},{\"key\":\"systems\",\"label\":\"Systems and shared folders they need\",\"type\":\"textarea\",\"required\":false}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "user-plus", true, "new-employee", "New employee setup", 20 },
                    { 3, 6, 5, "Someone is leaving: plan account removal and equipment return.", "[{\"key\":\"employeeName\",\"label\":\"Employee\\u0027s full name\",\"type\":\"text\",\"required\":true},{\"key\":\"lastDay\",\"label\":\"Last working day\",\"type\":\"date\",\"required\":true},{\"key\":\"mailbox\",\"label\":\"What should happen to their email?\",\"type\":\"select\",\"required\":true,\"options\":[\"Forward to their manager\",\"Keep for 30 days, then remove\",\"Ask HR\"]},{\"key\":\"equipment\",\"label\":\"Equipment to collect\",\"type\":\"textarea\",\"required\":false}]", "IT disables accounts and collects equipment by hand on the agreed date. Nothing is changed automatically.", "user-minus", true, "offboarding", "Employee offboarding", 30 },
                    { 4, 1, 4, "Your computer is old, broken or too slow for your work.", "[{\"key\":\"assetTag\",\"label\":\"Current computer name or asset tag\",\"type\":\"text\",\"required\":true},{\"key\":\"reason\",\"label\":\"Why does it need replacing?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "monitor", true, "computer-replacement", "Computer replacement", 40 },
                    { 5, 12, 5, "Install an approved program on your computer.", "[{\"key\":\"software\",\"label\":\"Software name and version\",\"type\":\"text\",\"required\":true},{\"key\":\"computer\",\"label\":\"Computer name or asset tag\",\"type\":\"text\",\"required\":true},{\"key\":\"reason\",\"label\":\"What do you need it for?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "package", true, "software-install", "Software installation", 50 },
                    { 6, 11, 5, "Monitor, keyboard, headset, label printer or other equipment.", "[{\"key\":\"item\",\"label\":\"What do you need?\",\"type\":\"text\",\"required\":true},{\"key\":\"quantity\",\"label\":\"How many?\",\"type\":\"text\",\"required\":false},{\"key\":\"reason\",\"label\":\"Why?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "hard-drive", true, "hardware-request", "Hardware request", 60 },
                    { 7, 2, 4, "Connect your computer to an office or label printer.", "[{\"key\":\"printer\",\"label\":\"Printer name or location\",\"type\":\"text\",\"required\":true},{\"key\":\"computer\",\"label\":\"Your computer name or asset tag\",\"type\":\"text\",\"required\":false}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "printer", true, "printer-setup", "Printer setup", 70 },
                    { 8, 6, 5, "Get access to a department's shared folder.", "[{\"key\":\"folder\",\"label\":\"Folder path or name\",\"type\":\"text\",\"required\":true},{\"key\":\"access\",\"label\":\"Access needed\",\"type\":\"select\",\"required\":true,\"options\":[\"Read only\",\"Read and change\"]},{\"key\":\"reason\",\"label\":\"Why do you need it?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "folder-lock", true, "shared-folder", "Shared folder access", 80 },
                    { 9, 5, 5, "Teams, SharePoint, a shared mailbox or another Microsoft 365 app.", "[{\"key\":\"service\",\"label\":\"What do you need access to?\",\"type\":\"text\",\"required\":true},{\"key\":\"reason\",\"label\":\"Why?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "mail", true, "m365-access", "Microsoft 365 access", 90 },
                    { 10, 5, 5, "Join or leave an email distribution list.", "[{\"key\":\"group\",\"label\":\"Distribution list name\",\"type\":\"text\",\"required\":true},{\"key\":\"action\",\"label\":\"Join or leave?\",\"type\":\"select\",\"required\":true,\"options\":[\"Join\",\"Leave\"]}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "users", true, "distribution-group", "Distribution list membership", 100 },
                    { 11, 7, 5, "Wi-Fi, VPN or a network port for a device.", "[{\"key\":\"accessType\",\"label\":\"Type of access\",\"type\":\"select\",\"required\":true,\"options\":[\"Wi-Fi\",\"VPN (remote access)\",\"Network port for a device\"]},{\"key\":\"device\",\"label\":\"Device name or asset tag\",\"type\":\"text\",\"required\":false},{\"key\":\"reason\",\"label\":\"Why do you need it?\",\"type\":\"textarea\",\"required\":true}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "wifi", true, "network-access", "Network access", 110 },
                    { 12, 10, 5, "Set up a company phone, tablet or handheld scanner.", "[{\"key\":\"device\",\"label\":\"Device type\",\"type\":\"select\",\"required\":true,\"options\":[\"Company phone\",\"Tablet\",\"Handheld scanner\"]},{\"key\":\"apps\",\"label\":\"Apps or email needed\",\"type\":\"textarea\",\"required\":false}]", "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.", "smartphone", true, "mobile-device", "Mobile device setup", 120 }
                });

            migrationBuilder.UpdateData(
                table: "SlaPolicies",
                keyColumn: "Id",
                keyValue: 1,
                columns: new[] { "CalendarMode", "PauseWhilePendingApproval", "PauseWhileWaitingOnRequester" },
                values: new object[] { 0, true, false });

            migrationBuilder.UpdateData(
                table: "SlaPolicies",
                keyColumn: "Id",
                keyValue: 2,
                columns: new[] { "CalendarMode", "PauseWhilePendingApproval", "PauseWhileWaitingOnRequester" },
                values: new object[] { 0, true, false });

            migrationBuilder.UpdateData(
                table: "SlaPolicies",
                keyColumn: "Id",
                keyValue: 3,
                columns: new[] { "CalendarMode", "PauseWhilePendingApproval", "PauseWhileWaitingOnRequester" },
                values: new object[] { 0, true, false });

            migrationBuilder.UpdateData(
                table: "SlaPolicies",
                keyColumn: "Id",
                keyValue: 4,
                columns: new[] { "CalendarMode", "PauseWhilePendingApproval", "PauseWhileWaitingOnRequester" },
                values: new object[] { 0, true, false });

            migrationBuilder.InsertData(
                table: "ApprovalStageDefinitions",
                columns: new[] { "Id", "ApproverKind", "ApproverUserId", "Name", "RequestTypeId", "StageOrder" },
                values: new object[,]
                {
                    { 1, 1, null, "Manager approval", 2, 1 },
                    { 2, 3, null, "IT approval", 2, 2 },
                    { 3, 1, null, "Manager approval", 3, 1 },
                    { 4, 3, null, "IT approval", 3, 2 },
                    { 5, 1, null, "Manager approval", 4, 1 },
                    { 6, 1, null, "Manager approval", 5, 1 },
                    { 7, 1, null, "Manager approval", 6, 1 },
                    { 8, 1, null, "Manager approval", 8, 1 },
                    { 9, 3, null, "Data owner / IT approval", 8, 2 },
                    { 10, 1, null, "Manager approval", 9, 1 },
                    { 11, 1, null, "Manager approval", 10, 1 },
                    { 12, 1, null, "Manager approval", 11, 1 },
                    { 13, 3, null, "IT security approval", 11, 2 },
                    { 14, 1, null, "Manager approval", 12, 1 }
                });

            migrationBuilder.InsertData(
                table: "BusinessHoursDays",
                columns: new[] { "Id", "DayOfWeek", "EndMinute", "ScheduleId", "StartMinute" },
                values: new object[,]
                {
                    { 1, 1, 1020, 1, 420 },
                    { 2, 2, 1020, 1, 420 },
                    { 3, 3, 1020, 1, 420 },
                    { 4, 4, 1020, 1, 420 },
                    { 5, 5, 1020, 1, 420 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_Users_ManagerId",
                table: "Users",
                column: "ManagerId");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_IncidentId",
                table: "Tickets",
                column: "IncidentId");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_MergedIntoTicketId",
                table: "Tickets",
                column: "MergedIntoTicketId");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_ParentTicketId",
                table: "Tickets",
                column: "ParentTicketId");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_PublicUpdatedAt",
                table: "Tickets",
                column: "PublicUpdatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_RequestTypeId",
                table: "Tickets",
                column: "RequestTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_Locations_BusinessHoursScheduleId",
                table: "Locations",
                column: "BusinessHoursScheduleId");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalStageDefinitions_ApproverUserId",
                table: "ApprovalStageDefinitions",
                column: "ApproverUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalStageDefinitions_RequestTypeId_StageOrder",
                table: "ApprovalStageDefinitions",
                columns: new[] { "RequestTypeId", "StageOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_BusinessHoursDays_ScheduleId_DayOfWeek",
                table: "BusinessHoursDays",
                columns: new[] { "ScheduleId", "DayOfWeek" });

            migrationBuilder.CreateIndex(
                name: "IX_FavoriteTickets_TicketId",
                table: "FavoriteTickets",
                column: "TicketId");

            migrationBuilder.CreateIndex(
                name: "IX_Holidays_ScheduleId_Date",
                table: "Holidays",
                columns: new[] { "ScheduleId", "Date" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IncidentLocations_LocationId",
                table: "IncidentLocations",
                column: "LocationId");

            migrationBuilder.CreateIndex(
                name: "IX_Incidents_CategoryId",
                table: "Incidents",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_Incidents_Number",
                table: "Incidents",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Incidents_OwnerId",
                table: "Incidents",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_Incidents_Status",
                table: "Incidents",
                column: "Status");

            migrationBuilder.CreateIndex(
                name: "IX_IncidentUpdates_AuthorId",
                table: "IncidentUpdates",
                column: "AuthorId");

            migrationBuilder.CreateIndex(
                name: "IX_IncidentUpdates_IncidentId_CreatedAt",
                table: "IncidentUpdates",
                columns: new[] { "IncidentId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_RecentTickets_TicketId",
                table: "RecentTickets",
                column: "TicketId");

            migrationBuilder.CreateIndex(
                name: "IX_RecentTickets_UserId_ViewedAt",
                table: "RecentTickets",
                columns: new[] { "UserId", "ViewedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ReplyTemplates_OwnerId",
                table: "ReplyTemplates",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceRequestTypes_CategoryId",
                table: "ServiceRequestTypes",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceRequestTypes_Key",
                table: "ServiceRequestTypes",
                column: "Key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SlaEvents_OccurredAt",
                table: "SlaEvents",
                column: "OccurredAt");

            migrationBuilder.CreateIndex(
                name: "IX_SlaEvents_TicketId_Kind",
                table: "SlaEvents",
                columns: new[] { "TicketId", "Kind" });

            migrationBuilder.CreateIndex(
                name: "IX_Tags_Name",
                table: "Tags",
                column: "Name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TechnicianSkills_CategoryId",
                table: "TechnicianSkills",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_TicketApprovals_ApproverId_Decision",
                table: "TicketApprovals",
                columns: new[] { "ApproverId", "Decision" });

            migrationBuilder.CreateIndex(
                name: "IX_TicketApprovals_TicketId_StageOrder",
                table: "TicketApprovals",
                columns: new[] { "TicketId", "StageOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_TicketLinks_RelatedTicketId",
                table: "TicketLinks",
                column: "RelatedTicketId");

            migrationBuilder.CreateIndex(
                name: "IX_TicketLinks_TicketId_RelatedTicketId",
                table: "TicketLinks",
                columns: new[] { "TicketId", "RelatedTicketId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TicketTags_TagId",
                table: "TicketTags",
                column: "TagId");

            migrationBuilder.CreateIndex(
                name: "IX_TicketTemplates_CategoryId",
                table: "TicketTemplates",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_TicketWatchers_UserId",
                table: "TicketWatchers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_UserNotifications_UserId_ReadAt_Id",
                table: "UserNotifications",
                columns: new[] { "UserId", "ReadAt", "Id" });

            migrationBuilder.AddForeignKey(
                name: "FK_Locations_BusinessHoursSchedules_BusinessHoursScheduleId",
                table: "Locations",
                column: "BusinessHoursScheduleId",
                principalTable: "BusinessHoursSchedules",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Tickets_Incidents_IncidentId",
                table: "Tickets",
                column: "IncidentId",
                principalTable: "Incidents",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Tickets_ServiceRequestTypes_RequestTypeId",
                table: "Tickets",
                column: "RequestTypeId",
                principalTable: "ServiceRequestTypes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Tickets_Tickets_MergedIntoTicketId",
                table: "Tickets",
                column: "MergedIntoTicketId",
                principalTable: "Tickets",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Tickets_Tickets_ParentTicketId",
                table: "Tickets",
                column: "ParentTicketId",
                principalTable: "Tickets",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Users_Users_ManagerId",
                table: "Users",
                column: "ManagerId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Locations_BusinessHoursSchedules_BusinessHoursScheduleId",
                table: "Locations");

            migrationBuilder.DropForeignKey(
                name: "FK_Tickets_Incidents_IncidentId",
                table: "Tickets");

            migrationBuilder.DropForeignKey(
                name: "FK_Tickets_ServiceRequestTypes_RequestTypeId",
                table: "Tickets");

            migrationBuilder.DropForeignKey(
                name: "FK_Tickets_Tickets_MergedIntoTicketId",
                table: "Tickets");

            migrationBuilder.DropForeignKey(
                name: "FK_Tickets_Tickets_ParentTicketId",
                table: "Tickets");

            migrationBuilder.DropForeignKey(
                name: "FK_Users_Users_ManagerId",
                table: "Users");

            migrationBuilder.DropTable(
                name: "ApprovalStageDefinitions");

            migrationBuilder.DropTable(
                name: "AppSettings");

            migrationBuilder.DropTable(
                name: "BusinessHoursDays");

            migrationBuilder.DropTable(
                name: "EscalationRules");

            migrationBuilder.DropTable(
                name: "FavoriteTickets");

            migrationBuilder.DropTable(
                name: "Holidays");

            migrationBuilder.DropTable(
                name: "IncidentLocations");

            migrationBuilder.DropTable(
                name: "IncidentUpdates");

            migrationBuilder.DropTable(
                name: "RecentTickets");

            migrationBuilder.DropTable(
                name: "ReplyTemplates");

            migrationBuilder.DropTable(
                name: "SlaEvents");

            migrationBuilder.DropTable(
                name: "TechnicianSkills");

            migrationBuilder.DropTable(
                name: "TicketApprovals");

            migrationBuilder.DropTable(
                name: "TicketLinks");

            migrationBuilder.DropTable(
                name: "TicketTags");

            migrationBuilder.DropTable(
                name: "TicketTemplates");

            migrationBuilder.DropTable(
                name: "TicketWatchers");

            migrationBuilder.DropTable(
                name: "UserNotifications");

            migrationBuilder.DropTable(
                name: "ServiceRequestTypes");

            migrationBuilder.DropTable(
                name: "BusinessHoursSchedules");

            migrationBuilder.DropTable(
                name: "Incidents");

            migrationBuilder.DropTable(
                name: "Tags");

            migrationBuilder.DropIndex(
                name: "IX_Users_ManagerId",
                table: "Users");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_IncidentId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_MergedIntoTicketId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_ParentTicketId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_PublicUpdatedAt",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_RequestTypeId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Locations_BusinessHoursScheduleId",
                table: "Locations");

            migrationBuilder.DropColumn(
                name: "Availability",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "AvailabilityUpdatedAt",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ManagerId",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ApprovalState",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "CreatedById",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "EscalationLevel",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "IncidentId",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "MergedIntoTicketId",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "ParentTicketId",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "PublicUpdatedAt",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "RequestDataJson",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "RequestTypeId",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "SlaPausedAt",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "CalendarMode",
                table: "SlaPolicies");

            migrationBuilder.DropColumn(
                name: "PauseWhilePendingApproval",
                table: "SlaPolicies");

            migrationBuilder.DropColumn(
                name: "PauseWhileWaitingOnRequester",
                table: "SlaPolicies");

            migrationBuilder.DropColumn(
                name: "IsShared",
                table: "SavedViews");

            migrationBuilder.DropColumn(
                name: "BusinessHoursScheduleId",
                table: "Locations");

            migrationBuilder.DropSequence(
                name: "IncidentNumbers");
        }
    }
}
