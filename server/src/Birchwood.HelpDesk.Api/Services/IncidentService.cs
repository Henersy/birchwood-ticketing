using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Incident management for outages that affect many people (a production line down, a label printer outage, the ERP or the
/// network unavailable). IT only. Employees whose tickets are linked see the incident's title, status, estimated restoration
/// and public updates on their own ticket, and nothing about other employees or other tickets.
/// </summary>
public sealed class IncidentService(HelpDeskDbContext db, TicketService tickets, NotificationService notify, RealtimeNotifier realtime,
    TimeProvider clock, IOptions<RoleMappingOptions> roleOptions)
{
    public static string Label(IncidentStatus s) => s.ToString();

    public async Task<PagedResult<IncidentSummaryDto>> ListAsync(string? status, bool? major, string? q, int page, int pageSize, CancellationToken ct)
    {
        var incidents = db.Incidents.AsNoTracking();
        var active = new[] { IncidentStatus.Investigating, IncidentStatus.Identified, IncidentStatus.Monitoring };
        incidents = (status ?? "active").ToLowerInvariant() switch
        {
            "active" => incidents.Where(i => active.Contains(i.Status)),
            "resolved" => incidents.Where(i => !active.Contains(i.Status)),
            "all" => incidents,
            _ => throw AppProblemException.BadRequest("status must be active, resolved or all."),
        };
        if (major is { } m) incidents = incidents.Where(i => i.IsMajor == m);
        var search = TextInput.Clean(q, 100);
        if (search is not null)
        {
            var n = TicketService.ParseNumber(search, "INC-");
            incidents = incidents.Where(i => i.Number == n || i.Title.Contains(search) || i.Description.Contains(search));
        }
        page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 100);
        var total = await incidents.CountAsync(ct);
        var items = await Includes(incidents).OrderByDescending(i => i.IsMajor && active.Contains(i.Status)).ThenByDescending(i => i.StartedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var counts = await LinkedCountsAsync(items.Select(i => i.Id).ToList(), ct);
        return new PagedResult<IncidentSummaryDto>(items.Select(i => Summary(i, counts.GetValueOrDefault(i.Id))).ToList(), page, pageSize, total);
    }

    public async Task<IncidentDetailDto> GetAsync(int number, Caller caller, CancellationToken ct)
    {
        var i = await Includes(db.Incidents.AsNoTracking()).Include(x => x.Category).FirstOrDefaultAsync(x => x.Number == number, ct)
                ?? throw AppProblemException.NotFound("Incident");
        var timeline = await db.IncidentUpdates.AsNoTracking().Include(u => u.Author).Where(u => u.IncidentId == i.Id)
            .OrderBy(u => u.CreatedAt).ThenBy(u => u.Id)
            .Select(u => new IncidentUpdateDto(u.Id, u.Kind, u.Body, u.IsPublic, u.Author == null ? null : new PersonRef(u.Author.Id, u.Author.DisplayName), u.CreatedAt))
            .ToListAsync(ct);
        var now = clock.GetUtcNow();
        var linked = await TicketService.WithSummaryIncludes(db.Tickets.AsNoTracking().Where(t => t.IncidentId == i.Id)).OrderBy(t => t.Number).ToListAsync(ct);
        return new IncidentDetailDto(Summary(i, linked.Count), i.Description, i.CategoryId, i.Category?.Name, i.BusinessImpact,
            i.Locations.Select(l => l.LocationId).ToList(), i.RootCause, i.ResolutionSummary, i.PostIncidentReview, i.ReviewCompletedAt,
            Convert.ToBase64String(i.RowVersion), timeline, linked.Select(t => TicketService.ToSummary(t, now, caller)).ToList());
    }

    public async Task<IncidentDetailDto> CreateAsync(IncidentRequest r, Caller caller, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var me = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        if (r.CategoryId is { } c) await TicketService.EnsureActiveAsync(db.TicketCategories, c, "Category", ct);
        var owner = r.OwnerId is { } oid ? await RequireStaffUserAsync(oid, ct) : me;
        var i = new Incident
        {
            Title = TextInput.Required(r.Title, 200, "Title"), Description = TextInput.Required(r.Description, 8000, "Description"),
            IsMajor = r.IsMajor, Priority = r.Priority, CategoryId = r.CategoryId, OwnerId = owner.Id,
            BusinessImpact = TextInput.Clean(r.BusinessImpact, 2000), AffectedProductionLines = TextInput.Clean(r.AffectedProductionLines, 500),
            StartedAt = r.StartedAt ?? now, EstimatedRestorationAt = r.EstimatedRestorationAt,
            CreatedById = caller.Id, CreatedAt = now, UpdatedAt = now,
        };
        await SetLocationsAsync(i, r.LocationIds, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.Incidents.Add(i);
        await db.SaveChangesAsync(ct);
        AddUpdate(i, caller.Id, IncidentUpdateKind.StatusChanged, $"{(i.IsMajor ? "Major incident" : "Incident")} declared by {me.DisplayName}. Owner: {owner.DisplayName}.", false);
        if (i.IsMajor)
            await tickets.NotifyStaffAsync(InAppKind.CriticalIncident, $"Major incident {i.DisplayNumber}: {i.Title}", i.BusinessImpact, null, caller.Id, ct);
        if (owner.Id != caller.Id) notify.InAppLink(owner.Id, InAppKind.IncidentUpdate, $"You own {i.DisplayNumber}", i.Title, $"/desk/incidents/{i.Number}");
        await db.SaveChangesAsync(ct);
        if (r.TicketNumbers.Count > 0) await LinkCoreAsync(i, r.TicketNumbers, caller, me, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        realtime.IncidentChanged(i.Number);
        return await GetAsync(i.Number, caller, ct);
    }

    public async Task<IncidentDetailDto> UpdateAsync(int number, IncidentUpdateRequest r, Caller caller, CancellationToken ct)
    {
        var i = await db.Incidents.Include(x => x.Locations).FirstOrDefaultAsync(x => x.Number == number, ct) ?? throw AppProblemException.NotFound("Incident");
        try { db.Entry(i).Property(x => x.RowVersion).OriginalValue = Convert.FromBase64String(r.RowVersion); }
        catch (FormatException) { throw AppProblemException.BadRequest("rowVersion is not valid."); }
        var me = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var now = clock.GetUtcNow();
        var changes = new List<string>();
        var publicNews = new List<string>();

        if (r.Title is not null && TextInput.Required(r.Title, 200, "Title") is var title && title != i.Title) { i.Title = title; changes.Add("title"); }
        if (r.Description is not null) { i.Description = TextInput.Required(r.Description, 8000, "Description"); changes.Add("description"); }
        if (r.IsMajor is { } major && major != i.IsMajor)
        {
            i.IsMajor = major;
            changes.Add(major ? "declared a major incident" : "no longer a major incident");
            if (major) await tickets.NotifyStaffAsync(InAppKind.CriticalIncident, $"Major incident {i.DisplayNumber}: {i.Title}", i.BusinessImpact, null, caller.Id, ct);
        }
        if (r.Priority is { } p && p != i.Priority) { i.Priority = p; changes.Add($"priority {TicketWorkflow.Label(p)}"); }
        if (r.OwnerId is { } oid && oid != (i.OwnerId ?? 0))
        {
            var owner = oid == 0 ? null : await RequireStaffUserAsync(oid, ct);
            i.OwnerId = owner?.Id;
            changes.Add($"owner {owner?.DisplayName ?? "none"}");
            if (owner is not null && owner.Id != caller.Id) notify.InAppLink(owner.Id, InAppKind.IncidentUpdate, $"You own {i.DisplayNumber}", i.Title, $"/desk/incidents/{i.Number}");
        }
        if (r.BusinessImpact is not null) { i.BusinessImpact = TextInput.Clean(r.BusinessImpact, 2000); changes.Add("business impact"); }
        if (r.AffectedProductionLines is not null) { i.AffectedProductionLines = TextInput.Clean(r.AffectedProductionLines, 500); changes.Add("affected lines"); }
        if (r.LocationIds is not null) { await SetLocationsAsync(i, r.LocationIds, ct); changes.Add("affected sites"); }
        if (r.StartedAt is { } started && started != i.StartedAt) { i.StartedAt = started; changes.Add("start time"); }
        if (r.ClearEstimatedRestoration && i.EstimatedRestorationAt is not null) { i.EstimatedRestorationAt = null; changes.Add("estimated restoration cleared"); }
        else if (r.EstimatedRestorationAt is { } eta && eta != i.EstimatedRestorationAt)
        {
            i.EstimatedRestorationAt = eta;
            changes.Add("estimated restoration");
            publicNews.Add("Estimated restoration time updated.");
        }
        if (r.RootCause is not null) { i.RootCause = TextInput.Clean(r.RootCause, 4000); changes.Add("root cause"); }
        if (r.ResolutionSummary is not null) { i.ResolutionSummary = TextInput.Clean(r.ResolutionSummary, 4000); changes.Add("resolution summary"); }
        if (r.PostIncidentReview is not null) { i.PostIncidentReview = TextInput.Clean(r.PostIncidentReview, 8000); changes.Add("post-incident review"); }
        if (r.ReviewCompleted is { } done)
        {
            if (done && i.Status is not (IncidentStatus.Resolved or IncidentStatus.Closed))
                throw AppProblemException.BadRequest("Complete the post-incident review after the incident is resolved.");
            if (done && string.IsNullOrWhiteSpace(i.PostIncidentReview)) throw AppProblemException.BadRequest("Write the post-incident review first.");
            i.ReviewCompletedAt = done ? i.ReviewCompletedAt ?? now : null;
            changes.Add(done ? "post-incident review completed" : "post-incident review reopened");
        }
        if (r.Status is { } s && s != i.Status)
        {
            if (s is IncidentStatus.Resolved or IncidentStatus.Closed && string.IsNullOrWhiteSpace(i.ResolutionSummary))
                throw AppProblemException.BadRequest("Add a resolution summary before resolving the incident.");
            if (s == IncidentStatus.Closed && i.IsMajor && i.ReviewCompletedAt is null)
                throw AppProblemException.BadRequest("A major incident is closed after its post-incident review is completed.");
            var from = i.Status;
            i.Status = s;
            i.ResolvedAt = s is IncidentStatus.Resolved or IncidentStatus.Closed ? i.ResolvedAt ?? now : null;
            AddUpdate(i, caller.Id, IncidentUpdateKind.StatusChanged, $"Status changed from {from} to {s} by {me.DisplayName}", true);
            publicNews.Add(s switch
            {
                IncidentStatus.Identified => "IT has found the cause and is working on a fix.",
                IncidentStatus.Monitoring => "A fix is in place and IT is monitoring.",
                IncidentStatus.Resolved => "The problem has been fixed.",
                IncidentStatus.Closed => "This incident is closed.",
                _ => "IT is investigating.",
            });
        }
        if (changes.Count == 0 && r.Status is null) return await GetAsync(number, caller, ct);
        if (changes.Count > 0) AddUpdate(i, caller.Id, IncidentUpdateKind.FieldChanged, $"{me.DisplayName} updated: {string.Join(", ", changes)}", false);
        i.UpdatedAt = now;
        if (publicNews.Count > 0) await TouchLinkedTicketsAsync(i, ct);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException)
        {
            throw AppProblemException.Conflict("Someone else updated this incident. Reload it, then make your change again.");
        }
        realtime.IncidentChanged(i.Number);
        return await GetAsync(number, caller, ct);
    }

    /// <summary>Adds a timeline entry. Public entries appear on every linked employee ticket (the incident's text only).</summary>
    public async Task<IncidentDetailDto> AddNoteAsync(int number, IncidentNoteRequest r, Caller caller, CancellationToken ct)
    {
        var i = await db.Incidents.FirstOrDefaultAsync(x => x.Number == number, ct) ?? throw AppProblemException.NotFound("Incident");
        AddUpdate(i, caller.Id, IncidentUpdateKind.Update, TextInput.Required(r.Body, 4000, "Update"), r.IsPublic);
        i.UpdatedAt = clock.GetUtcNow();
        if (r.IsPublic) await TouchLinkedTicketsAsync(i, ct, notifyRequesters: true);
        await db.SaveChangesAsync(ct);
        realtime.IncidentChanged(i.Number);
        return await GetAsync(number, caller, ct);
    }

    public async Task<IncidentDetailDto> LinkTicketsAsync(int number, IncidentTicketsRequest r, Caller caller, bool link, CancellationToken ct)
    {
        var i = await db.Incidents.FirstOrDefaultAsync(x => x.Number == number, ct) ?? throw AppProblemException.NotFound("Incident");
        var me = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        if (link) await LinkCoreAsync(i, r.TicketNumbers, caller, me, ct);
        else
        {
            var numbers = r.TicketNumbers.Distinct().ToList();
            foreach (var t in await db.Tickets.Where(t => numbers.Contains(t.Number) && t.IncidentId == i.Id).ToListAsync(ct))
            {
                t.IncidentId = null;
                tickets.Touch(t, isPublic: true);
                tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Unlinked from incident {i.DisplayNumber} by {me.DisplayName}", i.DisplayNumber, null);
                AddUpdate(i, caller.Id, IncidentUpdateKind.TicketUnlinked, $"{t.DisplayNumber} unlinked by {me.DisplayName}", false);
            }
        }
        i.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        realtime.IncidentChanged(i.Number);
        return await GetAsync(number, caller, ct);
    }

    private async Task LinkCoreAsync(Incident i, List<int> numbers, Caller caller, User me, CancellationToken ct)
    {
        numbers = numbers.Distinct().ToList();
        var found = await db.Tickets.Where(t => numbers.Contains(t.Number)).ToListAsync(ct);
        var missing = numbers.Except(found.Select(t => t.Number)).ToList();
        if (missing.Count > 0) throw AppProblemException.BadRequest("Tickets not found: " + string.Join(", ", missing.Select(Ticket.FormatNumber)));
        foreach (var t in found.Where(t => t.IncidentId != i.Id))
        {
            t.IncidentId = i.Id;
            tickets.Touch(t, isPublic: true);
            tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Linked to incident {i.DisplayNumber} by {me.DisplayName}", null, i.DisplayNumber);
            AddUpdate(i, caller.Id, IncidentUpdateKind.TicketLinked, $"{t.DisplayNumber} linked by {me.DisplayName}", false);
            notify.InApp(t.RequesterId, InAppKind.IncidentUpdate, $"Your ticket {t.DisplayNumber} is part of a known problem",
                $"IT is working on it as {i.DisplayNumber}: {i.Title}", t, staff: false);
        }
    }

    /// <summary>Public incident news moves each linked ticket's public "last updated" time and (optionally) tells its requester.</summary>
    private async Task TouchLinkedTicketsAsync(Incident i, CancellationToken ct, bool notifyRequesters = false)
    {
        foreach (var t in await db.Tickets.Where(t => t.IncidentId == i.Id && t.Status != TicketStatus.Closed).ToListAsync(ct))
        {
            tickets.Touch(t, isPublic: true);
            if (notifyRequesters) notify.InApp(t.RequesterId, InAppKind.IncidentUpdate, $"Update on {i.DisplayNumber}", i.Title, t, staff: false);
        }
    }

    /// <summary>The incident as an employee may see it on their own linked ticket.</summary>
    internal static async Task<IncidentBriefDto?> BriefAsync(HelpDeskDbContext db, int incidentId, CancellationToken ct)
    {
        var i = await db.Incidents.AsNoTracking().FirstOrDefaultAsync(x => x.Id == incidentId, ct);
        if (i is null) return null;
        var updates = await db.IncidentUpdates.AsNoTracking().Where(u => u.IncidentId == i.Id && u.IsPublic && u.Kind == IncidentUpdateKind.Update)
            .OrderByDescending(u => u.CreatedAt).Take(20).Select(u => new IncidentPublicUpdateDto(u.Body, u.CreatedAt)).ToListAsync(ct);
        return new IncidentBriefDto(i.Number, i.DisplayNumber, i.Title, i.Status, Label(i.Status), i.IsMajor, i.StartedAt, i.EstimatedRestorationAt, updates);
    }

    private void AddUpdate(Incident i, int? authorId, IncidentUpdateKind kind, string body, bool isPublic) =>
        db.IncidentUpdates.Add(new IncidentUpdate
        {
            Incident = i, AuthorId = authorId, Kind = kind, Body = body.Length > 4000 ? body[..4000] : body, IsPublic = isPublic, CreatedAt = clock.GetUtcNow(),
        });

    private async Task SetLocationsAsync(Incident i, List<int> ids, CancellationToken ct)
    {
        ids = ids.Distinct().ToList();
        if (await db.Locations.CountAsync(l => ids.Contains(l.Id), ct) != ids.Count) throw AppProblemException.BadRequest("A location is not valid.");
        db.IncidentLocations.RemoveRange(i.Locations.Where(l => !ids.Contains(l.LocationId)));
        foreach (var id in ids.Where(id => i.Locations.All(l => l.LocationId != id))) i.Locations.Add(new IncidentLocation { LocationId = id });
    }

    private async Task<User> RequireStaffUserAsync(int id, CancellationToken ct) =>
        await UserProvisioning.WhereStaff(db.Users, roleOptions.Value).FirstOrDefaultAsync(u => u.Id == id && u.IsActive, ct)
        ?? throw AppProblemException.BadRequest("The incident owner must be active IT Staff.");

    private static IQueryable<Incident> Includes(IQueryable<Incident> q) => q.Include(i => i.Owner).Include(i => i.Locations).ThenInclude(l => l.Location);

    private async Task<Dictionary<int, int>> LinkedCountsAsync(List<int> ids, CancellationToken ct) =>
        await db.Tickets.Where(t => t.IncidentId != null && ids.Contains(t.IncidentId.Value)).GroupBy(t => t.IncidentId!.Value)
            .Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);

    private static IncidentSummaryDto Summary(Incident i, int linked) => new(i.Number, i.DisplayNumber, i.Title, i.Status, Label(i.Status), i.IsMajor,
        i.Priority, TicketWorkflow.Label(i.Priority), i.Owner is null ? null : new PersonRef(i.Owner.Id, i.Owner.DisplayName),
        i.Locations.Select(l => l.Location?.Name ?? "").Where(n => n.Length > 0).OrderBy(n => n).ToList(), i.AffectedProductionLines,
        i.StartedAt, i.EstimatedRestorationAt, i.ResolvedAt, linked, i.UpdatedAt);
}
