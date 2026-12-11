using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Endpoints;
using Birchwood.HelpDesk.Api.Infrastructure;
using Birchwood.HelpDesk.Api.Services;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// ---------- Configuration ----------
builder.Services.Configure<HelpDeskOptions>(config.GetSection("HelpDesk"));
builder.Services.Configure<AttachmentOptions>(config.GetSection("Attachments"));
builder.Services.Configure<NotificationOptions>(config.GetSection("Notifications"));
builder.Services.Configure<SlaMonitorOptions>(config.GetSection("SlaMonitor"));
builder.Services.Configure<RoleMappingOptions>(config.GetSection("Authorization"));
var rateLimits = config.GetSection("RateLimiting").Get<RateLimitOptions>() ?? new RateLimitOptions();

if (config.GetValue<bool>("Notifications:Enabled"))
    throw new InvalidOperationException(
        "Notifications:Enabled is true, but no approved sender (Microsoft Graph) is configured yet. Leave it false until the integration is approved and set up.");

// ---------- Database ----------
// The connection string comes from user-secrets (development) or an environment variable / IIS setting (production). Never from the repo.
var connectionString = config.GetConnectionString("HelpDesk")
    ?? throw new InvalidOperationException("ConnectionStrings:HelpDesk is not configured. See docs/deployment/development-setup.md.");
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<AuditContext>();
builder.Services.AddDbContext<HelpDeskDbContext>(o => o.UseSqlServer(connectionString));

// ---------- Auth ----------
var authMode = builder.AddHelpDeskAuthentication();

// ---------- Application services ----------
builder.Services.AddScoped<NotificationService>();
builder.Services.AddScoped<TicketService>();
builder.Services.AddScoped<AttachmentService>();
builder.Services.AddScoped<SlaService>();
builder.Services.AddScoped<RealtimeNotifier>();
builder.Services.AddScoped<ApprovalService>();
builder.Services.AddScoped<IncidentService>();
builder.Services.AddScoped<TicketRelationsService>();
// Real-time change signals (ticket numbers only). Clients fall back to polling if the connection can't be made.
builder.Services.AddSignalR(o => o.MaximumReceiveMessageSize = 4 * 1024);
var scanner = config.GetSection("Attachments:Scanner").Get<AttachmentScannerOptions>() ?? new AttachmentScannerOptions();
if (scanner.Mode == AttachmentScannerMode.Command)
{
    if (string.IsNullOrWhiteSpace(scanner.Command) || !scanner.Arguments.Any(a => a.Contains("{file}", StringComparison.Ordinal)))
        throw new InvalidOperationException("Attachments:Scanner:Mode is Command but Command, or an Arguments entry containing {file}, is missing.");
    builder.Services.AddSingleton<IAttachmentScanner, CommandLineAttachmentScanner>();
}
else
{
    if (scanner.Required)
        throw new InvalidOperationException("Attachments:Scanner:Required is true but no scanner is configured. See docs/deployment/iis-deployment.md.");
    builder.Services.AddSingleton<IAttachmentScanner, NoAttachmentScanner>();
}
builder.Services.AddHostedService<SlaMonitor>();
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi(o => o.AddDocumentTransformer((doc, _, _) =>
{
    doc.Info.Title = "Birchwood Foods IT Help Desk API";
    doc.Info.Description = authMode == AuthModes.Development
        ? "DEVELOPMENT MODE: send the header X-Dev-User with a fictional user's email (e.g. dana.whitfield@birchwood-demo.test)."
        : "Requests need a Microsoft Entra ID access token for this API.";
    return Task.CompletedTask;
}));

// Upload size limit enforced by the server before the request body is read into the app.
// On IIS, also set requestLimits maxAllowedContentLength in web.config (see docs/deployment/iis-deployment.md).
var maxUpload = config.GetValue<long?>("Attachments:MaxFileBytes") ?? 10 * 1024 * 1024;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = maxUpload + 64 * 1024);
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(o => o.MultipartBodyLengthLimit = maxUpload + 64 * 1024);

