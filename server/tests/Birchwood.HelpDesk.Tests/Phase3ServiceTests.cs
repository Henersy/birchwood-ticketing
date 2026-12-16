#pragma warning disable CA1861 // test data arrays
using System.Net;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Services;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Birchwood.HelpDesk.Tests.Phase3TicketTests;

namespace Birchwood.HelpDesk.Tests;

/// <summary>Phase 3: incidents, the service catalogue and approvals.</summary>
public class IncidentAndApprovalTests(TestApp app) : IClassFixture<TestApp>
{
    private const string Morgan = "morgan.blake";   // Dana's fictional manager
    private const string Riley = "riley.chen";      // Chris's fictional manager

    private async Task<IncidentDetailDto> Declare(object body) =>
        await (await app.As(People.Jordan).PostJsonAsync("/api/incidents", body)).ReadAsync<IncidentDetailDto>();

    [Fact]
    public async Task Incidents_link_tickets_and_employees_see_only_public_updates()
    {
        var dana = await Tickets.CreateAsync(app.As(People.Dana));
        var chris = await Tickets.CreateAsync(app.As(People.Chris));
        var inc = await Declare(new
        {
            title = "ERP unavailable at all sites", description = "Order entry and shipping confirmations failing.", isMajor = true, priority = "P1Critical",
            categoryId = 9, locationIds = new[] { 1, 3 }, affectedProductionLines = "Line 3, Dock doors", businessImpact = "Shipping stopped at Kenosha",
            ticketNumbers = new[] { dana.Number },
        });
        Assert.StartsWith("INC-", inc.Summary.DisplayNumber, StringComparison.Ordinal);
        Assert.True(inc.Summary.IsMajor);
        Assert.Equal(2, inc.Summary.Locations.Count);
        Assert.Single(inc.Tickets);

        (await app.As(People.Jordan).PostJsonAsync($"/api/incidents/{inc.Summary.Number}/tickets", new { ticketNumbers = new[] { chris.Number } })).EnsureSuccessStatusCode();
        (await app.As(People.Jordan).PostJsonAsync($"/api/incidents/{inc.Summary.Number}/updates", new { body = "Vendor confirmed a database failover is in progress.", isPublic = true }))
            .EnsureSuccessStatusCode();
        (await app.As(People.Jordan).PostJsonAsync($"/api/incidents/{inc.Summary.Number}/updates", new { body = "INTERNAL: vendor case 4471, call Pat at home", isPublic = false }))
            .EnsureSuccessStatusCode();

        var mine = await Tickets.GetAsync(app.As(People.Dana), dana.Number);
        var brief = Assert.IsType<IncidentBriefDto>(mine.Extras.Incident);
        Assert.Equal(inc.Summary.Number, brief.Number);
        Assert.Contains(brief.PublicUpdates, u => u.Body.Contains("failover", StringComparison.Ordinal));
        Assert.DoesNotContain(brief.PublicUpdates, u => u.Body.Contains("INTERNAL", StringComparison.Ordinal));
        // Nothing about the other employee's ticket reaches Dana.
        var json = System.Text.Json.JsonSerializer.Serialize(mine, TestApp.Json);
        Assert.DoesNotContain(chris.DisplayNumber, json, StringComparison.Ordinal);
        Assert.DoesNotContain("Chris", json, StringComparison.Ordinal);
        Assert.DoesNotContain("vendor case", json, StringComparison.Ordinal);
        var danaNotes = await (await app.As(People.Dana).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        Assert.DoesNotContain(danaNotes.Items, n => (n.Title + n.Body).Contains("INTERNAL", StringComparison.Ordinal));

        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync($"/api/incidents/{inc.Summary.Number}")).StatusCode);
        var list = await (await app.As(People.Sam).GetAsync("/api/incidents?status=active")).ReadAsync<PagedResult<IncidentSummaryDto>>();
        Assert.Contains(list.Items, i => i.Number == inc.Summary.Number && i.LinkedTickets == 2);
        // Linked tickets show their incident in the IT queue.
        var q = await (await app.As(People.Sam).GetAsync($"/api/tickets?incident={inc.Summary.Number}")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Equal(2, q.TotalCount);
    }

