using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Tests.Infrastructure;

namespace Birchwood.HelpDesk.Tests;

public class AuthorizationTests(TestApp app) : IClassFixture<TestApp>
{
    [Theory]
    [InlineData("GET", "/api/me")]
    [InlineData("GET", "/api/tickets")]
    [InlineData("GET", "/api/tickets/10001")]
    [InlineData("GET", "/api/dashboard")]
    [InlineData("GET", "/api/admin/users")]
    [InlineData("GET", "/api/assets")]
    [InlineData("POST", "/api/tickets")]
    public async Task Anonymous_requests_are_rejected(string method, string url)
    {
        var r = await app.Anonymous().SendAsync(new HttpRequestMessage(new HttpMethod(method), url));
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task Health_check_is_public()
    {
        var r = await app.Anonymous().GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/dashboard")]
    [InlineData("GET", "/api/admin/users")]
    [InlineData("GET", "/api/admin/audit")]
    [InlineData("GET", "/api/assets")]
    [InlineData("GET", "/api/lookups/technicians")]
    [InlineData("POST", "/api/tickets/bulk-assign")]
    [InlineData("PATCH", "/api/tickets/10001")]
    [InlineData("POST", "/api/tickets/10001/assign-to-me")]
    [InlineData("PUT", "/api/admin/sla-policies/P1Critical")]
    public async Task Requesters_cannot_use_IT_or_admin_endpoints(string method, string url)
    {
        var req = new HttpRequestMessage(new HttpMethod(method), url);
        if (method is "POST" or "PATCH" or "PUT") req.Content = JsonContent("{}");
        var r = await app.As(People.Dana).SendAsync(req);
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Theory]
    [InlineData("/api/admin/users")]
    [InlineData("/api/admin/audit")]
    [InlineData("/api/admin/sla-policies")]
    [InlineData("/api/admin/categories")]
    public async Task IT_staff_cannot_use_admin_endpoints(string url)
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Jordan).GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.As(People.Admin).GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task Me_returns_effective_role_and_permissions()
    {
        var me = await (await app.As(People.Jordan).GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("ITStaff", me.Role);
        Assert.Equal("Development", me.AuthMode);
        Assert.Contains("tickets.internal-notes", me.Permissions);
        Assert.DoesNotContain("users.manage", me.Permissions);
    }

    [Fact]
    public async Task Unknown_person_is_created_as_requester_never_admin()
    {
        var c = app.CreateClient();
        c.DefaultRequestHeaders.Add(DevAuthHandler.UserHeader, "new.hire@birchwood-demo.test");
        c.DefaultRequestHeaders.Add(DevAuthHandler.NameHeader, "New Hire");
        var me = await (await c.GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("Requester", me.Role);
        Assert.Equal("New Hire", me.DisplayName);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public async Task Deactivated_user_is_blocked_everywhere()
    {
        var admin = app.As(People.Admin);
        var taylor = await (await app.As(People.Taylor).GetAsync("/api/me")).ReadAsync<MeDto>();
        (await admin.PutAsync($"/api/admin/users/{taylor.Id}", JsonContent("""{"isActive":false}"""))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Taylor).GetAsync("/api/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Taylor).GetAsync("/api/tickets")).StatusCode);

        (await admin.PutAsync($"/api/admin/users/{taylor.Id}", JsonContent("""{"isActive":true}"""))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await app.As(People.Taylor).GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task Security_headers_are_present()
    {
        var r = await app.As(People.Dana).GetAsync("/api/me");
        Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", r.Headers.GetValues("X-Frame-Options").Single());
        Assert.Contains("default-src 'none'", r.Headers.GetValues("Content-Security-Policy").Single(), StringComparison.Ordinal);
    }

    [Fact]
    public void Entra_groups_and_app_roles_raise_the_effective_role()
    {
        var itGroup = Guid.NewGuid().ToString();
        var opts = new RoleMappingOptions { GroupRoles = new() { ["ITStaff"] = [itGroup] } };
        var user = new User { Email = "x@y.test", DisplayName = "X", RoleId = (int)AppRole.Requester };

        Assert.Equal(AppRole.Requester, UserProvisioning.EffectiveRole(user, Principal(), opts));
        Assert.Equal(AppRole.ITStaff, UserProvisioning.EffectiveRole(user, Principal(new Claim("groups", itGroup)), opts));
        Assert.Equal(AppRole.Administrator, UserProvisioning.EffectiveRole(user, Principal(new Claim("roles", "HelpDesk.Administrator")), opts));
        // A group that is not mapped grants nothing; a database role is never lowered by tokens.
        Assert.Equal(AppRole.Requester, UserProvisioning.EffectiveRole(user, Principal(new Claim("groups", Guid.NewGuid().ToString())), opts));
        user.RoleId = (int)AppRole.Administrator;
        Assert.Equal(AppRole.Administrator, UserProvisioning.EffectiveRole(user, Principal(new Claim("groups", itGroup)), opts));

        static ClaimsPrincipal Principal(params Claim[] claims) => new(new ClaimsIdentity(claims, "test"));
    }

    internal static StringContent JsonContent(string json) => new(json, Encoding.UTF8, "application/json");
}

/// <summary>Startup guards: development sign-in must be impossible to enable in production by accident.</summary>
public class AuthModeGuardTests
{
    [Fact]
    public void Development_sign_in_refuses_to_start_in_Production()
    {
        using var app = new TestApp(null, environment: "Production");
        var ex = Assert.ThrowsAny<Exception>(() => app.CreateClient());
        Assert.Contains("not allowed in the 'Production' environment", Flatten(ex), StringComparison.Ordinal);
    }

    [Fact]
    public void Development_sign_in_requires_explicit_enable_flag()
    {
        using var app = new TestApp(new() { ["Authentication:Development:Enabled"] = "false" });
        var ex = Assert.ThrowsAny<Exception>(() => app.CreateClient());
        Assert.Contains("Development:Enabled is not true", Flatten(ex), StringComparison.Ordinal);
    }

    [Fact]
    public void Entra_mode_without_tenant_configuration_refuses_to_start()
    {
        using var app = new TestApp(new() { ["Authentication:Mode"] = "EntraId" }, environment: "Production");
        var ex = Assert.ThrowsAny<Exception>(() => app.CreateClient());
        Assert.Contains("AzureAd:TenantId", Flatten(ex), StringComparison.Ordinal);
    }

    [Fact]
    public void Unknown_auth_mode_refuses_to_start()
    {
        using var app = new TestApp(new() { ["Authentication:Mode"] = "None" });
        Assert.Contains("Unknown Authentication:Mode", Flatten(Assert.ThrowsAny<Exception>(() => app.CreateClient())), StringComparison.Ordinal);
    }

    private static string Flatten(Exception ex) => ex.ToString();
}

/// <summary>Without seed data: proves the old "first person becomes Admin" rule is gone, and that bootstrap admins come from configuration.</summary>
public class BootstrapAdminTests
{
    private static Guid DevObjectId(string email) => new(SHA256.HashData(Encoding.UTF8.GetBytes("bw-dev:" + email)).AsSpan(0, 16));

    [Fact]
    public async Task First_person_to_sign_in_is_not_made_admin()
    {
        await using var app = new TestApp(new() { ["Database:SeedFictionalData"] = "false" });
        var c = app.CreateClient();
        c.DefaultRequestHeaders.Add(DevAuthHandler.UserHeader, "first.person@birchwood-demo.test");
        var me = await (await c.GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("Requester", me.Role);
        Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM Users"));
    }

    [Fact]
    public async Task Configured_bootstrap_admin_is_made_admin_on_first_sign_in()
    {
        const string email = "it.manager@birchwood-demo.test";
        await using var app = new TestApp(new()
        {
            ["Database:SeedFictionalData"] = "false",
            ["Authorization:BootstrapAdminObjectIds:0"] = DevObjectId(email).ToString(),
        });
        var c = app.CreateClient();
        c.DefaultRequestHeaders.Add(DevAuthHandler.UserHeader, email);
        var me = await (await c.GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("Administrator", me.Role);
        Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'UserProvisioned' AND Details LIKE '%\"BootstrapAdmin\":true%'"));
    }
}
