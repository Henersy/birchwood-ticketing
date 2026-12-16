#pragma warning disable CA1861 // test data arrays
using System.Net;
using System.Text;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Endpoints;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Tests;

/// <summary>Phase 3: timestamps, relations, merging, watchers, tags, bulk changes, escalation, export and duplicate detection.</summary>
public class Phase3TicketTests(TestApp app) : IClassFixture<TestApp>
{
    private static object Ticket(string subject, string description = "The Zebra ZT411 on line 3 prints blank labels after the ribbon change.",
        int categoryId = 2, int locationId = 1, string? asset = null, string impact = "SingleEmployeeAffected") =>
        new { subject, description, categoryId, locationId, businessImpact = impact, computerNameOrAssetTag = asset, contactInfo = "ext 2214" };

    private async Task<TicketDetailDto> Create(string who, object body) =>
        await (await app.As(who).PostJsonAsync("/api/tickets", body)).ReadAsync<TicketDetailDto>();

    // ---------- Separate public and internal timestamps ----------

    [Fact]
    public async Task Internal_notes_do_not_move_the_time_employees_see()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var before = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        app.Clock.Advance(TimeSpan.FromMinutes(5));
        (await app.As(People.Jordan).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Checked the print server, nothing yet.", isInternal = true }))
            .EnsureSuccessStatusCode();
        (await app.As(People.Jordan).PutAsync($"/api/tickets/{t.Number}/tags", JsonBody(new { tags = new[] { "printer" } }))).EnsureSuccessStatusCode();

        var dana = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        var staff = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        Assert.Equal(before.UpdatedAt, dana.UpdatedAt);
        Assert.True(staff.UpdatedAt > dana.UpdatedAt);
        var list = await (await app.As(People.Dana).GetAsync("/api/tickets?pageSize=100")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Equal(before.UpdatedAt, list.Items.Single(i => i.Number == t.Number).UpdatedAt);

        // A public reply does move it.
        app.Clock.Advance(TimeSpan.FromMinutes(5));
        (await app.As(People.Jordan).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Can you try printing a test page?" })).EnsureSuccessStatusCode();
        Assert.True((await Tickets.GetAsync(app.As(People.Dana), t.Number)).UpdatedAt > before.UpdatedAt);
    }

    // ---------- Related, parent/child, merge ----------

    [Fact]
    public async Task Related_and_parent_child_links_are_IT_only_and_cycles_are_refused()
    {
        var a = await Create(People.Dana, Ticket("Label printer down on line 3"));
        var b = await Create(People.Chris, Ticket("Shipping labels not printing", locationId: 3));
        var c = await Create(People.Taylor, Ticket("QA label printer offline", locationId: 2));
        var jordan = app.As(People.Jordan);

        (await jordan.PostJsonAsync($"/api/tickets/{a.Number}/links", new { relatedNumber = b.Number })).EnsureSuccessStatusCode();
        (await jordan.PutAsync($"/api/tickets/{b.Number}/parent", JsonBody(new { parentNumber = a.Number }))).EnsureSuccessStatusCode();
        (await jordan.PutAsync($"/api/tickets/{c.Number}/parent", JsonBody(new { parentNumber = b.Number }))).EnsureSuccessStatusCode();
        // a is above c, so c can't become a's parent.
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PutAsync($"/api/tickets/{a.Number}/parent", JsonBody(new { parentNumber = c.Number }))).StatusCode);

        var staffA = await Tickets.GetAsync(jordan, a.Number);
        Assert.Contains(staffA.Extras.Related, r => r.Number == b.Number);
        Assert.Contains(staffA.Extras.Children, r => r.Number == b.Number);
        var staffB = await Tickets.GetAsync(jordan, b.Number);
        Assert.Equal(a.Number, staffB.Extras.Parent?.Number);

        // Requesters see none of it, and the link activity is internal.
        var danaA = await Tickets.GetAsync(app.As(People.Dana), a.Number);
        Assert.Empty(danaA.Extras.Related);
        Assert.Empty(danaA.Extras.Children);
        Assert.Null(danaA.Extras.Parent);
        Assert.DoesNotContain(danaA.Activity, x => x.Description.Contains(b.DisplayNumber, StringComparison.Ordinal));

        // Requesters can't call these endpoints at all.
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).PostJsonAsync($"/api/tickets/{a.Number}/links", new { relatedNumber = c.Number })).StatusCode);
    }

    [Fact]
    public async Task Merging_needs_confirmation_across_requesters_and_never_reveals_the_other_employee()
    {
        var keep = await Create(People.Dana, Ticket("ERP is down in Columbus"));
        var dup = await Create(People.Chris, Ticket("Can't log in to ERP", locationId: 3));
        var jordan = app.As(People.Jordan);

        var refused = await jordan.PostJsonAsync($"/api/tickets/{dup.Number}/merge", new { targetNumber = keep.Number });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);

        var merged = await (await jordan.PostJsonAsync($"/api/tickets/{dup.Number}/merge",
            new { targetNumber = keep.Number, confirmDifferentRequesters = true, note = "Same ERP outage" })).ReadAsync<TicketDetailDto>();
        Assert.Equal(TicketStatus.Closed, merged.Status);
        Assert.Equal(keep.Number, merged.Extras.MergedInto?.Number);
        var target = await Tickets.GetAsync(jordan, keep.Number);
        Assert.Contains(target.Extras.MergedFrom, m => m.Number == dup.Number);
        Assert.Contains(target.Comments, c => c.IsInternal && c.Body.Contains(dup.DisplayNumber, StringComparison.Ordinal));

        // Chris sees his ticket closed with a neutral note: no ticket number, subject or name of Dana's ticket.
        var chris = await Tickets.GetAsync(app.As(People.Chris), dup.Number);
        Assert.Equal(TicketStatus.Closed, chris.Status);
        Assert.Null(chris.Extras.MergedInto);
        var visibleText = string.Join("\n", chris.Comments.Select(c => c.Body).Append(chris.ResolutionNotes ?? "").Concat(chris.Activity.Select(a => a.Description)));
        Assert.DoesNotContain(keep.DisplayNumber, visibleText, StringComparison.Ordinal);
        Assert.DoesNotContain("Dana", visibleText, StringComparison.Ordinal);
        // And Dana's ticket shows nothing about Chris's.
        var dana = await Tickets.GetAsync(app.As(People.Dana), keep.Number);
        Assert.Empty(dana.Extras.MergedFrom);
        Assert.DoesNotContain(dana.Comments, c => c.Body.Contains(dup.DisplayNumber, StringComparison.Ordinal));

        // Merged tickets can't be merged again, or into closed ones.
        Assert.Equal(HttpStatusCode.Conflict, (await jordan.PostJsonAsync($"/api/tickets/{dup.Number}/merge", new { targetNumber = keep.Number, confirmDifferentRequesters = true })).StatusCode);
        var other = await Create(People.Dana, Ticket("ERP again"));
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PostJsonAsync($"/api/tickets/{other.Number}/merge", new { targetNumber = dup.Number })).StatusCode);
    }

    [Fact]
    public async Task Same_requester_merge_points_the_employee_to_their_kept_ticket()
    {
        var keep = await Create(People.Taylor, Ticket("Scanner won't connect to Wi-Fi", locationId: 2, categoryId: 3));
        var dup = await Create(People.Taylor, Ticket("Scanner still offline", locationId: 2, categoryId: 3));
        (await app.As(People.Sam).PostJsonAsync($"/api/tickets/{dup.Number}/merge", new { targetNumber = keep.Number })).EnsureSuccessStatusCode();
        var taylor = await Tickets.GetAsync(app.As(People.Taylor), dup.Number);
        Assert.Contains(taylor.Comments, c => c.Body.Contains(keep.DisplayNumber, StringComparison.Ordinal));
    }

    // ---------- Watchers, tags, favourites ----------

    [Fact]
    public async Task Watchers_tags_and_favourites_are_staff_only()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var jordan = app.As(People.Jordan);
        var sam = await app.WithDbAsync(db => db.Users.Where(u => u.Email.StartsWith(People.Sam)).Select(u => u.Id).FirstAsync());
        var dana = await app.WithDbAsync(db => db.Users.Where(u => u.Email.StartsWith(People.Dana)).Select(u => u.Id).FirstAsync());

        (await jordan.PutAsync($"/api/tickets/{t.Number}/watchers/{sam}", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PutAsync($"/api/tickets/{t.Number}/watchers/{dana}", null)).StatusCode);
        (await jordan.PutAsync($"/api/tickets/{t.Number}/tags", JsonBody(new { tags = new[] { "Zebra", "line-3", "  " } }))).EnsureSuccessStatusCode();
        (await jordan.PutAsync($"/api/tickets/{t.Number}/favorite", null)).EnsureSuccessStatusCode();

        var staff = await Tickets.GetAsync(jordan, t.Number);
        Assert.Equal(["line-3", "zebra"], staff.Extras.Tags.Order());
        Assert.Contains(staff.Extras.Watchers, w => w.Id == sam);
        Assert.True(staff.Extras.IsFavorite);

        // Sam was told, and can find the ticket in his "watching" list; Jordan finds it among favourites and by tag.
        var samNotes = await (await app.As(People.Sam).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        Assert.Contains(samNotes.Items, n => n.Title.Contains(t.DisplayNumber, StringComparison.Ordinal));
        Assert.Contains((await (await app.As(People.Sam).GetAsync("/api/tickets?watching=true")).ReadAsync<PagedResult<TicketSummaryDto>>()).Items, i => i.Number == t.Number);
        Assert.Contains((await (await jordan.GetAsync("/api/tickets?favorites=true")).ReadAsync<PagedResult<TicketSummaryDto>>()).Items, i => i.Number == t.Number);
        Assert.Contains((await (await jordan.GetAsync("/api/tickets?tag=zebra")).ReadAsync<PagedResult<TicketSummaryDto>>()).Items, i => i.Number == t.Number);

        var mine = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Empty(mine.Extras.Tags);
        Assert.Empty(mine.Extras.Watchers);
        Assert.False(mine.Extras.IsFavorite);
        var list = await (await app.As(People.Dana).GetAsync("/api/tickets")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.All(list.Items, i => Assert.True(i.Tags is null || i.Tags.Count == 0));
        // Probing tags through filters is refused.
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(People.Dana).GetAsync("/api/tickets?tag=zebra")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).PutAsync($"/api/tickets/{t.Number}/tags", JsonBody(new { tags = new[] { "x" } }))).StatusCode);
    }

    // ---------- Bulk changes and escalation ----------

    [Fact]
    public async Task Bulk_changes_are_all_or_nothing()
    {
        var a = await Tickets.CreateAsync(app.As(People.Dana));
        var b = await Tickets.CreateAsync(app.As(People.Chris));
        var jordan = app.As(People.Jordan);

        var ok = await (await jordan.PostJsonAsync("/api/tickets/bulk-update", new { ticketNumbers = new[] { a.Number, b.Number }, priority = "P2High", categoryId = 7 }))
            .ReadAsync<Dictionary<string, int>>();
        Assert.Equal(2, ok["updated"]);
        Assert.Equal(TicketPriority.P2High, (await Tickets.GetAsync(jordan, a.Number)).Priority);
        Assert.Equal(7, (await Tickets.GetAsync(jordan, b.Number)).CategoryId);

        // Resolving without notes fails for every ticket, so none change.
        var bad = await jordan.PostJsonAsync("/api/tickets/bulk-update", new { ticketNumbers = new[] { a.Number, b.Number, 99999999 }, status = "InProgress" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal(TicketStatus.Open, (await Tickets.GetAsync(jordan, a.Number)).Status);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await app.As(People.Dana).PostJsonAsync("/api/tickets/bulk-update", new { ticketNumbers = new[] { a.Number }, status = "Resolved" })).StatusCode);
    }

    [Fact]
    public async Task Escalation_raises_level_and_priority_and_is_recorded_in_SLA_history()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var jordan = app.As(People.Jordan);
        var e = await (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/escalate", new { reason = "Line 3 stopped waiting on labels", priority = "P1Critical" }))
            .ReadAsync<TicketDetailDto>();
        Assert.Equal(1, e.Extras.Sla.EscalationLevel);
        Assert.Equal(TicketPriority.P1Critical, e.Priority);
        Assert.Contains(e.Extras.Sla.Events, x => x.Kind == SlaEventKind.ManualEscalation);
        // The employee sees the priority change, but not the escalation note or SLA history.
        var dana = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Equal(TicketPriority.P1Critical, dana.Priority);
        Assert.Empty(dana.Extras.Sla.Events);
        Assert.Equal(0, dana.Extras.Sla.EscalationLevel);
        Assert.DoesNotContain(dana.Activity, a => a.Description.Contains("waiting on labels", StringComparison.Ordinal));
        var history = await (await jordan.GetAsync($"/api/sla-events?ticket={t.Number}")).ReadAsync<PagedResult<SlaHistoryDto>>();
        Assert.Contains(history.Items, x => x.Kind == SlaEventKind.ManualEscalation);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync("/api/sla-events")).StatusCode);
    }

    // ---------- Export ----------

    [Fact]
    public async Task CSV_export_is_IT_only_escapes_formulas_and_never_contains_notes()
    {
        var t = await Create(People.Dana, Ticket("=HYPERLINK(\"http://evil.example\",\"click\")", "+cmd|' /C calc'!A0 printer broken"));
        await app.As(People.Jordan).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "SECRET-INTERNAL-NOTE", isInternal = true });

        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync("/api/tickets/export")).StatusCode);
        var r = await app.As(People.Jordan).GetAsync($"/api/tickets/export?q={t.Number}");
        r.EnsureSuccessStatusCode();
        Assert.Equal("text/csv", r.Content.Headers.ContentType?.MediaType);
        Assert.Contains("attachment", r.Content.Headers.ContentDisposition?.DispositionType ?? "", StringComparison.Ordinal);
        var csv = Encoding.UTF8.GetString(await r.Content.ReadAsByteArrayAsync());
        Assert.Contains("\"'=HYPERLINK(\"\"http://evil.example\"\",\"\"click\"\")\"", csv, StringComparison.Ordinal);
        Assert.DoesNotContain("SECRET-INTERNAL-NOTE", csv, StringComparison.Ordinal);
        Assert.DoesNotContain("+cmd", csv, StringComparison.Ordinal); // descriptions aren't exported at all
        foreach (var line in csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Skip(1))
            foreach (var cell in line.TrimEnd('\r').Split("\",\""))
                Assert.False(cell.TrimStart('﻿', '"').Length > 0 && "=+-@".Contains(cell.TrimStart('﻿', '"')[0], StringComparison.Ordinal), $"Unescaped cell: {cell}");
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'TicketsExported'") >= 1);
    }

    [Theory]
    [InlineData("=1+1", "\"'=1+1\"")]
    [InlineData("@SUM(A1)", "\"'@SUM(A1)\"")]
    [InlineData("-2", "\"'-2\"")]
    [InlineData("\tx", "\"'\tx\"")]
    [InlineData("plain \"quoted\"", "\"plain \"\"quoted\"\"\"")]
    [InlineData(null, "\"\"")]
    public void Csv_cells_are_quoted_and_neutralised(string? value, string expected) =>
        Assert.Equal(expected, Birchwood.HelpDesk.Api.Services.Csv.Cell(value));

    // ---------- Duplicate detection ----------

    [Fact]
    public async Task Duplicate_suggestions_only_show_employees_their_own_tickets()
    {
        var danas = await Create(People.Dana, Ticket("Zebra label printer printing blank labels on line 3", asset: "BW-000231"));
        var check = new { subject = "Zebra printer blank labels line 3", description = "labels come out blank", categoryId = 2, locationId = 1 };

        var chris = await (await app.As(People.Chris).PostJsonAsync("/api/tickets/duplicates", check)).ReadAsync<List<DuplicateCandidateDto>>();
        Assert.DoesNotContain(chris, d => d.Kind == "ticket" && d.Number == danas.Number);
        Assert.All(chris, d => Assert.Null(d.Requester));

        var dana = await (await app.As(People.Dana).PostJsonAsync("/api/tickets/duplicates", check)).ReadAsync<List<DuplicateCandidateDto>>();
        Assert.Contains(dana, d => d.Number == danas.Number);
        Assert.All(dana, d => Assert.Null(d.Requester));

        var staff = await (await app.As(People.Jordan).PostJsonAsync("/api/tickets/duplicates", check)).ReadAsync<List<DuplicateCandidateDto>>();
        Assert.Contains(staff, d => d.Number == danas.Number && d.Requester == "Dana Whitfield");

        // Same asset tag alone is a strong signal; nothing gets merged.
        var byAsset = await (await app.As(People.Jordan).PostJsonAsync("/api/tickets/duplicates",
            new { subject = "Slow", computerNameOrAssetTag = "BW-000231" })).ReadAsync<List<DuplicateCandidateDto>>();
        Assert.Contains(byAsset, d => d.Number == danas.Number && d.Reason.Contains("asset", StringComparison.OrdinalIgnoreCase));
        Assert.Null((await Tickets.GetAsync(app.As(People.Jordan), danas.Number)).Extras.MergedInto);
    }

    // ---------- On behalf, suggestions, automatic assignment ----------

    [Fact]
    public async Task IT_can_log_a_ticket_for_an_employee_who_then_owns_it()
    {
        var danaId = await app.WithDbAsync(db => db.Users.Where(u => u.Email.StartsWith(People.Dana)).Select(u => u.Id).FirstAsync());
        var t = await (await app.As(People.Jordan).PostJsonAsync("/api/tickets/on-behalf", new
        {
            requesterId = danaId, assignToMe = true, priority = "P2High",
            ticket = Ticket("Phoned in: scanner gun won't pair", categoryId: 3),
        })).ReadAsync<TicketDetailDto>();
        Assert.Equal("Dana Whitfield", t.Requester.Name);
        Assert.Equal("Jordan Lee", t.Assignee?.Name);
        Assert.Equal(TicketPriority.P2High, t.Priority);
        Assert.Equal("Jordan Lee", t.Extras.CreatedBy?.Name);
        var dana = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Contains(dana.Activity, a => a.Type == ActivityType.Created && a.Description.Contains("on behalf", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).PostJsonAsync("/api/tickets/on-behalf", new { requesterId = danaId, ticket = Ticket("x y z") })).StatusCode);
    }

    [Fact]
    public async Task People_search_is_IT_only_needs_two_characters_and_returns_active_people()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync("/api/people?q=chris")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Anonymous().GetAsync("/api/people?q=chris")).StatusCode);
        var none = await (await app.As(People.Jordan).GetAsync("/api/people?q=c")).ReadAsync<List<PersonSearchDto>>();
        Assert.Empty(none);
        var found = await (await app.As(People.Jordan).GetAsync("/api/people?q=chris")).ReadAsync<List<PersonSearchDto>>();
        var chris = Assert.Single(found, p => p.Email.StartsWith(People.Chris, StringComparison.Ordinal));
        Assert.Equal("Chris Romero", chris.Name);
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(People.Jordan).GetAsync("/api/people?q=" + new string('x', 101))).StatusCode);
    }

    [Fact]
    public async Task Assignment_suggestions_rank_by_availability_and_skill_and_auto_assign_is_off_until_enabled()
    {
        await using var own = new TestApp();
        var t = await (await own.As(People.Dana).PostJsonAsync("/api/tickets", Ticket("Label printer jammed"))).ReadAsync<TicketDetailDto>();
        Assert.Null(t.Assignee); // automatic assignment is off by default

        // Jordan has printer skills and is at Columbus; mark him Away and Sam should come first.
        var s1 = await (await own.As(People.Jordan).GetAsync($"/api/tickets/{t.Number}/suggestions")).ReadAsync<List<AssignmentSuggestionDto>>();
        Assert.Equal("Jordan Lee", s1[0].Technician.Name);
        (await own.As(People.Jordan).PutAsync("/api/me/availability", JsonBody(new { availability = "Away" }))).EnsureSuccessStatusCode();
        var s2 = await (await own.As(People.Jordan).GetAsync($"/api/tickets/{t.Number}/suggestions")).ReadAsync<List<AssignmentSuggestionDto>>();
        Assert.NotEqual("Jordan Lee", s2[0].Technician.Name);
        Assert.Null((await Tickets.GetAsync(own.As(People.Jordan), t.Number)).Assignee); // still only a suggestion

        Assert.Equal(HttpStatusCode.Forbidden, (await own.As(People.Jordan).PutAsync("/api/admin/app-settings", JsonBody(new { autoAssign = true }))).StatusCode);
        (await own.As(People.Admin).PutAsync("/api/admin/app-settings", JsonBody(new { autoAssign = true }))).EnsureSuccessStatusCode();
        var auto = await (await own.As(People.Dana).PostJsonAsync("/api/tickets", Ticket("Second printer jammed"))).ReadAsync<TicketDetailDto>();
        Assert.NotNull(auto.Assignee);
        Assert.NotEqual("Jordan Lee", auto.Assignee!.Name); // Away technicians are never picked
    }

    // ---------- Notifications, reply templates, shared views ----------

    [Fact]
    public async Task Notification_centre_is_per_person()
    {
        var t = await Tickets.CreateAsync(app.As(People.Taylor));
        (await app.As(People.Sam).PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).EnsureSuccessStatusCode();
        var taylor = await (await app.As(People.Taylor).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        var note = Assert.Single(taylor.Items, n => n.Title.Contains(t.DisplayNumber, StringComparison.Ordinal) && n.Kind == InAppKind.TicketAssigned);
        Assert.True(taylor.Unread >= 1);

        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Chris).PostAsync($"/api/notifications/{note.Id}/read", null)).StatusCode);
        (await app.As(People.Taylor).PostAsync($"/api/notifications/{note.Id}/read", null)).EnsureSuccessStatusCode();
        var after = await (await app.As(People.Taylor).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        Assert.True(after.Items.Single(n => n.Id == note.Id).IsRead);
        (await app.As(People.Taylor).PostAsync("/api/notifications/read-all", null)).EnsureSuccessStatusCode();
        Assert.Equal(0, (await (await app.As(People.Taylor).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>()).Unread);
    }

    [Fact]
    public async Task Internal_notes_never_reach_employees_through_notifications()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        await app.As(People.Jordan).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "NOTE-ONLY-FOR-IT about Dana", isInternal = true });
        var dana = await (await app.As(People.Dana).GetAsync("/api/notifications")).ReadAsync<NotificationPageDto>();
        Assert.DoesNotContain(dana.Items, n => (n.Title + n.Body).Contains("NOTE-ONLY-FOR-IT", StringComparison.Ordinal));
        Assert.Equal(0, await app.SqlScalarAsync("SELECT COUNT(*) FROM UserNotifications WHERE Body LIKE '%NOTE-ONLY-FOR-IT%' OR Title LIKE '%NOTE-ONLY-FOR-IT%'"));
    }

    [Fact]
    public async Task Reply_templates_are_private_unless_an_administrator_shares_them()
    {
        var mine = await (await app.As(People.Jordan).PostJsonAsync("/api/reply-templates", new { name = "Zebra reset", body = "Please power-cycle the printer." }))
            .ReadAsync<ReplyTemplateDto>();
        Assert.DoesNotContain(await (await app.As(People.Sam).GetAsync("/api/reply-templates")).ReadAsync<List<ReplyTemplateDto>>(), r => r.Id == mine.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Sam).DeleteAsync($"/api/reply-templates/{mine.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Jordan).PostJsonAsync("/api/reply-templates", new { name = "Team", body = "Hello", shared = true })).StatusCode);
        var shared = await (await app.As(People.Admin).PostJsonAsync("/api/reply-templates", new { name = "Ask for photo", body = "Could you add a photo?", shared = true }))
            .ReadAsync<ReplyTemplateDto>();
        Assert.Contains(await (await app.As(People.Sam).GetAsync("/api/reply-templates")).ReadAsync<List<ReplyTemplateDto>>(), r => r.Id == shared.Id && r.IsShared);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Sam).DeleteAsync($"/api/reply-templates/{shared.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await app.As(People.Dana).GetAsync("/api/reply-templates")).StatusCode);
    }

    [Fact]
    public async Task Shared_team_views_are_visible_to_IT_but_only_the_owner_or_an_admin_deletes_them()
    {
        var v = await (await app.As(People.Jordan).PostJsonAsync("/api/saved-views", new { name = "Columbus printers", query = "locationId=1&categoryId=2&tag=zebra", isShared = true }))
            .ReadAsync<SavedViewV2Dto>();
        var samViews = await (await app.As(People.Sam).GetAsync("/api/saved-views")).ReadAsync<List<SavedViewV2Dto>>();
        Assert.Contains(samViews, x => x.Id == v.Id && x.IsShared && !x.IsMine && x.Owner == "Jordan Lee");
        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Sam).DeleteAsync($"/api/saved-views/{v.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await app.As(People.Admin).DeleteAsync($"/api/saved-views/{v.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await app.As(People.Jordan).PostJsonAsync("/api/saved-views", new { name = "bad", query = "requesterEmail=x" })).StatusCode);
    }

    // ---------- Every new staff endpoint refuses employees ----------

    [Theory]
    [InlineData("GET", "/api/tickets/export")]
    [InlineData("GET", "/api/tickets/10001/suggestions")]
    [InlineData("POST", "/api/tickets/10001/merge")]
    [InlineData("POST", "/api/tickets/10001/escalate")]
    [InlineData("PUT", "/api/tickets/10001/parent")]
    [InlineData("PUT", "/api/tickets/10001/favorite")]
    [InlineData("GET", "/api/tags")]
    [InlineData("GET", "/api/incidents")]
    [InlineData("POST", "/api/incidents")]
    [InlineData("GET", "/api/technicians")]
    [InlineData("GET", "/api/me/recent")]
    [InlineData("GET", "/api/ticket-templates")]
    [InlineData("GET", "/api/sla-events")]
    [InlineData("PUT", "/api/me/availability")]
    [InlineData("GET", "/api/admin/request-types")]
    [InlineData("GET", "/api/admin/schedules")]
    [InlineData("GET", "/api/admin/escalation-rules")]
    [InlineData("GET", "/api/admin/app-settings")]
    public async Task Employees_cannot_reach_IT_endpoints(string method, string url)
    {
        var r = await app.As(People.Dana).SendAsync(new HttpRequestMessage(new HttpMethod(method), url) { Content = method == "GET" ? null : JsonBody(new { }) });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        var anon = await app.Anonymous().SendAsync(new HttpRequestMessage(new HttpMethod(method), url) { Content = method == "GET" ? null : JsonBody(new { }) });
        Assert.Equal(HttpStatusCode.Unauthorized, anon.StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/admin/request-types")]
    [InlineData("POST", "/api/admin/escalation-rules")]
    [InlineData("PUT", "/api/admin/app-settings")]
    [InlineData("POST", "/api/admin/ticket-templates")]
    [InlineData("PUT", "/api/admin/users/1/skills")]
    public async Task Technicians_cannot_reach_administration(string method, string url)
    {
        var r = await app.As(People.Jordan).SendAsync(new HttpRequestMessage(new HttpMethod(method), url) { Content = method == "GET" ? null : JsonBody(new { }) });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Fact]
    public async Task HEAD_requests_for_pages_work_for_uptime_monitors()
    {
        var r = await app.Anonymous().SendAsync(new HttpRequestMessage(HttpMethod.Head, "/desk/tickets"));
        // The page is served when the web app has been built into wwwroot; either way a HEAD is never refused as unauthenticated.
        var built = File.Exists(Path.Combine(AppContext.BaseDirectory, "../../../../../src/Birchwood.HelpDesk.Api/wwwroot/index.html"));
        Assert.Equal(built ? HttpStatusCode.OK : HttpStatusCode.NotFound, r.StatusCode);
        // API routes are never answered with the page, and reveal nothing without sign-in.
        var api = await app.Anonymous().SendAsync(new HttpRequestMessage(HttpMethod.Head, "/api/tickets"));
        Assert.NotEqual(HttpStatusCode.OK, api.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.Anonymous().SendAsync(new HttpRequestMessage(HttpMethod.Head, "/health"))).StatusCode);
    }

    internal static StringContent JsonBody(object o) =>
        new(System.Text.Json.JsonSerializer.Serialize(o, TestApp.Json), Encoding.UTF8, "application/json");
}