    [Fact]
    public async Task Incident_lifecycle_requires_resolution_summary_and_review_and_detects_concurrent_edits()
    {
        var inc = await Declare(new { title = "Zebra printers offline in Norcross", description = "All label printers lost network.", isMajor = true, locationIds = new[] { 2 } });
        var n = inc.Summary.Number;
        var jordan = app.As(People.Jordan);
        var sam = app.As(People.Sam);

        var v1 = inc.RowVersion;
        var edited = await (await jordan.PatchJsonAsync($"/api/incidents/{n}", new { rowVersion = v1, status = "Identified", rootCause = "Switch firmware" }))
            .ReadAsync<IncidentDetailDto>();
        // Sam still holds the old version: refused, not silently overwritten.
        Assert.Equal(HttpStatusCode.Conflict, (await sam.PatchJsonAsync($"/api/incidents/{n}", new { rowVersion = v1, rootCause = "Power" })).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PatchJsonAsync($"/api/incidents/{n}", new { rowVersion = edited.RowVersion, status = "Resolved" })).StatusCode);
        var resolved = await (await jordan.PatchJsonAsync($"/api/incidents/{n}",
            new { rowVersion = edited.RowVersion, status = "Resolved", resolutionSummary = "Rolled back switch firmware." })).ReadAsync<IncidentDetailDto>();
        Assert.NotNull(resolved.Summary.ResolvedAt);
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PatchJsonAsync($"/api/incidents/{n}", new { rowVersion = resolved.RowVersion, status = "Closed" })).StatusCode);
        var reviewed = await (await jordan.PatchJsonAsync($"/api/incidents/{n}",
            new { rowVersion = resolved.RowVersion, postIncidentReview = "Firmware updates now go through change review.", reviewCompleted = true })).ReadAsync<IncidentDetailDto>();
        Assert.NotNull(reviewed.ReviewCompletedAt);
        var closed = await (await jordan.PatchJsonAsync($"/api/incidents/{n}", new { rowVersion = reviewed.RowVersion, status = "Closed" })).ReadAsync<IncidentDetailDto>();
        Assert.Equal(IncidentStatus.Closed, closed.Summary.Status);
        Assert.True(closed.Timeline.Count >= 4);
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PostJsonAsync("/api/incidents", new { title = "x", description = "y" })).StatusCode);
    }

    // ---------- Service catalogue and approvals ----------

    private async Task<CatalogItemDto> Item(string key) =>
        (await (await app.As(People.Dana).GetAsync("/api/catalog")).ReadAsync<List<CatalogItemDto>>()).Single(i => i.Key == key);

    [Fact]
    public async Task Catalog_has_the_request_types_with_their_own_fields()
    {
        var items = await (await app.As(People.Taylor).GetAsync("/api/catalog")).ReadAsync<List<CatalogItemDto>>();
        Assert.Equal(13, items.Count); // the 12 standard requests plus the IT Personnel Change Form
        Assert.Equal("it-change-form", items[0].Key); // shown first
        Assert.Contains(items, i => i.Key == "offboarding" && i.ApprovalStages.Count == 2);
        Assert.Contains(items, i => i.Key == "password-reset" && i.ApprovalStages.Count == 0);
        Assert.All(items, i => Assert.NotEmpty(i.Fields));
    }

    [Fact]
    public async Task IT_change_form_checks_its_answers_and_takes_the_signed_form_as_an_attachment()
    {
        var form = await Item("it-change-form");
        var dana = app.As(People.Dana);
        object Answers(string software) => new
        {
            requestTypeId = form.Id, locationId = 2,
            answers = new Dictionary<string, string?>
            {
                ["changeType"] = "New hire", ["effectiveDate"] = "2026-12-21", ["employeeName"] = "Casey Fictional", ["division"] = "Norcross",
                ["computer"] = "Existing computer", ["phone"] = "Existing phone", ["extension"] = "1234", ["software"] = software,
            },
        };

        // Software must come from the offered list; several are sent one per line.
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PostJsonAsync("/api/catalog/requests", Answers("Microsoft Office\nSolitaire"))).StatusCode);
        // Required: type of change, effective date and employee name.
        var missing = await dana.PostJsonAsync("/api/catalog/requests", new { requestTypeId = form.Id, locationId = 2, answers = new Dictionary<string, string?> { ["changeType"] = "New hire" } });
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);

        var t = await (await dana.PostJsonAsync("/api/catalog/requests", Answers("Microsoft Office\nVPN\nMicrosoft Office"))).ReadAsync<TicketDetailDto>();
        Assert.Equal("IT Personnel Change Form: New hire", t.Subject);
        Assert.Contains("Software needed: Microsoft Office, VPN", t.Description, StringComparison.Ordinal);
        Assert.Contains("Employee name: Casey Fictional", t.Description, StringComparison.Ordinal);
        Assert.Equal(TicketStatus.Open, t.Status); // no approval stages by default: the signed form is the approval

        // The signed paper form (PDF scan or photo) is attached to the request.
        byte[] pdf = [.. "%PDF-1.7\n"u8.ToArray(), .. new byte[512]];
        var up = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("IT change form - signed.pdf", pdf));
        Assert.Equal(HttpStatusCode.Created, up.StatusCode);
        var staffView = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        Assert.Contains(staffView.Attachments, a => a.FileName.EndsWith(".pdf", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Requests_without_approval_go_straight_to_IT_and_answers_are_validated()
    {
        var pw = await Item("password-reset");
        var bad = await app.As(People.Dana).PostJsonAsync("/api/catalog/requests",
            new { requestTypeId = pw.Id, locationId = 1, answers = new Dictionary<string, string?> { ["account"] = "Bank account", ["callback"] = "555-0100" } });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var extra = await app.As(People.Dana).PostJsonAsync("/api/catalog/requests",
            new { requestTypeId = pw.Id, locationId = 1, answers = new Dictionary<string, string?> { ["account"] = "ERP", ["callback"] = "x", ["approveMe"] = "true" } });
        Assert.Equal(HttpStatusCode.BadRequest, extra.StatusCode);

        var t = await (await app.As(People.Dana).PostJsonAsync("/api/catalog/requests",
            new { requestTypeId = pw.Id, locationId = 1, answers = new Dictionary<string, string?> { ["account"] = "ERP", ["callback"] = "555-0100" } }))
            .ReadAsync<TicketDetailDto>();
        Assert.Equal(ApprovalState.None, t.Extras.Request?.ApprovalState);
        Assert.Contains(t.Extras.Request!.Answers, a => a.Key == "account" && a.Value == "ERP");
        Assert.Contains("verifies your identity", t.Extras.Request.FulfilmentNote ?? "", StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Multi_stage_approval_is_enforced_by_the_server()
    {
        var folder = await Item("shared-folder");
        var t = await (await app.As(People.Dana).PostJsonAsync("/api/catalog/requests", new
        {
            requestTypeId = folder.Id, locationId = 1,
            answers = new Dictionary<string, string?> { ["folder"] = @"\\demo-files\Production\Schedules", ["access"] = "Read only", ["reason"] = "Weekly line schedule" },
        })).ReadAsync<TicketDetailDto>();
        Assert.Equal(ApprovalState.Pending, t.Extras.Request!.ApprovalState);
        Assert.True(t.Extras.Sla.IsPaused || !t.IsOverdue); // waiting for approval pauses the SLA by default
        var stage1 = t.Extras.Request.Approvals.Single(a => a.StageOrder == 1);
        Assert.Equal("Morgan Blake", stage1.Approver.Name);
        Assert.False(stage1.CanDecide); // Dana can see it but not decide

        // IT can't work around a pending approval.
        var staff = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await app.As(People.Jordan).PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = staff.RowVersion, status = "Resolved", resolutionNotes = "done" })).StatusCode);
        // The requester can't approve their own request; another manager can't decide it; stage 2 can't be decided early.
        // (Someone else's approval looks exactly like a missing one.)
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Dana).PostJsonAsync($"/api/approvals/{stage1.Id}/decision", new { approve = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(Riley).PostJsonAsync($"/api/approvals/{stage1.Id}/decision", new { approve = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Jordan).PostJsonAsync($"/api/approvals/{stage1.Id}/decision", new { approve = true })).StatusCode);
        var stage2 = t.Extras.Request.Approvals.First(a => a.StageOrder == 2);
        var early = await app.As(People.Admin).PostJsonAsync($"/api/approvals/{stage2.Id}/decision", new { approve = true });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AccessDenied' AND EntityType = 'TicketApproval'") >= 1);

        // Morgan sees it in his list (with just the request details) and approves.
        var morganList = await (await app.As(Morgan).GetAsync("/api/approvals")).ReadAsync<List<MyApprovalDto>>();
        var mine = Assert.Single(morganList, a => a.TicketNumber == t.Number);
        Assert.Equal("Dana Whitfield", mine.Requester.Name);
        Assert.Contains(mine.Answers, a => a.Key == "folder");
        Assert.True((await (await app.As(Morgan).GetAsync("/api/me")).ReadAsync<MeDto>()).HasApprovals);
        // Morgan still can't read the ticket itself.
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(Morgan).GetAsync($"/api/tickets/{t.Number}")).StatusCode);
        (await app.As(Morgan).PostJsonAsync($"/api/approvals/{stage1.Id}/decision", new { approve = true, comment = "OK for schedules" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await app.As(Morgan).PostJsonAsync($"/api/approvals/{stage1.Id}/decision", new { approve = false, comment = "changed my mind" })).StatusCode);

        // Stage 2: any Administrator; the first decision wins and the others are cancelled.
        var afterStage1 = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Equal(ApprovalState.Pending, afterStage1.Extras.Request!.ApprovalState);
        var adminStage = afterStage1.Extras.Request.Approvals.Single(a => a.StageOrder == 2 && a.Decision == ApprovalDecision.Pending);
        (await app.As(People.Admin).PostJsonAsync($"/api/approvals/{adminStage.Id}/decision", new { approve = true })).EnsureSuccessStatusCode();
        var done = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Equal(ApprovalState.Approved, done.Extras.Request!.ApprovalState);
        Assert.False(done.Extras.Sla.IsPaused);
        // Now IT can work it. Nothing was changed in any company system: it's a ticket for IT to fulfil by hand.
        var s2 = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        (await app.As(People.Jordan).PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = s2.RowVersion, status = "InProgress" })).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Rejection_needs_a_reason_and_closes_the_request()
    {
        var net = await Item("network-access");
        var t = await (await app.As(People.Chris).PostJsonAsync("/api/catalog/requests", new
        {
            requestTypeId = net.Id, locationId = 3, answers = new Dictionary<string, string?> { ["accessType"] = "VPN (remote access)", ["reason"] = "Work from home" },
        })).ReadAsync<TicketDetailDto>();
        var a = t.Extras.Request!.Approvals.Single(x => x.StageOrder == 1);
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(Riley).PostJsonAsync($"/api/approvals/{a.Id}/decision", new { approve = false })).StatusCode);
        (await app.As(Riley).PostJsonAsync($"/api/approvals/{a.Id}/decision", new { approve = false, comment = "Not needed for this role" })).EnsureSuccessStatusCode();
        var after = await Tickets.GetAsync(app.As(People.Chris), t.Number);
        Assert.Equal(ApprovalState.Rejected, after.Extras.Request!.ApprovalState);
        Assert.Equal(TicketStatus.Closed, after.Status);
        Assert.Contains("Not needed for this role", after.ResolutionNotes ?? "", StringComparison.Ordinal);
        Assert.All(after.Extras.Request.Approvals.Where(x => x.StageOrder == 2), x => Assert.Equal(ApprovalDecision.Cancelled, x.Decision));
        // A rejected request can't be reopened into work by changing the status.
        var staff = await Tickets.GetAsync(app.As(People.Sam), t.Number);
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(People.Sam).PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = staff.RowVersion, status = "InProgress" })).StatusCode);
    }

    [Fact]
    public async Task Administrators_configure_request_fields_and_approvers()
    {
        var types = await (await app.As(People.Admin).GetAsync("/api/admin/request-types")).ReadAsync<List<RequestTypeAdminDto>>();
        var printer = types.Single(t => t.Item.Key == "printer-setup");
        var morganId = await app.WithDbAsync(db => db.Users.Where(u => u.Email.StartsWith(Morgan)).Select(u => u.Id).FirstAsync());
        var body = new
        {
            name = printer.Item.Name, description = printer.Item.Description, categoryId = printer.Item.CategoryId, isActive = true,
            fulfilmentNote = printer.Item.FulfilmentNote,
            fields = printer.Item.Fields.Append(new CatalogFieldDto("labelSize", "Label size", "select", true, ["4x6", "2x1"], null)).ToList(),
            stages = new[] { new { name = "Production manager", approverKind = "SpecificUser", approverUserId = (int?)morganId } },
        };
        var updated = await (await app.As(People.Admin).PutAsync($"/api/admin/request-types/{printer.Item.Id}", JsonBody(body))).ReadAsync<RequestTypeAdminDto>();
        Assert.Contains(updated.Item.Fields, f => f.Key == "labelSize");
        Assert.Equal("Morgan Blake", Assert.Single(updated.Stages).ApproverUser?.Name);

        var badFields = new { body.name, body.description, body.categoryId, body.isActive, body.fulfilmentNote,
            fields = new[] { new CatalogFieldDto("a b", "Bad key", "text", false, null, null) }, body.stages };
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(People.Admin).PutAsync($"/api/admin/request-types/{printer.Item.Id}", JsonBody(badFields))).StatusCode);
    }
}

