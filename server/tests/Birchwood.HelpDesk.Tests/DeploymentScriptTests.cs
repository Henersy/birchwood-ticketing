using System.Text.RegularExpressions;
using Birchwood.HelpDesk.Api.Data;
using Microsoft.Data.SqlClient;
using Xunit;

namespace Birchwood.HelpDesk.Tests;

/// <summary>
/// server/scripts/sql/schema.sql is what IT runs to create the company database. These tests build a brand-new database
/// from it (twice, as an upgrade would), and check that it is in step with the migrations in the code.
/// </summary>
public sealed partial class DeploymentScriptTests
{
    private static string ScriptsDir()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "scripts", "sql"))) dir = dir.Parent;
        return Path.Combine(dir?.FullName ?? throw new InvalidOperationException("server/scripts/sql not found"), "scripts", "sql");
    }

    [GeneratedRegex(@"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex GoLine();

    /// <summary>Runs a script the way sqlcmd does: one batch per GO, with sqlcmd's default session settings (QUOTED_IDENTIFIER OFF).</summary>
    private static async Task RunScriptAsync(string connectionString, string script)
    {
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync();
        await using (var off = new SqlCommand("SET QUOTED_IDENTIFIER OFF;", conn)) await off.ExecuteNonQueryAsync();
        foreach (var batch in GoLine().Split(script).Where(b => !string.IsNullOrWhiteSpace(b)))
        {
            await using var cmd = new SqlCommand(batch, conn) { CommandTimeout = 300 };
            await cmd.ExecuteNonQueryAsync();
        }
    }

    private static async Task<object?> ScalarAsync(string connectionString, string sql)
    {
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        return await cmd.ExecuteScalarAsync();
    }

    [Fact]
    public async Task Schema_script_builds_a_new_database_and_can_be_run_again()
    {
        var server = Environment.GetEnvironmentVariable("BW_TEST_SQL")
            ?? throw new InvalidOperationException("Set BW_TEST_SQL to run the integration tests.");
        var name = "BirchwoodHelpDesk_Script_" + Guid.NewGuid().ToString("N")[..8];
        var master = new SqlConnectionStringBuilder(server) { InitialCatalog = "master" }.ConnectionString;
        var db = new SqlConnectionStringBuilder(server) { InitialCatalog = name }.ConnectionString;
        await RunScriptAsync(master, $"CREATE DATABASE [{name}]");
        try
        {
            var schema = await File.ReadAllTextAsync(Path.Combine(ScriptsDir(), "schema.sql"));
            await RunScriptAsync(db, schema);
            await RunScriptAsync(db, schema); // idempotent: an upgrade re-runs it on an existing database
            await RunScriptAsync(db, await File.ReadAllTextAsync(Path.Combine(ScriptsDir(), "app-permissions.sql")));

            Assert.Equal(3, Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM dbo.Locations WHERE Name IN (N'Columbus', N'Norcross', N'Kenosha')")));
            Assert.Equal(0, Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM dbo.Users")));   // no fictional people
            Assert.Equal(0, Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM dbo.Tickets")));
            Assert.Equal(1, Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM sys.triggers WHERE name = 'TR_AuditLogs_AppendOnly'")));
            Assert.Equal(1, Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM sys.database_principals WHERE name = 'helpdesk_app'")));
            Assert.True(Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM dbo.ServiceRequestTypes")) >= 13);
        }
        finally
        {
            SqlConnection.ClearAllPools();
            await RunScriptAsync(master, $"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}];");
        }
    }

    [Fact]
    public async Task Schema_script_contains_every_migration_in_the_code()
    {
        var schema = await File.ReadAllTextAsync(Path.Combine(ScriptsDir(), "schema.sql"));
        var migrations = typeof(HelpDeskDbContext).Assembly.GetTypes()
            .Select(t => t.GetCustomAttributes(typeof(Microsoft.EntityFrameworkCore.Migrations.MigrationAttribute), false).FirstOrDefault())
            .OfType<Microsoft.EntityFrameworkCore.Migrations.MigrationAttribute>().Select(a => a.Id).ToList();
        Assert.NotEmpty(migrations);
        var missing = migrations.Where(m => !schema.Contains($"N'{m}'", StringComparison.Ordinal)).ToList();
        Assert.True(missing.Count == 0,
            "schema.sql is out of date; regenerate it (see its header). Missing: " + string.Join(", ", missing));
    }
}
