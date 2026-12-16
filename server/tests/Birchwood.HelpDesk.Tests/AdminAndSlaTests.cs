using System.Net;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Services;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Birchwood.HelpDesk.Tests;

public class AdminTests(TestApp app) : IClassFixture<TestApp>
{
    [Fact]
    public async Task The_last_administrator_cannot_be_demoted_or_deactivated()
    {
        var admin = app.As(People.Admin);
        var me = await (await admin.GetAsync("/api/me")).ReadAsync<MeDto>();
        var demote = await admin.PutAsync($"/api/admin/users/{me.Id}", AuthorizationTests.JsonContent("""{"role":"ITStaff"}"""));
        Assert.Equal(HttpStatusCode.BadRequest, demote.StatusCode);
        var deactivate = await admin.PutAsync($"/api/admin/users/{me.Id}", AuthorizationTests.JsonContent("""{"isActive":false}"""));
        Assert.Equal(HttpStatusCode.BadRequest, deactivate.StatusCode);
    }

    [Fact]
    public async Task Admin_promotes_a_person_who_can_then_be_assigned_and_demotion_unassigns_their_tickets()
    {
        var admin = app.As(People.Admin);
        var created = await (await admin.PostJsonAsync("/api/admin/users",
            new { email = "Riley.Brooks@birchwood-demo.test", displayName = "Riley Brooks", role = "ITStaff" })).ReadAsync<UserDto>();
        Assert.Equal("riley.brooks@birchwood-demo.test", created.Email);
        Assert.False(created.LinkedToEntra);

        // First sign-in links the pre-created record instead of creating a duplicate.
        var riley = app.CreateClient();
        riley.DefaultRequestHeaders.Add("X-Dev-User", "riley.brooks@birchwood-demo.test");
        var me = await (await riley.GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal(created.Id, me.Id);
        Assert.Equal("ITStaff", me.Role);

        var t = await Tickets.CreateAsync(app.As(People.Taylor));
        (await riley.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).EnsureSuccessStatusCode();

        (await admin.PutAsync($"/api/admin/users/{created.Id}", AuthorizationTests.JsonContent("""{"role":"Requester"}"""))).EnsureSuccessStatusCode();
        var after = await Tickets.GetAsync(admin, t.Number);
        Assert.Null(after.Assignee);
        Assert.Contains(after.Activity, a => a.Description.Contains("no longer IT staff", StringComparison.Ordinal));
        Assert.Equal(HttpStatusCode.Forbidden, (await riley.GetAsync("/api/dashboard")).StatusCode);
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'RoleChanged'") >= 1);
    }

    [Fact]
    public async Task Reference_data_is_managed_and_inactive_items_cannot_be_used()
    {
        var admin = app.As(People.Admin);
        var loc = await (await admin.PostJsonAsync("/api/admin/locations", new { name = "Cold Storage Annex", code = "CSA", sortOrder = 50 })).ReadAsync<ReferenceItemDto>();
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostJsonAsync("/api/admin/locations", new { name = "Cold Storage Annex" })).StatusCode);

        var lookups = await (await app.As(People.Dana).GetAsync("/api/lookups")).ReadAsync<LookupsDto>();
        Assert.Contains(lookups.Locations, l => l.Id == loc.Id);
        Assert.Equal(13, lookups.Categories.Count);
        Assert.Contains(lookups.Categories, c => c.Name == "Barcode Scanner" && c.IsProductionRelated);