/// <summary>Phase 3: business-hours SLA calendars, pausing, breach history and escalation rules.</summary>
public class SlaCalendarTests
{
    private static readonly TimeZoneInfo Chicago = SlaService.FindZone("America/Chicago");
    private static WorkingCalendar Weekdays(params DateOnly[] holidays) =>
        new(Chicago, Enum.GetValues<DayOfWeek>().Where(d => d is not DayOfWeek.Saturday and not DayOfWeek.Sunday).Select(d => (d, 7 * 60, 17 * 60)), holidays);

    private static DateTimeOffset Local(int y, int m, int d, int h, int min = 0) =>
        new(new DateTime(y, m, d, h, min, 0), Chicago.GetUtcOffset(new DateTime(y, m, d, h, min, 0)));

    [Fact]
    public void Working_minutes_skip_nights_weekends_and_holidays()
    {
        var cal = Weekdays(new DateOnly(2026, 12, 25));
        // Friday 4 pm + 2 working hours = Monday 8 am.
        Assert.Equal(Local(2026, 12, 14, 8), cal.AddWorkingMinutes(Local(2026, 12, 11, 16), 120));
        // Thursday 24 Dec 4 pm + 2 hours: Christmas Day is skipped, so Monday 28 Dec 8 am.
        Assert.Equal(Local(2026, 12, 28, 8), cal.AddWorkingMinutes(Local(2026, 12, 24, 16), 120));
        // Saturday start counts from Monday 7 am.
        Assert.Equal(Local(2026, 12, 14, 7, 30), cal.AddWorkingMinutes(Local(2026, 12, 12, 10), 30));
        Assert.Equal(120, cal.WorkingMinutesBetween(Local(2026, 12, 11, 16), Local(2026, 12, 14, 8)), 3);
    }

