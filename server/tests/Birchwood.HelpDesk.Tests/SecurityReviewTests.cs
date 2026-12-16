using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Xunit;

namespace Birchwood.HelpDesk.Tests;

/// <summary>Phase 2 security review: role elevation and revocation, tenant pinning, and identity linking.</summary>
public class RoleAndIdentityTests
{
    private static Guid DevObjectId(string email) => new(SHA256.HashData(Encoding.UTF8.GetBytes("bw-dev:" + email)).AsSpan(0, 16));

    [Fact]
    public async Task Bootstrap_admin_can_be_demoted_and_it_sticks()
    {
        await using var app = new TestApp(new() { ["Authorization:BootstrapAdminObjectIds:0"] = DevObjectId(DevelopmentSeedEmail(People.Jordan)).ToString() });
        // Jordan was seeded before first sign-in (IT Staff, not yet linked): bootstrap promotes on first link.
        var jordan = app.As(People.Jordan);
        Assert.Equal("Administrator", (await (await jordan.GetAsync("/api/me")).ReadAsync<MeDto>()).Role);

        var admin = app.As(People.Admin);
        var jordanId = (await (await jordan.GetAsync("/api/me")).ReadAsync<MeDto>()).Id;
        var r = await admin.PutAsync($"/api/admin/users/{jordanId}", AuthorizationTests.JsonContent("""{"role":"ITStaff"}"""));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);