        (await admin.PutAsync($"/api/admin/locations/{loc.Id}", AuthorizationTests.JsonContent("""{"name":"Cold Storage Annex","isActive":false}"""))).EnsureSuccessStatusCode();
        var r = await app.As(People.Dana).PostJsonAsync("/api/tickets", Tickets.NewTicket(locationId: loc.Id));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task SLA_policy_changes_apply_to_new_tickets()
    {
        var admin = app.As(People.Admin);
        (await admin.PutAsync("/api/admin/sla-policies/P4Low", AuthorizationTests.JsonContent(
            """{"name":"P4 Low","firstResponseMinutes":120,"resolutionMinutes":2880,"warningAtPercent":80}"""))).EnsureSuccessStatusCode();
        var t = await Tickets.CreateAsync(app.As(People.Chris), "GeneralRequest");
        Assert.Equal(TimeSpan.FromMinutes(2880), t.ResolutionDueAt - t.CreatedAt);

        var bad = await admin.PutAsync("/api/admin/sla-policies/P4Low", AuthorizationTests.JsonContent(
            """{"name":"P4 Low","firstResponseMinutes":500,"resolutionMinutes":100}"""));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    [Fact]
    public async Task IT_can_record_assets_and_see_associated_tickets()
    {
        var jordan = app.As(People.Jordan);
        var asset = await (await jordan.PostJsonAsync("/api/assets", new
        {
            computerName = "BW-NOR-WS-201", assetTag = "BW-000201", manufacturer = "Lenovo", model = "ThinkCentre M70q",
            deployedOn = "2019-01-15", warrantyExpiresOn = "2022-01-15", status = "Deployed",
        })).ReadAsync<AssetDto>();
        Assert.True(asset.RefreshEligible);
        Assert.True(asset.WarrantyExpired);
        Assert.Equal(HttpStatusCode.Conflict, (await jordan.PostJsonAsync("/api/assets", new { computerName = "X1", assetTag = "BW-000201" })).StatusCode);

        var t = await Tickets.CreateAsync(app.As(People.Taylor), asset: "BW-NOR-WS-201");
        var detail = await (await jordan.GetAsync($"/api/assets/{asset.Id}")).ReadAsync<AssetDetailDto>();
        Assert.Contains(detail.Tickets, x => x.Number == t.Number);
    }
}

public class SlaMonitorTests(TestApp app) : IClassFixture<TestApp>
{
    [Fact]
    public async Task Warns_once_when_a_ticket_nears_its_deadline_and_escalates_unassigned_P1s()
    {
        var p3 = await Tickets.CreateAsync(app.As(People.Dana));                                 // 3 days, warn at 80%
        var p1 = await Tickets.CreateAsync(app.As(People.Chris), "ProductionOrShippingStopped"); // escalate if unassigned after 10 min

        var start = app.Clock.Now;
        try
        {
            Assert.Equal((0, 0), await RunAsync());

            app.Clock.Advance(TimeSpan.FromMinutes(11));
            var (_, escalations) = await RunAsync();
            Assert.Equal(1, escalations);

            app.Clock.Advance(TimeSpan.FromHours(3 * 24 * 0.8));
            var (warnings, again) = await RunAsync();
            Assert.True(warnings >= 2);   // both tickets passed their warning point
            Assert.Equal(0, again);       // escalation fires only once
            Assert.Equal((0, 0), await RunAsync());
        }
        finally { app.Clock.Now = start; }

        var events = await app.WithDbAsync(db => db.Notifications
            .Where(n => n.Ticket!.Number == p1.Number || n.Ticket!.Number == p3.Number)
            .Select(n => n.Event).ToListAsync());
        Assert.Contains(NotificationEvent.Escalated, events);
        Assert.Contains(NotificationEvent.SlaDeadlineApproaching, events);

        // SLA warnings are internal: IT sees them, the requester doesn't.
        Assert.Contains((await Tickets.GetAsync(app.As(People.Jordan), p3.Number)).Activity, a => a.Type == ActivityType.SlaWarning);
        Assert.DoesNotContain((await Tickets.GetAsync(app.As(People.Dana), p3.Number)).Activity, a => a.Type == ActivityType.SlaWarning);
    }

    [Fact]
    public async Task Overdue_tickets_show_on_the_dashboard()
    {
        var t = await Tickets.CreateAsync(app.As(People.Taylor), "MultipleEmployeesAffected"); // 8h
        var start = app.Clock.Now;
        try
        {
            app.Clock.Advance(TimeSpan.FromHours(9));
            var list = await (await app.As(People.Jordan).GetAsync("/api/tickets?view=overdue&pageSize=100")).ReadAsync<PagedResult<TicketSummaryDto>>();
            Assert.Contains(list.Items, x => x.Number == t.Number && x.IsOverdue);
            Assert.True((await (await app.As(People.Jordan).GetAsync("/api/dashboard")).ReadAsync<DashboardDto>()).Overdue >= 1);
        }
        finally { app.Clock.Now = start; }
    }

    private async Task<(int, int)> RunAsync()
    {
        await using var scope = app.Services.CreateAsyncScope();
        return await SlaMonitor.RunOnceAsync(scope.ServiceProvider, CancellationToken.None);
    }
}

public class RateLimitTests
{
    [Fact]
    public async Task Excess_writes_get_429()
    {
        await using var app = new TestApp(new() { ["RateLimiting:WritesPerMinute"] = "3" });
        var dana = app.As(People.Dana);
        var codes = new List<HttpStatusCode>();
        for (var i = 0; i < 5; i++) codes.Add((await dana.PostJsonAsync("/api/tickets", Tickets.NewTicket())).StatusCode);
        Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Created, HttpStatusCode.Created, HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests], codes);
        // Limits are per person: someone else is unaffected.
        Assert.Equal(HttpStatusCode.Created, (await app.As(People.Chris).PostJsonAsync("/api/tickets", Tickets.NewTicket())).StatusCode);
    }

    [Fact]
    public async Task OpenAPI_document_is_available_when_enabled()
    {
        await using var app = new TestApp(new() { ["OpenApi:Enabled"] = "true" });
        var r = await app.Anonymous().GetAsync("/openapi/v1.json");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Contains("/api/tickets/{number}", await r.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }
}