    [Fact]
    public void Daylight_saving_changes_do_not_break_the_calendar()
    {
        var cal = Weekdays();
        // US clocks change on Sunday 8 March 2026; Friday 4 pm + 2 h is still Monday 8 am local.
        Assert.Equal(Local(2026, 3, 9, 8), cal.AddWorkingMinutes(Local(2026, 3, 6, 16), 120));
    }

    [Fact]
    public async Task Business_hours_policies_and_pausing_change_due_dates_but_P1_stays_continuous()
    {
        await using var app = new TestApp();
        app.Clock.Now = Local(2026, 12, 11, 16); // Friday 4 pm, Columbus (default schedule 7:00-17:00 Mon-Fri)
        var admin = app.As(People.Admin);
        var p3 = (await (await admin.GetAsync("/api/admin/sla-policies")).ReadAsync<List<SlaPolicyDto>>()).Single(p => p.Priority == TicketPriority.P3Medium);
        Assert.Equal(SlaCalendarMode.Continuous, p3.CalendarMode); // the demonstration default is round-the-clock
        (await admin.PutAsync("/api/admin/sla-policies/P3Medium", JsonBody(new
        {
            p3.Name, firstResponseMinutes = 120, resolutionMinutes = 600, p3.WarningAtPercent, p3.EscalateIfUnassignedMinutes, p3.EscalationContact,
            p3.NotifyImmediately, calendarMode = "BusinessHours", pauseWhileWaitingOnRequester = true,
        }))).EnsureSuccessStatusCode();

        var t = await Tickets.CreateAsync(app.As(People.Dana));
        Assert.Equal(Local(2026, 12, 14, 8), t.FirstResponseDueAt); // over the weekend
        var p1 = await Tickets.CreateAsync(app.As(People.Dana), "ProductionOrShippingStopped");
        Assert.Equal(TimeSpan.FromMinutes(15), p1.FirstResponseDueAt - p1.CreatedAt); // critical incidents ignore office hours

        // Waiting on the requester pauses the clock; the ticket can't go overdue while paused.
        var jordan = app.As(People.Jordan);
        var s = await Tickets.GetAsync(jordan, t.Number);
        (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = s.RowVersion, status = "WaitingOnRequester" })).EnsureSuccessStatusCode();
        app.Clock.Advance(TimeSpan.FromDays(10));
        var paused = await Tickets.GetAsync(jordan, t.Number);
        Assert.True(paused.Extras.Sla.IsPaused);
        Assert.False(paused.IsOverdue);
        var overdue = await (await jordan.GetAsync("/api/tickets?view=overdue")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.DoesNotContain(overdue.Items, i => i.Number == t.Number);

        // The employee replies: the clock resumes and due dates move forward by the working time that was left.
        (await app.As(People.Dana).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Here is the photo you asked for." })).EnsureSuccessStatusCode();
        var resumed = await Tickets.GetAsync(jordan, t.Number);
        Assert.False(resumed.Extras.Sla.IsPaused);
        Assert.True(resumed.ResolutionDueAt > app.Clock.Now);
        Assert.Contains(resumed.Extras.Sla.Events, e => e.Kind == SlaEventKind.Paused);
        Assert.Contains(resumed.Extras.Sla.Events, e => e.Kind == SlaEventKind.Resumed);
    }

    [Fact]
    public async Task Schedules_holidays_and_escalation_rules_are_configurable_and_validated()
    {
        await using var app = new TestApp();
        var admin = app.As(People.Admin);
        var schedules = await (await admin.GetAsync("/api/admin/schedules")).ReadAsync<List<ScheduleDto>>();
        var std = Assert.Single(schedules);
        Assert.Contains("demonstration default", std.Name, StringComparison.OrdinalIgnoreCase);

        var night = await (await admin.PostJsonAsync("/api/admin/schedules", new
        {
            name = "Norcross two shifts", timeZone = "America/Chicago", isDefault = false,
            days = Enumerable.Range(1, 5).Select(d => new { dayOfWeek = (DayOfWeek)d, startMinute = 5 * 60, endMinute = 23 * 60 }).ToArray(),
        })).ReadAsync<ScheduleDto>();
        (await admin.PutAsync("/api/admin/locations/2/schedule", JsonBody(new { scheduleId = night.Id }))).EnsureSuccessStatusCode();
        (await admin.PostJsonAsync($"/api/admin/schedules/{night.Id}/holidays", new { date = "2026-12-25", name = "Christmas Day" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostJsonAsync($"/api/admin/schedules/{night.Id}/holidays", new { date = "2026-12-25", name = "Again" })).StatusCode);
        var reread = (await (await admin.GetAsync("/api/admin/schedules")).ReadAsync<List<ScheduleDto>>()).Single(s => s.Id == night.Id);
        Assert.Contains(reread.Locations, l => l.Id == 2);
        Assert.Single(reread.Holidays);

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/admin/schedules",
            new { name = "Bad", timeZone = "Mars/Olympus", days = new[] { new { dayOfWeek = 1, startMinute = 0, endMinute = 60 } } })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/admin/schedules",
            new { name = "Overlap", timeZone = "UTC", days = new[] { new { dayOfWeek = 1, startMinute = 0, endMinute = 600 }, new { dayOfWeek = 1, startMinute = 500, endMinute = 700 } } })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/admin/escalation-rules",
            new { name = "Bad percent", trigger = "ResolutionPercent", threshold = 500 })).StatusCode);
    }

    [Fact]
    public async Task Escalation_rules_and_breaches_fire_once_and_are_kept_in_history()
    {
        await using var app = new TestApp();
        var admin = app.As(People.Admin);
        var rule = await (await admin.PostJsonAsync("/api/admin/escalation-rules", new
        {
            name = "P3 half-way, tell the IT lead", priority = "P3Medium", trigger = "ResolutionPercent", threshold = 50,
            notifyContact = "it-lead@birchwood-demo.test", notifyAssignee = true,
        })).ReadAsync<EscalationRuleDto>();

        var t = await Tickets.CreateAsync(app.As(People.Dana)); // P3: 3 days, continuous
        (await app.As(People.Jordan).PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).EnsureSuccessStatusCode();
        async Task<(int W, int E)> Run()
        {
            await using var scope = app.Services.CreateAsyncScope();
            return await SlaMonitor.RunOnceAsync(scope.ServiceProvider, CancellationToken.None);
        }
        Assert.Equal((0, 0), await Run());
        app.Clock.Advance(TimeSpan.FromHours(37)); // just past half of 72 hours
        Assert.Equal(1, (await Run()).E);
        Assert.Equal(0, (await Run()).E); // once only
        app.Clock.Advance(TimeSpan.FromHours(40)); // past the deadline
        await Run();
        await Run();

        var staff = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        Assert.Equal(1, staff.Extras.Sla.EscalationLevel);
        Assert.True(staff.Extras.Sla.ResolutionBreached);
        Assert.Single(staff.Extras.Sla.Events, e => e.Kind == SlaEventKind.Breached && e.Target == SlaTarget.Resolution);
        Assert.Single(staff.Extras.Sla.Events, e => e.Kind == SlaEventKind.Escalated);
        var jordanNotes = await (await app.As(People.Jordan).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        Assert.Contains(jordanNotes.Items, n => n.Kind == InAppKind.Escalated && n.Title.Contains(rule.Name, StringComparison.Ordinal));
        Assert.True(await app.WithDbAsync(db => db.Notifications.AnyAsync(n => n.RecipientAddress == "it-lead@birchwood-demo.test")));
        var breaches = await (await app.As(People.Sam).GetAsync("/api/sla-events?kind=Breached")).ReadAsync<PagedResult<Birchwood.HelpDesk.Api.Endpoints.SlaHistoryDto>>();
        Assert.Contains(breaches.Items, b => b.TicketNumber == t.Number);
        // The employee sees none of this.
        var dana = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Empty(dana.Extras.Sla.Events);
        Assert.Equal(0, dana.Extras.Sla.EscalationLevel);
    }
}