        // Every later request (and sign-in) keeps the demotion.
        for (var i = 0; i < 3; i++)
            Assert.Equal("ITStaff", (await (await app.As(People.Jordan).GetAsync("/api/me")).ReadAsync<MeDto>()).Role);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Jordan).GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public void Directory_role_source_ignores_roles_set_in_the_app()
    {
        var opts = new RoleMappingOptions { RoleSource = RoleSource.Directory, GroupRoles = { ["ITStaff"] = ["11111111-1111-1111-1111-111111111111"] } };
        var user = new User { Email = "x@birchwood-demo.test", DisplayName = "X", RoleId = (int)AppRole.Administrator };
        Assert.Equal(AppRole.Requester, UserProvisioning.EffectiveRole(user, (AppRole?)null, opts));
        Assert.Equal(AppRole.ITStaff, UserProvisioning.EffectiveRole(user, AppRole.ITStaff, opts));

        // Combined (default): the higher of the two.
        opts.RoleSource = RoleSource.Combined;
        Assert.Equal(AppRole.Administrator, UserProvisioning.EffectiveRole(user, AppRole.ITStaff, opts));
    }

    [Fact]
    public void Empty_or_unmapped_group_entries_grant_nothing()
    {
        var opts = new RoleMappingOptions { GroupRoles = { ["ITStaff"] = [""], ["Administrator"] = [] }, AppRoles = { ["Administrator"] = [""] } };
        var p = new ClaimsPrincipal(new ClaimsIdentity([new Claim("groups", ""), new Claim("roles", "")], "test"));
        Assert.Null(UserProvisioning.DirectoryRole(p, opts));
    }

    [Fact]
    public async Task With_directory_role_source_database_roles_grant_nothing()
    {
        await using var app = new TestApp(new() { ["Authorization:RoleSource"] = "Directory" });
        // Roles stored in the database no longer count; development sign-in carries no Entra groups, so nobody is elevated.
        var opts = app.Services.GetRequiredService<IOptions<RoleMappingOptions>>().Value;
        Assert.Equal(RoleSource.Directory, opts.RoleSource);

        // Jordan is IT Staff in the database but has no directory role, so is only a Requester now.
        var jordanMe = await (await app.As(People.Jordan).GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("Requester", jordanMe.Role);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Jordan).GetAsync("/api/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Admin).GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public async Task Admin_cannot_demote_themselves()
    {
        await using var app = new TestApp();
        var admin = app.As(People.Admin);
        var me = await (await admin.GetAsync("/api/me")).ReadAsync<MeDto>();
        // A second admin exists so the last-admin rule isn't what stops this.
        var sam = await (await app.As(People.Sam).GetAsync("/api/me")).ReadAsync<MeDto>();
        await admin.PutAsync($"/api/admin/users/{sam.Id}", AuthorizationTests.JsonContent("""{"role":"Administrator"}"""));
        var r = await admin.PutAsync($"/api/admin/users/{me.Id}", AuthorizationTests.JsonContent("""{"role":"ITStaff"}"""));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Admin_user_list_shows_directory_and_effective_roles()
    {
        await using var app = new TestApp();
        await app.As(People.Dana).GetAsync("/api/me");
        await app.SqlScalarAsync($"UPDATE Users SET DirectoryRole = 2 WHERE Email = '{DevelopmentSeedEmail(People.Dana)}'; SELECT 1");
        var users = await (await app.As(People.Admin).GetAsync("/api/admin/users?q=dana")).ReadAsync<PagedResult<UserDto>>();
        var dana = Assert.Single(users.Items);
        Assert.Equal("Requester", dana.Role);
        Assert.Equal("ITStaff", dana.DirectoryRole);
        Assert.Equal("ITStaff", dana.EffectiveRole);
    }

    [Fact]
    public async Task Token_from_another_tenant_or_a_guest_with_a_members_email_is_denied()
    {
        await using var app = new TestApp();
        var tenant = Guid.NewGuid();
        await using var scope = app.Services.CreateAsyncScope();
        var options = scope.ServiceProvider.GetRequiredService<IOptions<RoleMappingOptions>>().Value;
        options.RequiredTenantId = tenant;
        try
        {
            var transform = scope.ServiceProvider.GetRequiredService<IClaimsTransformation>();

            var wrongTenant = await transform.TransformAsync(Principal(Guid.NewGuid(), "someone@other-company.test", Guid.NewGuid()));
            Assert.False(wrongTenant.HasClaim(c => c.Type == HelpDeskClaims.Role));

            // Dana was seeded but never signed in: a guest token carrying her address must not take over her record.
            await using var s2 = app.Services.CreateAsyncScope();
            var guest = await s2.ServiceProvider.GetRequiredService<IClaimsTransformation>().TransformAsync(
                Principal(Guid.NewGuid(), DevelopmentSeedEmail(People.Chris), tenant, new Claim("idp", "https://sts.windows.net/" + Guid.NewGuid() + "/")));
            Assert.False(guest.HasClaim(c => c.Type == HelpDeskClaims.Role));
            Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'SignInDenied'"));
            Assert.Equal(1, await app.SqlScalarAsync($"SELECT COUNT(*) FROM Users WHERE Email = '{DevelopmentSeedEmail(People.Chris)}' AND EntraObjectId IS NULL"));

            await using var s3 = app.Services.CreateAsyncScope();
            var member = await s3.ServiceProvider.GetRequiredService<IClaimsTransformation>().TransformAsync(
                Principal(Guid.NewGuid(), "new.hire@birchwood-demo.test", tenant));
            Assert.True(member.HasClaim(HelpDeskClaims.Role, "Requester"));
        }
        finally { options.RequiredTenantId = null; }

        static ClaimsPrincipal Principal(Guid oid, string email, Guid tid, params Claim[] extra) => new(new ClaimsIdentity(
            [new Claim("oid", oid.ToString()), new Claim("preferred_username", email), new Claim("tid", tid.ToString()), .. extra], "Bearer"));
    }

    [Theory]
    [InlineData("common")]
    [InlineData("organizations")]
    [InlineData("consumers")]
    public void Multi_tenant_authority_refuses_to_start(string tenant)
    {
        using var app = new TestApp(new()
        {
            ["Authentication:Mode"] = "EntraId", ["AzureAd:TenantId"] = tenant, ["AzureAd:ClientId"] = Guid.NewGuid().ToString(),
        }, environment: "Production");
        var ex = Assert.ThrowsAny<Exception>(() => app.CreateClient());
        Assert.Contains("Multi-tenant values", ex.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Required_scanner_without_configuration_refuses_to_start()
    {
        using var app = new TestApp(new() { ["Attachments:Scanner:Required"] = "true" });
        Assert.Contains("no scanner is configured", Assert.ThrowsAny<Exception>(() => app.CreateClient()).ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Client_config_is_public_and_dev_accounts_only_exist_in_development_mode()
    {
        await using var app = new TestApp();
        var cfg = await (await app.Anonymous().GetAsync("/api/client-config")).ReadAsync<ClientConfigDto>();
        Assert.Equal("Development", cfg.AuthMode);
        Assert.Null(cfg.Entra);
        var accounts = await (await app.Anonymous().GetAsync("/api/dev/accounts")).ReadAsync<List<DevAccountDto>>();
        Assert.All(accounts, a => Assert.EndsWith("@birchwood-demo.test", a.Email, StringComparison.Ordinal));
        Assert.Equal(HttpStatusCode.NotFound, (await app.Anonymous().GetAsync("/api/no-such-endpoint")).StatusCode);
    }

    internal static string DevelopmentSeedEmail(string local) => Birchwood.HelpDesk.Api.Data.DevelopmentSeed.Email(local);
}

/// <summary>Internal notes must never reach employees: not in responses, search, timelines or notifications.</summary>
public class InternalNoteLeakTests
{
    private const string Secret = "INTERNAL-ONLY replacement toner is on back order, do not promise a date";

    [Fact]
    public async Task Internal_note_text_never_appears_in_anything_the_requester_can_receive()
    {
        await using var app = new TestApp();
        var dana = app.As(People.Dana);
        var jordan = app.As(People.Jordan);
        var t = await Tickets.CreateAsync(dana);
        await jordan.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null);
        var notesBefore = await app.SqlScalarAsync("SELECT COUNT(*) FROM Notifications");
        await (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = Secret, isInternal = true })).ReadAsync<TicketDetailDto>();
        await jordan.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("internal-diagnostics.txt", Encoding.UTF8.GetBytes(Secret), isInternal: true));

        // No notification of any kind for an internal note, and no notification body anywhere contains its text.
        Assert.Equal(notesBefore, await app.SqlScalarAsync("SELECT COUNT(*) FROM Notifications"));
        Assert.Equal(0, await app.SqlScalarAsync("SELECT COUNT(*) FROM Notifications WHERE Body LIKE '%INTERNAL-ONLY%' OR Subject LIKE '%INTERNAL-ONLY%'"));

        // Every requester-facing response, raw.
        foreach (var url in new[] { $"/api/tickets/{t.Number}", "/api/tickets", "/api/tickets?q=toner", "/api/tickets?q=INTERNAL-ONLY", "/api/tickets?view=open" })
        {
            var body = await (await dana.GetAsync(url)).Content.ReadAsStringAsync();
            Assert.DoesNotContain("INTERNAL-ONLY", body, StringComparison.Ordinal);
            Assert.DoesNotContain("internal-diagnostics", body, StringComparison.Ordinal);
            Assert.DoesNotContain("Internal note", body, StringComparison.Ordinal);
        }
        var search = await (await dana.GetAsync("/api/tickets?q=back%20order")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Equal(0, search.TotalCount);

        // A public reply afterwards notifies Dana, and that notification still doesn't carry the internal text.
        await jordan.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "We're ordering a replacement part.", isInternal = false });
        Assert.Equal(0, await app.SqlScalarAsync("SELECT COUNT(*) FROM Notifications WHERE Body LIKE '%INTERNAL-ONLY%'"));
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM Notifications WHERE Event = 3") >= 1);
    }
}

/// <summary>Configurable policy: impact-to-priority rules and immediate notification come from data, not code.</summary>
public class ConfigurablePolicyTests
{
    [Fact]
    public async Task Impact_rules_and_notify_immediately_are_editable()
    {
        await using var app = new TestApp();
        var admin = app.As(People.Admin);
        var rules = await (await admin.GetAsync("/api/admin/impact-rules")).ReadAsync<List<ImpactRuleDto>>();
        Assert.Equal(5, rules.Count);

        // The company decides that "several people affected" should start at P1 and page IT immediately.
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsync("/api/admin/impact-rules/MultipleEmployeesAffected",
            AuthorizationTests.JsonContent("""{"label":"A whole line or area is affected","priority":"P2High","sortOrder":30}"""))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsync("/api/admin/sla-policies/P2High", AuthorizationTests.JsonContent(
            """{"name":"P2 High","firstResponseMinutes":30,"resolutionMinutes":480,"warningAtPercent":75,"notifyImmediately":true}"""))).StatusCode);

        var lookups = await (await app.As(People.Dana).GetAsync("/api/lookups")).ReadAsync<LookupsDto>();
        Assert.Contains(lookups.BusinessImpacts, i => i.Label == "A whole line or area is affected");

        var t = await Tickets.CreateAsync(app.As(People.Dana), "MultipleEmployeesAffected");
        Assert.Equal(TicketPriority.P2High, t.Priority);
        Assert.Equal(1, await app.SqlScalarAsync($"SELECT COUNT(*) FROM Notifications n JOIN Tickets t ON t.Id = n.TicketId WHERE t.Number = {t.Number} AND n.Event = 6 AND n.Channel = 2"));

        // P1 with notify-immediately turned off: no critical page.
        await admin.PutAsync("/api/admin/sla-policies/P1Critical", AuthorizationTests.JsonContent(
            """{"name":"P1 Critical","firstResponseMinutes":15,"resolutionMinutes":240,"warningAtPercent":50,"notifyImmediately":false}"""));
        var p1 = await Tickets.CreateAsync(app.As(People.Dana), "ProductionOrShippingStopped");
        Assert.Equal(0, await app.SqlScalarAsync($"SELECT COUNT(*) FROM Notifications n JOIN Tickets t ON t.Id = n.TicketId WHERE t.Number = {p1.Number} AND n.Event = 6"));

        // Changes to policy are audited.
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE EntityType IN ('ImpactPriorityRule','SlaPolicy')") >= 3);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Jordan).GetAsync("/api/admin/impact-rules")).StatusCode);
    }
}

