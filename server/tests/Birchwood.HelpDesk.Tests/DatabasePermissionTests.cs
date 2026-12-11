#pragma warning disable CA1861 // test data arrays
using System.Net;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Birchwood.HelpDesk.Tests;

/// <summary>
/// Runs server/scripts/sql/app-permissions.sql against a fresh database, signs in to SQL Server as a login that only has
/// the helpdesk_app role, and checks that (1) the audit log can't be changed and (2) the whole app still works with that account.
/// </summary>
public sealed class DatabasePermissionTests : IAsyncLifetime
{
    private readonly TestApp _owner = new();
    private readonly string _login = "bw_app_" + Guid.NewGuid().ToString("N")[..10];
    private readonly string _password = "Aa1!" + Guid.NewGuid().ToString("N");
    private string AppConnectionString => new SqlConnectionStringBuilder(_owner.ConnectionString) { UserID = _login, Password = _password }.ConnectionString;

    public async Task InitializeAsync()
    {
        // Starting the app as the owner creates and migrates the database.
        await Tickets.CreateAsync(_owner.As(People.Dana));

        var script = await File.ReadAllTextAsync(FindScript());
        await ExecAsOwnerAsync(script);
        await ExecAsync(new SqlConnectionStringBuilder(_owner.ConnectionString) { InitialCatalog = "master" }.ConnectionString,
            $"CREATE LOGIN [{_login}] WITH PASSWORD = '{_password}', CHECK_POLICY = OFF");
        await ExecAsOwnerAsync($"CREATE USER [{_login}] FOR LOGIN [{_login}]; ALTER ROLE helpdesk_app ADD MEMBER [{_login}];");
    }

    public async Task DisposeAsync()
    {
        await _owner.DisposeAsync();
        SqlConnection.ClearAllPools();
        await ExecAsync(new SqlConnectionStringBuilder(_owner.ConnectionString) { InitialCatalog = "master" }.ConnectionString,
            $"IF SUSER_ID('{_login}') IS NOT NULL DROP LOGIN [{_login}]");
    }

    [Theory]
    [InlineData("UPDATE dbo.AuditLogs SET Action = 'Tampered'")]
    [InlineData("DELETE FROM dbo.AuditLogs")]
    [InlineData("TRUNCATE TABLE dbo.AuditLogs")]
    [InlineData("DISABLE TRIGGER TR_AuditLogs_AppendOnly ON dbo.AuditLogs")]
    [InlineData("DROP TRIGGER TR_AuditLogs_AppendOnly")]
    [InlineData("ALTER TABLE dbo.AuditLogs DROP COLUMN Details")]
    [InlineData("DROP TABLE dbo.AuditLogs")]
    [InlineData("DELETE FROM dbo.Tickets")]
    [InlineData("DELETE FROM dbo.TicketComments")]
    [InlineData("DELETE FROM dbo.__EFMigrationsHistory")]
    [InlineData("CREATE TABLE dbo.Sneaky (Id int)")]
    public async Task App_account_cannot_tamper_with_history_or_schema(string sql)
    {
        var before = await _owner.SqlScalarAsync("SELECT COUNT(*) FROM dbo.AuditLogs");
        var ex = await Assert.ThrowsAsync<SqlException>(() => ExecAsync(AppConnectionString, sql));
        Assert.True(ex.Number is 229 or 230 or 262 or 1088 or 3701 or 4701 or 4902 or 50001 or 15151 or 1088 or 3704,
            $"Expected a permission error, got {ex.Number}: {ex.Message}");
        Assert.Equal(before, await _owner.SqlScalarAsync("SELECT COUNT(*) FROM dbo.AuditLogs"));
        Assert.Equal(1, await _owner.SqlScalarAsync("SELECT COUNT(*) FROM sys.triggers WHERE name = 'TR_AuditLogs_AppendOnly' AND is_disabled = 0"));
    }

    [Fact]
    public async Task App_account_can_append_to_the_audit_log()
    {
        await ExecAsync(AppConnectionString,
            "INSERT INTO dbo.AuditLogs (OccurredAt, Action, EntityType) VALUES (SYSDATETIMEOFFSET(), 'PermissionTest', 'Test')");
        Assert.Equal(1, await _owner.SqlScalarAsync("SELECT COUNT(*) FROM dbo.AuditLogs WHERE Action = 'PermissionTest'"));
    }

    [Fact]
    public async Task Whole_ticket_workflow_runs_under_the_restricted_account()
    {
        await using var app = new TestApp(new()
        {
            ["ConnectionStrings:HelpDesk"] = AppConnectionString,
            ["Database:SeedFictionalData"] = "false",
            ["Database:SkipMigrationsForTests"] = "true",
        }, databaseName: _owner.DatabaseName) { KeepDatabase = true };

        var dana = app.As(People.Dana);
        var jordan = app.As(People.Jordan);
        var admin = app.As(People.Admin);

        var t = await Tickets.CreateAsync(dana);                                  // sequence + inserts + audit
        var assigned = await (await jordan.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).ReadAsync<TicketDetailDto>();
        await (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Checking the printer", isInternal = true })).ReadAsync<TicketDetailDto>();
        var updated = await (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}",
            new { rowVersion = assigned.RowVersion, status = "InProgress" })).ReadAsync<TicketDetailDto>();
        Assert.Equal("InProgress", updated.Status.ToString());

        var view = await (await jordan.PostJsonAsync("/api/saved-views", new { name = "P1s", query = "priority=P1Critical" })).ReadAsync<SavedViewDto>();
        Assert.Equal(HttpStatusCode.NoContent, (await jordan.DeleteAsync($"/api/saved-views/{view.Id}")).StatusCode);

