using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Birchwood.HelpDesk.Tests.Infrastructure;

/// <summary>A clock tests can move forward (SLA warnings, reopen window).</summary>
public sealed class TestClock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
    public override DateTimeOffset GetUtcNow() => Now;
    public void Advance(TimeSpan by) => Now += by;
}

/// <summary>
/// Runs the real API in-process against a real SQL Server. Each instance gets its own new database,
/// created through the EF migrations and deleted afterwards.
/// Requires the BW_TEST_SQL environment variable (a SQL Server connection string without a database name).
/// </summary>
public class TestApp : WebApplicationFactory<Program>
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    public string DatabaseName { get; }
    public string ConnectionString { get; }
    public string AttachmentPath { get; } = Path.Combine(Path.GetTempPath(), "bw-test-attachments-" + Guid.NewGuid().ToString("N"));
    public TestClock Clock { get; } = new();
    /// <summary>Leave the database in place on dispose (when another TestApp instance owns it).</summary>
    public bool KeepDatabase { get; init; }
    private readonly Dictionary<string, string?> _settings;
    private readonly string _environment;

    public TestApp() : this(null) { }

    internal TestApp(Dictionary<string, string?>? overrides, string environment = "Testing", string? databaseName = null)
    {
        var server = Environment.GetEnvironmentVariable("BW_TEST_SQL")
            ?? throw new InvalidOperationException("Set BW_TEST_SQL to a SQL Server connection string (no database) to run the integration tests.");
        DatabaseName = databaseName ?? "BwHelpDeskTest_" + Guid.NewGuid().ToString("N")[..12];
        ConnectionString = new SqlConnectionStringBuilder(server) { InitialCatalog = DatabaseName }.ConnectionString;
        _environment = environment;
        _settings = new()
        {
            ["ConnectionStrings:HelpDesk"] = ConnectionString,
            ["Authentication:Mode"] = AuthModes.Development,
            ["Authentication:Development:Enabled"] = "true",
            ["Database:SeedFictionalData"] = "true",
            ["SlaMonitor:Enabled"] = "false",
            ["Attachments:StoragePath"] = AttachmentPath,
            ["Attachments:MaxFileBytes"] = (1024 * 1024).ToString(),
            ["RateLimiting:RequestsPerMinute"] = "100000",
            ["RateLimiting:WritesPerMinute"] = "100000",
            ["RateLimiting:UploadsPerMinute"] = "100000",
            ["Notifications:ITTeamAddress"] = "it-team@birchwood-demo.test",
            ["Notifications:CriticalIncidentTeamsChannel"] = "IT Critical (test)",
        };
        foreach (var (k, v) in overrides ?? []) _settings[k] = v;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(_environment);
        foreach (var (k, v) in _settings) builder.UseSetting(k, v);
        builder.ConfigureServices(s =>
        {
            s.RemoveAll<TimeProvider>();
            s.AddSingleton<TimeProvider>(Clock);
        });
    }

    public HttpClient As(string localPart)
    {
        var c = CreateClient();
        c.DefaultRequestHeaders.Add(DevAuthHandler.UserHeader, DevelopmentSeed.Email(localPart));
        return c;
    }

    public HttpClient Anonymous() => CreateClient();

    public async Task<T> WithDbAsync<T>(Func<HelpDeskDbContext, Task<T>> work)
    {
        await using var scope = Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<HelpDeskDbContext>());
    }

    public async Task<int> SqlScalarAsync(string sql)
    {
        await using var conn = new SqlConnection(ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(), System.Globalization.CultureInfo.InvariantCulture);
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        GC.SuppressFinalize(this);
        if (!KeepDatabase) await DropDatabaseAsync(ConnectionString, DatabaseName);
        if (Directory.Exists(AttachmentPath)) Directory.Delete(AttachmentPath, true);
    }

    public static async Task DropDatabaseAsync(string connectionString, string name)
    {
        SqlConnection.ClearAllPools();
        var master = new SqlConnectionStringBuilder(connectionString) { InitialCatalog = "master" }.ConnectionString;
        await using var conn = new SqlConnection(master);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(
            $"IF DB_ID('{name}') IS NOT NULL BEGIN ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]; END", conn);
        await cmd.ExecuteNonQueryAsync();
    }
}

public static class HttpExtensions
{
    public static async Task<T> ReadAsync<T>(this HttpResponseMessage r)
    {
        var body = await r.Content.ReadAsStringAsync();
        if (!r.IsSuccessStatusCode) throw new Xunit.Sdk.XunitException($"Expected success but got {(int)r.StatusCode}: {body}");
        return JsonSerializer.Deserialize<T>(body, TestApp.Json)!;
    }

    public static Task<HttpResponseMessage> PostJsonAsync(this HttpClient c, string url, object body) =>
        c.PostAsJsonAsync(url, body, TestApp.Json);

    public static Task<HttpResponseMessage> PatchJsonAsync(this HttpClient c, string url, object body) =>
        c.PatchAsJsonAsync(url, body, TestApp.Json);

    public static MultipartFormDataContent File(string name, byte[] content, bool? isInternal = null)
    {
        var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", name);
        if (isInternal is { } i) form.Add(new StringContent(i ? "true" : "false"), "isInternal");
        return form;
    }
}