/// <summary>Malware scanning hook, exercised with a stand-in /bin/sh scanner script (an EICAR marker = "virus"). Linux/macOS test hosts only.</summary>
public class AttachmentScanTests
{
    private static string WriteScanner(int infectedExitCode = 2, int errorExitCode = -1)
    {
        var path = Path.Combine(Path.GetTempPath(), "bw-fake-scanner-" + Guid.NewGuid().ToString("N") + ".sh");
        var error = errorExitCode >= 0 ? $"exit {errorExitCode}" : "";
        File.WriteAllText(path, $"#!/bin/sh\n{error}\nif grep -q 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE' \"$1\"; then echo 'Threat: EICAR test file'; exit {infectedExitCode}; fi\nexit 0\n");
        return path;
    }

    private static Dictionary<string, string?> ScannerSettings(string script) => new()
    {
        ["Attachments:Scanner:Mode"] = "Command",
        ["Attachments:Scanner:Required"] = "true",
        ["Attachments:Scanner:Command"] = "/bin/sh",
        ["Attachments:Scanner:Arguments:0"] = script,
        ["Attachments:Scanner:Arguments:1"] = "{file}",
    };

    [Fact]
    public async Task Clean_files_are_marked_scanned_and_infected_files_are_refused_and_audited()
    {
        var script = WriteScanner();
        try
        {
            await using var app = new TestApp(ScannerSettings(script));
            var dana = app.As(People.Dana);
            var t = await Tickets.CreateAsync(dana);

            var ok = await (await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("notes.txt", "label printer error 0x41"u8.ToArray())))
                .ReadAsync<AttachmentDto>();
            Assert.Equal(AttachmentScanStatus.Clean, ok.ScanStatus);

            var bad = await dana.PostAsync($"/api/tickets/{t.Number}/attachments",
                HttpExtensions.File("eicar.txt", @"X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"u8.ToArray()));
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
            Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM Attachments"));
            Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AttachmentRejectedMalware'"));
            // Nothing from the rejected upload is left on disk.
            Assert.Single(Directory.GetFiles(app.AttachmentPath));
        }
        finally { File.Delete(script); }
    }

    [Fact]
    public async Task Scanner_errors_fail_closed()
    {
        var script = WriteScanner(errorExitCode: 7);
        try
        {
            await using var app = new TestApp(ScannerSettings(script));
            var dana = app.As(People.Dana);
            var t = await Tickets.CreateAsync(dana);
            var r = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("notes.txt", "hello"u8.ToArray()));
            Assert.Equal(HttpStatusCode.ServiceUnavailable, r.StatusCode);
            Assert.Equal(0, await app.SqlScalarAsync("SELECT COUNT(*) FROM Attachments"));
            Assert.Equal(1, await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AttachmentScanFailed'"));
        }
        finally { File.Delete(script); }
    }

    [Fact]
    public async Task Without_a_scanner_uploads_are_marked_not_scanned()
    {
        await using var app = new TestApp();
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        var a = await (await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("notes.txt", "hello"u8.ToArray()))).ReadAsync<AttachmentDto>();
        Assert.Equal(AttachmentScanStatus.NotScanned, a.ScanStatus);
    }
}