/// <summary>Phase 3: directory role precedence. Local role changes can never exceed what the configuration allows.</summary>
public class RolePrecedenceTests
{
    [Fact]
    public async Task MaxLocalRole_caps_in_app_roles_including_ones_already_stored()
    {
        await using var app = new TestApp(new() { ["Authorization:MaxLocalRole"] = "ITStaff" });
        var admin = await app.WithDbAsync(db => db.Users.FirstAsync(u => u.Email.StartsWith(People.Admin)));
        // Alex's stored Administrator role is capped: without a directory grant, they are IT Staff only.
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Admin).GetAsync("/api/admin/users")).StatusCode);
        var me = await (await app.As(People.Admin).GetAsync("/api/me")).ReadAsync<MeDto>();
        Assert.Equal("ITStaff", me.Role);
        Assert.Equal(AppRole.Administrator, (AppRole)admin.RoleId);
    }

    [Fact]
    public async Task With_directory_roles_local_staff_roles_grant_nothing_anywhere()
    {
        await using var app = new TestApp(new() { ["Authorization:RoleSource"] = "Directory" });
        // Jordan and Sam hold IT Staff locally, Alex Administrator, but nobody has a directory grant (dev sign-in sends no groups).
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Sam).GetAsync("/api/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Admin).GetAsync("/api/admin/users")).StatusCode);
        var opts = new RoleMappingOptions { RoleSource = RoleSource.Directory };
        Assert.Equal(0, await app.WithDbAsync(db => UserProvisioning.WhereStaff(db.Users, opts).CountAsync()));
    }

    [Fact]
    public async Task Staff_queries_follow_the_same_precedence_as_sign_in()
    {
        await using var app = new TestApp();
        await app.WithDbAsync(async db =>
        {
            // Taylor: a directory IT Staff grant. Jordan: local IT Staff only. Alex: local Administrator only.
            (await db.Users.FirstAsync(x => x.Email.StartsWith(People.Taylor))).DirectoryRole = AppRole.ITStaff;
            return await db.SaveChangesAsync();
        });
        async Task<List<string>> Staff(RoleMappingOptions o, AppRole min = AppRole.ITStaff) =>
            await app.WithDbAsync(db => UserProvisioning.WhereStaff(db.Users, o, min).OrderBy(u => u.Email).Select(u => u.Email).ToListAsync());
        static string E(string p) => Birchwood.HelpDesk.Api.Data.DevelopmentSeed.Email(p);

        var combined = await Staff(new RoleMappingOptions());
        Assert.Contains(E(People.Jordan), combined);
        Assert.Contains(E(People.Taylor), combined);
        var directory = await Staff(new RoleMappingOptions { RoleSource = RoleSource.Directory });
        Assert.Equal([E(People.Taylor)], directory);
        // A cap of IT Staff: local roles can still make technicians, but never Administrators.
        var capped = new RoleMappingOptions { MaxLocalRole = AppRole.ITStaff };
        Assert.Contains(E(People.Admin), await Staff(capped));
        Assert.Empty(await Staff(capped, AppRole.Administrator));
        // A cap of Requester: only the directory grants anything.
        Assert.Equal([E(People.Taylor)], await Staff(new RoleMappingOptions { MaxLocalRole = AppRole.Requester }));
        // And EffectiveRole agrees with the query for each person.
        var users = await app.WithDbAsync(db => db.Users.AsNoTracking().ToListAsync());
        foreach (var o in new[] { new RoleMappingOptions(), new RoleMappingOptions { RoleSource = RoleSource.Directory }, capped })
        {
            var expected = users.Where(u => UserProvisioning.EffectiveRole(u, u.DirectoryRole, o) >= AppRole.ITStaff).Select(u => u.Email).Order().ToList();
            Assert.Equal(expected, await Staff(o));
        }
    }
}