// ---------- Rate limiting (per signed-in user, or per IP before sign-in) ----------
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    static string Key(HttpContext ctx) => ctx.User.GetUserId()?.ToString(System.Globalization.CultureInfo.InvariantCulture)
                                          ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "anonymous";
    FixedWindowRateLimiterOptions Window(int permits) => new() { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 };

    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
        RateLimitPartition.GetFixedWindowLimiter(Key(ctx), _ => Window(rateLimits.RequestsPerMinute)));
    o.AddPolicy(RateLimitPolicies.Writes, ctx => RateLimitPartition.GetFixedWindowLimiter(Key(ctx), _ => Window(rateLimits.WritesPerMinute)));
    o.AddPolicy(RateLimitPolicies.Uploads, ctx => RateLimitPartition.GetFixedWindowLimiter(Key(ctx), _ => Window(rateLimits.UploadsPerMinute)));
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.Headers.RetryAfter = "60";
        await ctx.HttpContext.Response.WriteAsJsonAsync(
            new { title = "Too many requests. Please wait a minute and try again.", status = 429 }, ct);
    };
});

// IIS / reverse proxy: trust X-Forwarded-* only from the local proxy so audit IPs are real client addresses.
builder.Services.Configure<ForwardedHeadersOptions>(o => o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto);

var app = builder.Build();

// ---------- Startup database work ----------
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<HelpDeskDbContext>();
    // Development applies migrations automatically. Production applies them as a deliberate deployment step (see docs).
    var skipForTests = app.Environment.IsEnvironment("Testing") && config.GetValue<bool>("Database:SkipMigrationsForTests");
    if (!skipForTests && (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Testing") || config.GetValue<bool>("Database:MigrateOnStartup")))
        await db.Database.MigrateAsync();
    if ((app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Testing")) && config.GetValue<bool>("Database:SeedFictionalData"))
        await DevelopmentSeed.SeedAsync(db, TimeProvider.System);
}

// ---------- Pipeline ----------
app.UseForwardedHeaders();
app.UseHelpDeskErrorHandling();
if (!app.Environment.IsDevelopment() && !app.Environment.IsEnvironment("Testing"))
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
var signInOrigin = authMode == AuthModes.EntraId
    ? new Uri(config["AzureAd:Instance"] ?? "https://login.microsoftonline.com/").GetLeftPart(UriPartial.Authority)
    : null;
app.UseSecurityHeaders(signInOrigin);
// The web app (built into wwwroot). Static files are public: they contain no data, only the app's code.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        // Hashed build assets can be cached for a year; index.html must always be re-checked so updates reach everyone.
        ctx.Context.Response.Headers.CacheControl = ctx.Context.Request.Path.StartsWithSegments("/assets", StringComparison.OrdinalIgnoreCase)
            ? "public, max-age=31536000, immutable" : "no-cache";
    },
});
app.UseAuditContext();
if (authMode == AuthModes.Development)
    app.Use(async (ctx, next) => { ctx.Response.Headers["X-HelpDesk-Auth-Mode"] = "Development"; await next(); });
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.UseRealtimeFlush();

if (app.Environment.IsDevelopment() || config.GetValue<bool>("OpenApi:Enabled"))
{
    app.MapOpenApi().AllowAnonymous();
    app.UseSwaggerUI(o => { o.SwaggerEndpoint("/openapi/v1.json", "Help Desk API v1"); o.DocumentTitle = "Birchwood Help Desk API"; });
}

app.MapMethods("/health", ["GET", "HEAD"], async (HelpDeskDbContext db, CancellationToken ct) =>
        await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "Healthy" }) : Results.Json(new { status = "Unhealthy" }, statusCode: 503))
    .AllowAnonymous().DisableRateLimiting().ExcludeFromDescription();

app.MapAccountEndpoints();
app.MapTicketEndpoints();
app.MapAdminEndpoints();
app.MapAssetEndpoints();
app.MapWorkspaceEndpoints(authMode, app.Environment, config);
app.MapPhase3Endpoints();
app.MapHub<HelpDeskHub>(HelpDeskHub.Path).DisableRateLimiting();

// Unknown API routes are a 404, never the web app's page. (GET only: other methods simply find no endpoint.)
app.MapMethods("/api/{**rest}", ["GET", "HEAD"], () => Results.Problem(statusCode: 404, title: "Not found.")).AllowAnonymous().ExcludeFromDescription();
// Every other GET (or HEAD, used by uptime monitors) is a page of the single-page app (e.g. /desk/tickets/10001), if it has been built into wwwroot.
var spaIndex = Path.Combine(app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"), "index.html");
if (File.Exists(spaIndex))
    app.MapMethods("{*path:nonfile}", ["GET", "HEAD"], (HttpContext ctx) =>
        {
            ctx.Response.Headers.CacheControl = "no-cache";
            return Results.File(spaIndex, "text/html; charset=utf-8");
        })
        .AllowAnonymous().WithOrder(int.MaxValue).ExcludeFromDescription();

await app.RunAsync();

/// <summary>Entry point marker for integration tests.</summary>
public partial class Program;