/// <summary>New workspace endpoints: saved views, profile, sorting, recent activity.</summary>
public class WorkspaceTests
{
    [Fact]
    public async Task Saved_views_are_private_validated_and_staff_only()
    {
        await using var app = new TestApp();
        var jordan = app.As(People.Jordan);
        var created = await (await jordan.PostJsonAsync("/api/saved-views", new { name = "Columbus printers", query = "?locationId=1&categoryId=2&sort=priority" }))
            .ReadAsync<SavedViewDto>();
        Assert.Equal("categoryId=2&locationId=1&sort=priority", created.Query);

        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PostJsonAsync("/api/saved-views", new { name = "Bad", query = "assignee=me&admin=true" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await jordan.PostJsonAsync("/api/saved-views", new { name = "Columbus printers", query = "view=open" })).StatusCode);
        Assert.Empty(await (await app.As(People.Sam).GetAsync("/api/saved-views")).ReadAsync<List<SavedViewDto>>());
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Sam).DeleteAsync($"/api/saved-views/{created.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync("/api/saved-views")).StatusCode);
        Assert.Single(await (await jordan.GetAsync("/api/saved-views")).ReadAsync<List<SavedViewDto>>());
    }

    [Fact]
    public async Task Profile_updates_only_change_the_callers_own_contact_details()
    {
        await using var app = new TestApp();
        var dana = app.As(People.Dana);
        Assert.Equal(HttpStatusCode.NoContent, (await dana.PutAsync("/api/me", AuthorizationTests.JsonContent("""{"phone":"ext 4410","locationId":2}"""))).StatusCode);
        var me = await (await dana.GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("ext 4410", me.Phone);
        Assert.Equal(2, me.LocationId);
        Assert.Equal("Requester", me.Role); // role can't be changed through the profile
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PutAsync("/api/me", AuthorizationTests.JsonContent("""{"locationId":999}"""))).StatusCode);
    }

    [Theory]
    [InlineData("number", "asc")] [InlineData("subject", null)] [InlineData("requester", "desc")] [InlineData("location", null)]
    [InlineData("priority", null)] [InlineData("status", "desc")] [InlineData("assignee", null)] [InlineData("created", "asc")]
    [InlineData("updated", null)] [InlineData("due", "desc")]
    public async Task Every_queue_column_sorts(string sort, string? dir)
    {
        await using var app = new TestApp();
        var dana = app.As(People.Dana);
        var a = await Tickets.CreateAsync(dana);
        var b = await Tickets.CreateAsync(dana, "ProductionOrShippingStopped");
        var url = $"/api/tickets?sort={sort}" + (dir is null ? "" : $"&dir={dir}");
        var page = await (await app.As(People.Jordan).GetAsync(url)).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Equal(2, page.TotalCount);
        if (sort == "number")
            Assert.Equal([a.Number, b.Number], page.Items.Select(i => i.Number));
        if (sort == "priority")
            Assert.Equal(TicketPriority.P1Critical, page.Items[0].Priority);
    }

    [Fact]
    public async Task Bad_sort_direction_is_rejected_and_dashboard_lists_recent_activity()
    {
        await using var app = new TestApp();
        var jordan = app.As(People.Jordan);
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.GetAsync("/api/tickets?sort=number&dir=sideways")).StatusCode);
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        await jordan.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null);
        var d = await (await jordan.GetAsync("/api/dashboard")).ReadAsync<DashboardDto>();
        Assert.Equal(t.Number, d.RecentActivity[0].TicketNumber);
        Assert.Contains("Assigned", d.RecentActivity[0].Description, StringComparison.Ordinal);
    }
}