/// <summary>Phase 3: real-time updates through SignalR. Messages carry numbers only and go only to people allowed to see the change.</summary>
public class RealtimeTests(TestApp app) : IClassFixture<TestApp>
{
    private HubConnection Connect(string who) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(app.Server.BaseAddress, HelpDeskHub.Path), o =>
            {
                o.Transports = HttpTransportType.LongPolling;
                o.HttpMessageHandlerFactory = _ => app.Server.CreateHandler();
                o.Headers[Birchwood.HelpDesk.Api.Auth.DevAuthHandler.UserHeader] = Birchwood.HelpDesk.Api.Data.DevelopmentSeed.Email(who);
            })
            .Build();

    private sealed class Inbox
    {
        public readonly List<(string Event, int Number)> Items = [];
        public void Attach(HubConnection c)
        {
            foreach (var e in new[] { "ticketChanged", "myTicketChanged", "incidentChanged" })
                c.On<System.Text.Json.JsonElement>(e, p => { lock (Items) Items.Add((e, p.TryGetProperty("number", out var n) ? n.GetInt32() : 0)); });
            c.On<System.Text.Json.JsonElement>("notification", _ => { lock (Items) Items.Add(("notification", 0)); });
        }
        public bool Has(string e, int n) { lock (Items) return Items.Any(i => i.Event == e && i.Number == n); }
        public bool Any(int n) { lock (Items) return Items.Any(i => i.Number == n); }
    }

    private static async Task Eventually(Func<bool> condition, int ms = 8000)
    {
        var until = DateTime.UtcNow.AddMilliseconds(ms);
        while (!condition())
        {
            if (DateTime.UtcNow > until) throw new Xunit.Sdk.XunitException("Timed out waiting for a real-time message.");
            await Task.Delay(100);
        }
    }

    [Fact]
    public async Task Requesters_get_signals_for_their_own_public_changes_only()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        await using var dana = Connect(People.Dana);
        await using var chris = Connect(People.Chris);
        await using var jordan = Connect(People.Jordan);
        Inbox danaIn = new(), chrisIn = new(), jordanIn = new();
        danaIn.Attach(dana); chrisIn.Attach(chris); jordanIn.Attach(jordan);
        await Task.WhenAll(dana.StartAsync(), chris.StartAsync(), jordan.StartAsync());

        Assert.True(await dana.InvokeAsync<bool>("WatchTicket", t.Number));
        Assert.False(await chris.InvokeAsync<bool>("WatchTicket", t.Number));      // not his ticket
        Assert.False(await chris.InvokeAsync<bool>("WatchTicket", 99999999));      // missing looks the same

        // Internal note: IT is told, the employee is not.
        (await app.As(People.Sam).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "internal", isInternal = true })).EnsureSuccessStatusCode();
        await Eventually(() => jordanIn.Has("ticketChanged", t.Number));
        await Task.Delay(1500);
        Assert.False(danaIn.Any(t.Number));

        // Public reply: the employee is told too; another employee never is.
        (await app.As(People.Sam).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Can you restart it?" })).EnsureSuccessStatusCode();
        await Eventually(() => danaIn.Has("myTicketChanged", t.Number));
        await Task.Delay(1000);
        Assert.False(chrisIn.Any(t.Number));
    }

    [Fact]
    public async Task Browser_style_token_connects_to_the_hub_but_is_not_accepted_anywhere_else()
    {
        // Browsers can't set X-Dev-User on a real-time connection; the SignalR client sends the credential as
        // "Authorization: Bearer" on negotiate (and access_token on WebSockets), exactly like an Entra ID token.
        var email = Birchwood.HelpDesk.Api.Data.DevelopmentSeed.Email(People.Dana);
        await using var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(app.Server.BaseAddress, HelpDeskHub.Path), o =>
            {
                o.Transports = HttpTransportType.LongPolling;
                o.HttpMessageHandlerFactory = _ => app.Server.CreateHandler();
                o.AccessTokenProvider = () => Task.FromResult<string?>(email);
            }).Build();
        await hub.StartAsync();
        Assert.Equal(HubConnectionState.Connected, hub.State);

        // The same bearer value on a normal API route is not a development sign-in.
        using var client = app.Server.CreateClient();
        using var req = new HttpRequestMessage(HttpMethod.Get, "/api/me");
        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", email);
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, (await client.SendAsync(req)).StatusCode);
    }

    [Fact]
    public async Task Anonymous_and_deactivated_users_cannot_connect()
    {
        var anon = new HubConnectionBuilder()
            .WithUrl(new Uri(app.Server.BaseAddress, HelpDeskHub.Path), o =>
            {
                o.Transports = HttpTransportType.LongPolling;
                o.HttpMessageHandlerFactory = _ => app.Server.CreateHandler();
            }).Build();
        var ex = await Assert.ThrowsAnyAsync<Exception>(() => anon.StartAsync());
        Assert.Contains("401", ex.Message, StringComparison.Ordinal);

        await app.WithDbAsync(async db => { var u = await db.Users.FirstAsync(x => x.Email.StartsWith(People.Taylor)); u.IsActive = false; return await db.SaveChangesAsync(); });
        try
        {
            await using var taylor = Connect(People.Taylor);
            await Assert.ThrowsAnyAsync<Exception>(() => taylor.StartAsync());
        }
        finally
        {
            await app.WithDbAsync(async db => { var u = await db.Users.FirstAsync(x => x.Email.StartsWith(People.Taylor)); u.IsActive = true; return await db.SaveChangesAsync(); });
        }
    }

    [Fact]
    public async Task Failed_requests_send_no_signals()
    {
        var t = await Tickets.CreateAsync(app.As(People.Chris));
        await using var jordan = Connect(People.Jordan);
        var inbox = new Inbox();
        inbox.Attach(jordan);
        await jordan.StartAsync();
        var stale = await app.As(People.Sam).PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = Convert.ToBase64String(new byte[8]), status = "InProgress" });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        await Task.Delay(1500);
        Assert.False(inbox.Has("ticketChanged", t.Number));
    }
}