        var audit = await (await admin.GetAsync("/api/admin/audit?pageSize=200")).ReadAsync<PagedResult<AuditLogDto>>();
        Assert.Contains(audit.Items, a => a.EntityType == "Ticket" && a.Action == "Modified");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsync("/api/admin/sla-policies/P4Low", Json(new
        {
            name = "P4 Low", firstResponseMinutes = 1440, resolutionMinutes = 14400, warningAtPercent = 80,
        }))).StatusCode);
    }

    [Fact]
    public async Task Phase3_features_run_under_the_restricted_account()
    {
        await using var app = new TestApp(new()
        {
            ["ConnectionStrings:HelpDesk"] = AppConnectionString,
            ["Database:SeedFictionalData"] = "false",
            ["Database:SkipMigrationsForTests"] = "true",
        }, databaseName: _owner.DatabaseName) { KeepDatabase = true };
        var dana = app.As(People.Dana);
        var jordan = app.As(People.Jordan);
        var admin = app.As(People.Admin);

        var a = await Tickets.CreateAsync(dana);
        var b = await Tickets.CreateAsync(dana);
        (await jordan.PostJsonAsync($"/api/tickets/{a.Number}/links", new { relatedNumber = b.Number })).EnsureSuccessStatusCode();
        Assert.True((await jordan.DeleteAsync($"/api/tickets/{a.Number}/links/{b.Number}")).IsSuccessStatusCode);       // DELETE on links
        (await jordan.PutAsync($"/api/tickets/{a.Number}/tags", Json(new { tags = new[] { "zebra" } }))).EnsureSuccessStatusCode();
        (await jordan.PutAsync($"/api/tickets/{a.Number}/tags", Json(new { tags = Array.Empty<string>() }))).EnsureSuccessStatusCode();
        (await jordan.PutAsync($"/api/tickets/{a.Number}/favorite", null)).EnsureSuccessStatusCode();
        Assert.True((await jordan.DeleteAsync($"/api/tickets/{a.Number}/favorite")).IsSuccessStatusCode);
        (await jordan.PostJsonAsync($"/api/tickets/{b.Number}/merge", new { targetNumber = a.Number })).EnsureSuccessStatusCode();
        var inc = await (await jordan.PostJsonAsync("/api/incidents", new { title = "ERP down", description = "Order entry failing", ticketNumbers = new[] { a.Number } }))
            .ReadAsync<IncidentDetailDto>();                                                                    // incident sequence
        Assert.StartsWith("INC-", inc.Summary.DisplayNumber, StringComparison.Ordinal);
        var types = await (await admin.GetAsync("/api/admin/request-types")).ReadAsync<List<RequestTypeAdminDto>>();
        var folder = types.Single(t => t.Item.Key == "shared-folder");
        var req = await (await dana.PostJsonAsync("/api/catalog/requests", new
        {
            requestTypeId = folder.Item.Id, locationId = 1,
            answers = new Dictionary<string, string?> { ["folder"] = "Schedules", ["access"] = "Read only", ["reason"] = "Line plans" },
        })).ReadAsync<TicketDetailDto>();
        Assert.Equal("Pending", req.Extras.Request!.ApprovalState.ToString());
        // Replacing approval stages deletes the old stage definitions.
        (await admin.PutAsync($"/api/admin/request-types/{folder.Item.Id}", Json(new
        {
            name = folder.Item.Name, description = folder.Item.Description, categoryId = folder.Item.CategoryId, isActive = true,
            fields = folder.Item.Fields, stages = new[] { new { name = "IT approval", approverKind = "AnyAdministrator" } },
        }))).EnsureSuccessStatusCode();
        var schedule = await (await admin.PostJsonAsync("/api/admin/schedules", new
        {
            name = "Two shifts", timeZone = "UTC", days = new[] { new { dayOfWeek = 1, startMinute = 300, endMinute = 1380 } },
        })).ReadAsync<ScheduleDto>();
        var holiday = await (await admin.PostJsonAsync($"/api/admin/schedules/{schedule.Id}/holidays", new { date = "2026-12-25", name = "Christmas" })).ReadAsync<HolidayDto>();
        Assert.True((await admin.DeleteAsync($"/api/admin/holidays/{holiday.Id}")).IsSuccessStatusCode);
        (await admin.PutAsync("/api/admin/app-settings", Json(new { autoAssign = false }))).EnsureSuccessStatusCode();
        (await jordan.PutAsync("/api/me/availability", Json(new { availability = "Busy" }))).EnsureSuccessStatusCode();
        Assert.NotNull((await (await dana.GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>()).Items);
        (await dana.PostAsync("/api/notifications/read-all", null)).EnsureSuccessStatusCode();
        await using (var scope = app.Services.CreateAsyncScope())
            await Birchwood.HelpDesk.Api.Services.SlaMonitor.RunOnceAsync(scope.ServiceProvider, CancellationToken.None);
    }

    private static StringContent Json(object o) =>
        new(System.Text.Json.JsonSerializer.Serialize(o, TestApp.Json), System.Text.Encoding.UTF8, "application/json");

    private Task ExecAsOwnerAsync(string sql) => ExecAsync(_owner.ConnectionString, sql);

    private static async Task ExecAsync(string connectionString, string sql)
    {
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        await cmd.ExecuteNonQueryAsync();
    }

    private static string FindScript()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "scripts", "sql", "app-permissions.sql");
            if (File.Exists(candidate)) return candidate;
        }
        throw new FileNotFoundException("scripts/sql/app-permissions.sql not found above " + AppContext.BaseDirectory);
    }
}
