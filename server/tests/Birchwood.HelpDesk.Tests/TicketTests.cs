using System.Net;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Tests.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Tests;

public class TicketTests(TestApp app) : IClassFixture<TestApp>
{
    private static readonly string[] SubmitEvents = ["TicketSubmitted", "TicketSubmitted"];

    [Fact]
    public async Task Submitting_sets_priority_from_impact_SLA_targets_asset_link_and_history()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana), "ProductionOrShippingStopped", asset: "BW-000231");

        Assert.StartsWith("BW-1", t.DisplayNumber, StringComparison.Ordinal);
        Assert.Equal(TicketPriority.P1Critical, t.Priority);
        Assert.Equal(TicketStatus.Open, t.Status);
        Assert.Equal("Production", t.Department); // filled from the requester's profile
        Assert.Equal(TimeSpan.FromMinutes(15), t.FirstResponseDueAt - t.CreatedAt);
        Assert.Equal(TimeSpan.FromHours(4), t.ResolutionDueAt - t.CreatedAt);
        Assert.Null(t.Asset); // requesters don't see asset records...
        var staffView = await Tickets.GetAsync(app.As(People.Jordan), t.Number);
        Assert.Equal("BW-000231", staffView.Asset?.AssetTag); // ...but IT does, linked automatically by tag
        Assert.Single(t.Activity, a => a.Type == ActivityType.Created);
    }

    [Fact]
    public async Task Notifications_are_recorded_but_suppressed_while_disabled()
    {
        var t = await Tickets.CreateAsync(app.As(People.Chris), "ProductionOrShippingStopped");
        var rows = await app.WithDbAsync(db => db.Notifications.Where(n => n.Ticket!.Number == t.Number).ToListAsync());

        Assert.All(rows, n => Assert.Equal(NotificationStatus.Suppressed, n.Status));
        Assert.Equal(SubmitEvents, rows.Where(n => n.Event == NotificationEvent.TicketSubmitted).Select(n => n.Event.ToString()));
        Assert.Contains(rows, n => n.Event == NotificationEvent.CriticalIncident && n.Channel == NotificationChannel.Teams);
        Assert.Contains(rows, n => n.Event == NotificationEvent.TicketSubmitted && n.RecipientAddress == "chris.romero@birchwood-demo.test");
    }

    [Fact]
    public async Task Requesters_only_see_their_own_tickets_and_probing_is_audited()
    {
        var danaTicket = await Tickets.CreateAsync(app.As(People.Dana));
        await Tickets.CreateAsync(app.As(People.Chris));

        var chrisList = await (await app.As(People.Chris).GetAsync("/api/tickets?pageSize=100")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.All(chrisList.Items, i => Assert.Equal("Chris Romero", i.Requester.Name));
        Assert.DoesNotContain(chrisList.Items, i => i.Number == danaTicket.Number);

        // Filters can't widen a requester's scope.
        var sneaky = await (await app.As(People.Chris).GetAsync($"/api/tickets?q={danaTicket.Number}&assignee=none")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Empty(sneaky.Items);

        var chris = app.As(People.Chris);
        Assert.Equal(HttpStatusCode.NotFound, (await chris.GetAsync($"/api/tickets/{danaTicket.Number}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await chris.PostJsonAsync($"/api/tickets/{danaTicket.Number}/comments", new { body = "hi" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await chris.PostJsonAsync($"/api/tickets/{danaTicket.Number}/reopen", new { reason = "mine now" })).StatusCode);
        // A missing ticket looks exactly the same, so numbers can't be probed.
        Assert.Equal(HttpStatusCode.NotFound, (await chris.GetAsync("/api/tickets/99999999")).StatusCode);

        var denied = await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AccessDenied' AND EntityType = 'Ticket'");
        Assert.True(denied >= 3);

        var staffList = await (await app.As(People.Jordan).GetAsync("/api/tickets?pageSize=100")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Contains(staffList.Items, i => i.Number == danaTicket.Number);
    }

    [Fact]
    public async Task Internal_notes_are_hidden_from_requesters_and_requesters_cannot_create_them()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var jordan = app.As(People.Jordan);
        (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Probably the cached credential. Check AD lockout.", isInternal = true })).EnsureSuccessStatusCode();
        (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "Hi Dana, can you try signing out and back in?" })).EnsureSuccessStatusCode();

        var asDana = await Tickets.GetAsync(app.As(People.Dana), t.Number);
        Assert.Single(asDana.Comments);
        Assert.DoesNotContain(asDana.Comments, c => c.IsInternal || c.Body.Contains("AD lockout", StringComparison.Ordinal));
        Assert.DoesNotContain(asDana.Activity, a => a.IsInternal);

        var asStaff = await Tickets.GetAsync(jordan, t.Number);
        Assert.Equal(2, asStaff.Comments.Count);
        Assert.Contains(asStaff.Comments, c => c.IsInternal);
        Assert.NotNull(asStaff.FirstResponseAt); // the public reply counts as first response

        var r = await app.As(People.Dana).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "sneaky", isInternal = true });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Fact]
    public async Task Assignment_rules_assign_to_me_reassign_and_unassign()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var jordan = app.As(People.Jordan);
        var techs = await (await jordan.GetAsync("/api/lookups/technicians")).ReadAsync<List<PersonRef>>();
        var sam = techs.Single(x => x.Name == "Sam Patel");
        var danaId = (await (await app.As(People.Dana).GetAsync("/api/me")).ReadAsync<MeDto>()).Id;

        var bad = await jordan.PostJsonAsync($"/api/tickets/{t.Number}/assign", new { assigneeId = danaId });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode); // requesters can't be assigned

        var mine = await (await jordan.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).ReadAsync<TicketDetailDto>();
        Assert.Equal("Jordan Lee", mine.Assignee?.Name);

        var re = await (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/assign", new { assigneeId = sam.Id })).ReadAsync<TicketDetailDto>();
        Assert.Equal("Sam Patel", re.Assignee?.Name);
        Assert.Contains(re.Activity, a => a.Description == "Reassigned to Sam Patel by Jordan Lee");

        var un = await (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/assign", new { assigneeId = (int?)null })).ReadAsync<TicketDetailDto>();
        Assert.Null(un.Assignee);

        // The requester can see who is working on it.
        Assert.Contains((await Tickets.GetAsync(app.As(People.Dana), t.Number)).Activity, a => a.Type == ActivityType.Assigned);
    }

    [Fact]
    public async Task Bulk_assign_is_all_or_nothing()
    {
        var a = await Tickets.CreateAsync(app.As(People.Taylor));
        var b = await Tickets.CreateAsync(app.As(People.Taylor));
        var sam = app.As(People.Sam);
        var samId = (await (await sam.GetAsync("/api/me")).ReadAsync<MeDto>()).Id;

        var fail = await sam.PostJsonAsync("/api/tickets/bulk-assign", new { ticketNumbers = new[] { a.Number, b.Number, 99999999 }, assigneeId = samId });
        Assert.Equal(HttpStatusCode.BadRequest, fail.StatusCode);
        Assert.Null((await Tickets.GetAsync(sam, a.Number)).Assignee);

        var ok = await sam.PostJsonAsync("/api/tickets/bulk-assign", new { ticketNumbers = new[] { a.Number, b.Number }, assigneeId = samId });
        ok.EnsureSuccessStatusCode();
        Assert.Equal("Sam Patel", (await Tickets.GetAsync(sam, a.Number)).Assignee?.Name);
        Assert.Equal("Sam Patel", (await Tickets.GetAsync(sam, b.Number)).Assignee?.Name);
    }

    [Fact]
    public async Task Requesters_can_close_their_own_ticket_and_only_their_own()
    {
        var dana = app.As(People.Dana);
        var chris = app.As(People.Chris);
        var jordan = app.As(People.Jordan);
        var t = await Tickets.CreateAsync(dana);

        // Another employee can't close it (and can't tell it exists); IT uses the status change instead.
        Assert.Equal(HttpStatusCode.NotFound, (await chris.PostJsonAsync($"/api/tickets/{t.Number}/close", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await jordan.PostJsonAsync($"/api/tickets/{t.Number}/close", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Anonymous().PostJsonAsync($"/api/tickets/{t.Number}/close", new { })).StatusCode);

        var closed = await (await dana.PostJsonAsync($"/api/tickets/{t.Number}/close", new { reason = "Fixed itself after a restart." })).ReadAsync<TicketDetailDto>();
        Assert.Equal(TicketStatus.Closed, closed.Status);
        Assert.False(closed.CanReopen); // closed (not resolved) tickets need a new ticket
        Assert.Contains(closed.Comments, c => c.Body == "Closed by the requester: Fixed itself after a restart.");
        Assert.Contains(closed.Activity, a => a.Type == ActivityType.StatusChanged && a.Description.StartsWith("Closed by", StringComparison.Ordinal));

        // Closing twice is refused, and the ticket stays closed for IT too.
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PostJsonAsync($"/api/tickets/{t.Number}/close", new { })).StatusCode);
        Assert.Equal(TicketStatus.Closed, (await Tickets.GetAsync(jordan, t.Number)).Status);

        // A reason is optional; it is length-checked.
        var t2 = await Tickets.CreateAsync(dana);
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PostJsonAsync($"/api/tickets/{t2.Number}/close", new { reason = new string('x', 2001) })).StatusCode);
        var c2 = await (await dana.PostJsonAsync($"/api/tickets/{t2.Number}/close", new { })).ReadAsync<TicketDetailDto>();
        Assert.Contains(c2.Comments, c => c.Body == "Closed by the requester.");
    }

    [Fact]
    public async Task Status_transitions_follow_the_workflow()
    {
        var dana = app.As(People.Dana);
        var jordan = app.As(People.Jordan);
        var t = await Tickets.CreateAsync(dana);

        // Waiting on requester -> requester replies -> back to Open automatically.
        t = await (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "WaitingOnRequester" })).ReadAsync<TicketDetailDto>();
        (await dana.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "It's the laptop on the packaging line." })).EnsureSuccessStatusCode();
        t = await Tickets.GetAsync(jordan, t.Number);
        Assert.Equal(TicketStatus.Open, t.Status);

        // Resolving needs resolution notes.
        var noNotes = await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "Resolved" });
        Assert.Equal(HttpStatusCode.BadRequest, noNotes.StatusCode);
        t = await (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}",
            new { rowVersion = t.RowVersion, status = "Resolved", resolutionNotes = "Cleared cached credentials and re-signed in to Outlook." })).ReadAsync<TicketDetailDto>();
        Assert.Equal(TicketStatus.Resolved, t.Status);
        Assert.NotNull(t.ResolvedAt);

        // Requester sees the resolution and can reopen.
        var mine = await Tickets.GetAsync(dana, t.Number);
        Assert.True(mine.CanReopen);
        Assert.Equal("Cleared cached credentials and re-signed in to Outlook.", mine.ResolutionNotes);
        mine = await (await dana.PostJsonAsync($"/api/tickets/{t.Number}/reopen", new { reason = "It came back after lunch." })).ReadAsync<TicketDetailDto>();
        Assert.Equal(TicketStatus.Open, mine.Status);
        Assert.Null(mine.ResolvedAt);

        // Requesters can't set status directly.
        Assert.Equal(HttpStatusCode.Forbidden, (await dana.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = mine.RowVersion, status = "Closed" })).StatusCode);

        // Closed is final for IT Staff; an Administrator may reopen.
        t = await Tickets.GetAsync(jordan, t.Number);
        t = await (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "Closed" })).ReadAsync<TicketDetailDto>();
        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "InProgress" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PostJsonAsync($"/api/tickets/{t.Number}/reopen", new { reason = "again" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await dana.PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = "hello?" })).StatusCode);
        var reopened = await (await app.As(People.Admin).PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "Open" })).ReadAsync<TicketDetailDto>();
        Assert.Equal(TicketStatus.Open, reopened.Status);
    }

    [Fact]
    public async Task Reopen_window_is_enforced()
    {
        var dana = app.As(People.Dana);
        var jordan = app.As(People.Jordan);
        var t = await Tickets.CreateAsync(dana);
        t = await (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}",
            new { rowVersion = t.RowVersion, status = "Resolved", resolutionNotes = "Replaced toner." })).ReadAsync<TicketDetailDto>();

        var original = app.Clock.Now;
        try
        {
            app.Clock.Advance(TimeSpan.FromDays(15));
            var r = await dana.PostJsonAsync($"/api/tickets/{t.Number}/reopen", new { reason = "Printing streaks again" });
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.False((await Tickets.GetAsync(dana, t.Number)).CanReopen);
        }
        finally { app.Clock.Now = original; }
    }

    [Fact]
    public async Task Concurrent_edits_are_detected_instead_of_overwritten()
    {
        var t = await Tickets.CreateAsync(app.As(People.Taylor));
        var jordan = app.As(People.Jordan);
        var sam = app.As(People.Sam);

        var first = await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, priority = "P2High" });
        first.EnsureSuccessStatusCode();
        // Sam still has the old version loaded.
        var second = await sam.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, priority = "P4Low" });
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal(TicketPriority.P2High, (await Tickets.GetAsync(jordan, t.Number)).Priority);
    }

    [Fact]
    public async Task Parallel_replies_from_different_people_are_all_saved()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var clients = new[] { People.Dana, People.Jordan, People.Sam, People.Admin };
        var posts = Enumerable.Range(0, 20).Select(i =>
            app.As(clients[i % clients.Length]).PostJsonAsync($"/api/tickets/{t.Number}/comments", new { body = $"Update {i}" }));
        var results = await Task.WhenAll(posts);
        Assert.All(results, r => Assert.True(r.IsSuccessStatusCode, r.StatusCode.ToString()));
        Assert.Equal(20, (await Tickets.GetAsync(app.As(People.Jordan), t.Number)).Comments.Count);
    }

    [Fact]
    public async Task Input_is_validated_and_cleaned()
    {
        var dana = app.As(People.Dana);
        var tooLong = await dana.PostJsonAsync("/api/tickets", new
        {
            subject = new string('x', 201), description = "long enough description", categoryId = 1, locationId = 1, businessImpact = "GeneralRequest",
        });
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Contains("Subject", await tooLong.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        var missingImpact = await dana.PostJsonAsync("/api/tickets", new { subject = "abc", description = "long enough description", categoryId = 1, locationId = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, missingImpact.StatusCode);

        var badCategory = await dana.PostJsonAsync("/api/tickets", Tickets.NewTicket(categoryId: 9999));
        Assert.Equal(HttpStatusCode.BadRequest, badCategory.StatusCode);

        var t = await (await dana.PostJsonAsync("/api/tickets", new
        {
            subject = "  Scanner\u0000 beeps​ twice  ", description = "<script>alert(1)</script>\r\nLine two", categoryId = 3, locationId = 1, businessImpact = "GeneralRequest",
        })).ReadAsync<TicketDetailDto>();
        Assert.Equal("Scanner beeps twice", t.Subject);
        // Stored as plain text (the UI HTML-encodes it); line endings normalized.
        Assert.Equal("<script>alert(1)</script>\nLine two", t.Description);
    }

    [Fact]
    public async Task Staff_filters_views_and_pagination()
    {
        var jordan = app.As(People.Jordan);
        for (var i = 0; i < 3; i++) await Tickets.CreateAsync(app.As(People.Chris), "MultipleEmployeesAffected");

        var page1 = await (await jordan.GetAsync("/api/tickets?priority=P2High&pageSize=2&page=1")).ReadAsync<PagedResult<TicketSummaryDto>>();
        var page2 = await (await jordan.GetAsync("/api/tickets?priority=P2High&pageSize=2&page=2")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.Equal(2, page1.Items.Count);
        Assert.True(page1.TotalCount >= 3);
        Assert.Empty(page1.Items.Select(x => x.Number).Intersect(page2.Items.Select(x => x.Number)));
        Assert.All(page1.Items, x => Assert.Equal(TicketPriority.P2High, x.Priority));

        var unassigned = await (await jordan.GetAsync("/api/tickets?view=unassigned&pageSize=100")).ReadAsync<PagedResult<TicketSummaryDto>>();
        Assert.All(unassigned.Items, x => Assert.Null(x.Assignee));

        Assert.Equal(HttpStatusCode.BadRequest, (await jordan.GetAsync("/api/tickets?status=Bogus")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await app.As(People.Dana).GetAsync("/api/tickets?view=unassigned")).StatusCode);
    }

    [Fact]
    public async Task Changes_are_written_to_the_audit_log_which_cannot_be_altered()
    {
        var t = await Tickets.CreateAsync(app.As(People.Dana));
        var jordan = app.As(People.Jordan);
        (await jordan.PatchJsonAsync($"/api/tickets/{t.Number}", new { rowVersion = t.RowVersion, status = "InProgress" })).EnsureSuccessStatusCode();

        var audit = await (await app.As(People.Admin).GetAsync($"/api/admin/audit?entityType=Ticket&pageSize=200")).ReadAsync<PagedResult<AuditLogDto>>();
        var change = audit.Items.First(a => a.Action == "Modified" && a.Details!.Contains("\"Status\"", StringComparison.Ordinal) && a.ActorName == "Jordan Lee");
        Assert.Contains("\"old\":1", change.Details, StringComparison.Ordinal);
        Assert.Contains("\"new\":2", change.Details, StringComparison.Ordinal);
        Assert.Contains(audit.Items, a => a.Action == "Added" && a.ActorName == "Dana Whitfield");

        var update = await Assert.ThrowsAsync<SqlException>(() => app.SqlScalarAsync("UPDATE AuditLogs SET ActorName = 'someone else'; SELECT 1"));
        Assert.Contains("append-only", update.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<SqlException>(() => app.SqlScalarAsync("DELETE FROM AuditLogs; SELECT 1"));
    }

    [Fact]
    public async Task Dashboard_counts_reflect_the_queue()
    {
        var jordan = app.As(People.Jordan);
        var t = await Tickets.CreateAsync(app.As(People.Taylor), "SiteWideOutage");
        (await jordan.PostAsync($"/api/tickets/{t.Number}/assign-to-me", null)).EnsureSuccessStatusCode();

        var d = await (await jordan.GetAsync("/api/dashboard")).ReadAsync<DashboardDto>();
        Assert.True(d.AssignedToMe >= 1);
        Assert.True(d.Critical >= 1);
        Assert.Contains(d.CriticalTickets, x => x.Number == t.Number);
        Assert.Contains(d.Workload, w => w.Name == "Jordan Lee" && w.Open >= 1 && w.Critical >= 1);
    }
}

/// <summary>Two separate app instances sharing one database stand in for two different computers.</summary>
public class PersistenceTests
{
    [Fact]
    public async Task Tickets_are_shared_across_instances_and_survive_restarts()
    {
        var dbName = "BwHelpDeskTest_" + Guid.NewGuid().ToString("N")[..12];
        var plantPc = new TestApp(null, databaseName: dbName);
        int number;
        try
        {
            number = (await Tickets.CreateAsync(plantPc.As(People.Dana))).Number;

            // A second, independent server process (e.g. the IT office PC hitting another IIS worker).
            await using (var officePc = new TestApp(null, databaseName: dbName) { KeepDatabase = true })
            {
                var seen = await Tickets.GetAsync(officePc.As(People.Jordan), number);
                Assert.Equal("Dana Whitfield", seen.Requester.Name);
                (await officePc.As(People.Jordan).PostAsync($"/api/tickets/{number}/assign-to-me", null)).EnsureSuccessStatusCode();
            }

            Assert.Equal("Jordan Lee", (await Tickets.GetAsync(plantPc.As(People.Dana), number)).Assignee?.Name);
        }
        finally
        {
            await plantPc.DisposeAsync();
        }
    }
}
