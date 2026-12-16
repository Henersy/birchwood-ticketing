using System.Globalization;
using System.Text.Json;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>The signed-in caller, as resolved by authentication.</summary>
public sealed record Caller(int Id, AppRole Role)
{
    public bool IsStaff => Role >= AppRole.ITStaff;
    public bool IsAdmin => Role == AppRole.Administrator;
}

/// <summary>Extra options for creating a ticket (on someone's behalf, from the catalog or a template).</summary>
internal sealed record CreateOptions(
    int? CreatedById = null, TicketPriority? Priority = null, ServiceRequestType? RequestType = null, string? RequestDataJson = null,
    IReadOnlyList<string>? Tags = null, bool AssignToCreator = false);

public sealed class TicketService(
    HelpDeskDbContext db, NotificationService notify, IOptions<HelpDeskOptions> options, TimeProvider clock,
    SlaService sla, RealtimeNotifier realtime, IOptions<RoleMappingOptions> roleOptions)
{
    private HelpDeskOptions Opts => options.Value;

    // ---------- Queries ----------

    public async Task<PagedResult<TicketSummaryDto>> ListAsync(TicketQuery q, Caller caller, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var page = Math.Max(1, q.Page ?? 1);
        var size = Math.Clamp(q.PageSize ?? 25, 1, 100);
        var tickets = ApplySort(BuildQuery(q, caller, now), q.Sort, q.Dir, caller);
        var total = await tickets.CountAsync(ct);
        var items = await WithSummaryIncludes(tickets).Skip((page - 1) * size).Take(size).ToListAsync(ct);
        var tags = caller.IsStaff ? await TagsForAsync(items.Select(t => t.Id).ToList(), ct) : [];
        return new PagedResult<TicketSummaryDto>(items.Select(t => ToSummary(t, now, caller, tags.GetValueOrDefault(t.Id))).ToList(), page, size, total);
    }

    /// <summary>
    /// Every filter for the queue, search and export. The ownership restriction is applied first and no filter can widen it;
    /// staff-only filters are refused for requesters rather than silently ignored.
    /// </summary>
    internal IQueryable<Ticket> BuildQuery(TicketQuery q, Caller caller, DateTimeOffset now)
    {
        var tickets = db.Tickets.AsNoTracking();
        if (!caller.IsStaff)
        {
            tickets = tickets.Where(t => t.RequesterId == caller.Id);
            // The assignee filter is ignored for requesters (as before). Filters that would reveal IT-only data are refused.
            if (q.Tag is not null || q.Incident is not null || q.RequesterId is not null || q.AssetId is not null
                || q.Watching is not null || q.Favorites is not null || q.Sla is not null || q.Parent is not null || q.RequestTypeId is not null)
                throw AppProblemException.BadRequest("That filter is only available to IT.");
        }

        tickets = ApplyView(tickets, q.View, caller, now);

        var statuses = ParseList<TicketStatus>(q.Status, "status");
        if (statuses.Count > 0) tickets = tickets.Where(t => statuses.Contains(t.Status));
        var priorities = ParseList<TicketPriority>(q.Priority, "priority");
        if (priorities.Count > 0) tickets = tickets.Where(t => priorities.Contains(t.Priority));

        if (caller.IsStaff && !string.IsNullOrWhiteSpace(q.Assignee))
        {
            if (q.Assignee == "me") tickets = tickets.Where(t => t.AssigneeId == caller.Id);
            else if (q.Assignee == "none") tickets = tickets.Where(t => t.AssigneeId == null);
            else if (int.TryParse(q.Assignee, out var aid)) tickets = tickets.Where(t => t.AssigneeId == aid);
            else throw AppProblemException.BadRequest("assignee must be a technician id, 'me' or 'none'.");
        }
        if (q.CategoryId is { } cat) tickets = tickets.Where(t => t.CategoryId == cat);
        if (q.LocationId is { } loc) tickets = tickets.Where(t => t.LocationId == loc);
        if (q.DepartmentId is { } dep) tickets = tickets.Where(t => t.DepartmentId == dep);
        if (q.CreatedFrom is { } from) tickets = tickets.Where(t => t.CreatedAt >= from);
        if (q.CreatedTo is { } to) tickets = tickets.Where(t => t.CreatedAt <= to);
        // Requesters filter on the public "last updated" time; IT on the full one.
        if (q.UpdatedFrom is { } uf) tickets = caller.IsStaff ? tickets.Where(t => t.UpdatedAt >= uf) : tickets.Where(t => t.PublicUpdatedAt >= uf);
        if (q.UpdatedTo is { } ut) tickets = caller.IsStaff ? tickets.Where(t => t.UpdatedAt <= ut) : tickets.Where(t => t.PublicUpdatedAt <= ut);
        if (q.ResolvedFrom is { } rf) tickets = tickets.Where(t => t.ResolvedAt >= rf);
        if (q.ResolvedTo is { } rt) tickets = tickets.Where(t => t.ResolvedAt <= rt);
        var line = TextInput.Clean(q.ProductionLine, 100);
        if (line is not null) tickets = tickets.Where(t => t.ProductionLine != null && t.ProductionLine.Contains(line));
        if (!string.IsNullOrWhiteSpace(q.Approval))
        {
            var state = Enum.TryParse<ApprovalState>(q.Approval, true, out var a) && Enum.IsDefined(a) ? a : throw AppProblemException.BadRequest("Unknown approval state.");
            tickets = tickets.Where(t => t.ApprovalState == state);
        }

        if (caller.IsStaff)
        {
            var tag = TextInput.Clean(q.Tag, 40)?.ToLowerInvariant();
            if (tag is not null) tickets = tickets.Where(t => db.TicketTags.Any(x => x.TicketId == t.Id && x.Tag!.Name == tag));
            if (q.Incident is not null)
            {
                var n = ParseNumber(q.Incident, "INC-") ?? throw AppProblemException.BadRequest("incident must be an incident number.");
                tickets = tickets.Where(t => t.Incident!.Number == n);
            }
            if (q.RequesterId is { } rid) tickets = tickets.Where(t => t.RequesterId == rid);
            if (q.AssetId is { } asset) tickets = tickets.Where(t => t.AssetId == asset);
            if (q.Watching == true) tickets = tickets.Where(t => db.TicketWatchers.Any(w => w.TicketId == t.Id && w.UserId == caller.Id));
            if (q.Favorites == true) tickets = tickets.Where(t => db.FavoriteTickets.Any(f => f.TicketId == t.Id && f.UserId == caller.Id));
            if (q.RequestTypeId is { } typeId) tickets = tickets.Where(t => t.RequestTypeId == typeId);
            if (q.Parent is { } parent) tickets = tickets.Where(t => t.ParentTicket!.Number == parent);
            var open = TicketWorkflow.OpenStatuses.ToList();
            tickets = (q.Sla ?? "").ToLowerInvariant() switch
            {
                "" => tickets,
                "paused" => tickets.Where(t => t.SlaPausedAt != null && open.Contains(t.Status)),
                "breached" => tickets.Where(t => db.SlaEvents.Any(e => e.TicketId == t.Id && e.Kind == SlaEventKind.Breached)),
                "escalated" => tickets.Where(t => t.EscalationLevel > 0 || t.EscalatedAt != null),
                _ => throw AppProblemException.BadRequest("sla must be paused, breached or escalated."),
            };
        }

        var search = TextInput.Clean(q.Q, 100);
        if (search is not null)
        {
            var number = ParseTicketNumber(search);
            // Replies are searched too: all of them for IT, only public ones for the requester.
            tickets = caller.IsStaff
                ? tickets.Where(t => t.Number == number || t.Subject.Contains(search) || t.Description.Contains(search)
                                     || t.Requester!.DisplayName.Contains(search) || t.Requester.Email.Contains(search)
                                     || (t.ComputerNameOrAssetTag != null && t.ComputerNameOrAssetTag.Contains(search))
                                     || (t.Asset != null && (t.Asset.AssetTag.Contains(search) || t.Asset.ComputerName.Contains(search)))
                                     || db.TicketComments.Any(c => c.TicketId == t.Id && c.Body.Contains(search)))
                : tickets.Where(t => t.Number == number || t.Subject.Contains(search) || t.Description.Contains(search)
                                     || (t.ComputerNameOrAssetTag != null && t.ComputerNameOrAssetTag.Contains(search))
                                     || db.TicketComments.Any(c => c.TicketId == t.Id && !c.IsInternal && c.Body.Contains(search)));
        }
        return tickets;
    }

    /// <summary>Sorting for every queue column. Ties are broken by ticket number so paging is stable.</summary>
    internal static IQueryable<Ticket> ApplySort(IQueryable<Ticket> t, string? sort, string? dir, Caller caller)
    {
        var key = (sort ?? "updated").ToLowerInvariant();
        bool? asc = (dir ?? "").ToLowerInvariant() switch
        {
            "" => null, "asc" => true, "desc" => false,
            _ => throw AppProblemException.BadRequest("dir must be asc or desc."),
        };
        IOrderedQueryable<Ticket> By<TK>(System.Linq.Expressions.Expression<Func<Ticket, TK>> k, bool defaultAsc) =>
            asc ?? defaultAsc ? t.OrderBy(k) : t.OrderByDescending(k);
        var ordered = key switch
        {
            // A requester sorting by "last updated" must not be able to infer internal activity from the order.
            "updated" => caller.IsStaff ? By(x => x.UpdatedAt, false) : By(x => x.PublicUpdatedAt, false),
            "created" => By(x => x.CreatedAt, false),
            "number" => By(x => x.Number, false),
            "priority" => By(x => x.Priority, true),
            "status" => By(x => x.Status, true),
            "subject" => By(x => x.Subject, true),
            "requester" => By(x => x.Requester!.DisplayName, true),
            "location" => By(x => x.Location!.Name, true),
            "assignee" => By(x => x.Assignee == null ? "" : x.Assignee.DisplayName, true),
            "due" => (asc ?? true) ? t.OrderBy(x => x.ResolutionDueAt == null).ThenBy(x => x.ResolutionDueAt)
                                   : t.OrderBy(x => x.ResolutionDueAt == null).ThenByDescending(x => x.ResolutionDueAt),
            _ => throw AppProblemException.BadRequest("sort must be one of updated, created, number, priority, status, subject, requester, location, assignee, due."),
        };
        return key == "number" ? ordered : ordered.ThenByDescending(x => x.Number);
    }

    private IQueryable<Ticket> ApplyView(IQueryable<Ticket> t, string? view, Caller caller, DateTimeOffset now)
    {
        var open = TicketWorkflow.OpenStatuses.ToList();
        switch ((view ?? "all").ToLowerInvariant())
        {
            case "all": return t;
            case "open": return t.Where(x => open.Contains(x.Status));
            case "resolved": return t.Where(x => x.Status == TicketStatus.Resolved || x.Status == TicketStatus.Closed);
        }
        if (!caller.IsStaff) throw AppProblemException.BadRequest("view must be open, resolved or all.");
        return view!.ToLowerInvariant() switch
        {
            "mine" => t.Where(x => open.Contains(x.Status) && x.AssigneeId == caller.Id),
            "unassigned" => t.Where(x => open.Contains(x.Status) && x.AssigneeId == null),
            "critical" => t.Where(x => open.Contains(x.Status) && x.Priority == TicketPriority.P1Critical),
            "waiting" => t.Where(x => x.Status == TicketStatus.WaitingOnRequester),
            "overdue" => t.Where(x => open.Contains(x.Status) && x.SlaPausedAt == null && x.ResolutionDueAt < now),
            "resolved-today" => t.Where(x => x.ResolvedAt >= StartOfToday(now)),
            "recent" => t.Where(x => x.UpdatedAt >= now.AddHours(-24)),
            "approval" => t.Where(x => x.ApprovalState == ApprovalState.Pending && open.Contains(x.Status)),
            _ => throw AppProblemException.BadRequest("Unknown view."),
        };
    }

    public async Task<DashboardDto> DashboardAsync(Caller caller, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var today = StartOfToday(now);
        var open = TicketWorkflow.OpenStatuses.ToList();
        var openTickets = db.Tickets.AsNoTracking().Where(t => open.Contains(t.Status));

        var counts = await openTickets.GroupBy(_ => 1).Select(g => new
        {
            Mine = g.Count(t => t.AssigneeId == caller.Id),
            Unassigned = g.Count(t => t.AssigneeId == null),
            All = g.Count(),
            Critical = g.Count(t => t.Priority == TicketPriority.P1Critical),
            Waiting = g.Count(t => t.Status == TicketStatus.WaitingOnRequester),
            Overdue = g.Count(t => t.SlaPausedAt == null && t.ResolutionDueAt < now),
        }).FirstOrDefaultAsync(ct);

        var resolvedToday = await db.Tickets.CountAsync(t => t.ResolvedAt >= today, ct);
        var recent = await db.Tickets.CountAsync(t => t.UpdatedAt >= now.AddHours(-24), ct);

        var critical = await WithSummaryIncludes(openTickets.Where(t => t.Priority == TicketPriority.P1Critical))
            .OrderBy(t => t.CreatedAt).Take(20).ToListAsync(ct);

        var workload = await UserProvisioning.WhereStaff(db.Users.AsNoTracking(), roleOptions.Value)
            .Where(u => u.IsActive)
            .Select(u => new WorkloadDto(u.Id, u.DisplayName,
                openTickets.Count(t => t.AssigneeId == u.Id),
                openTickets.Count(t => t.AssigneeId == u.Id && t.Priority == TicketPriority.P1Critical),
                openTickets.Count(t => t.AssigneeId == u.Id && t.SlaPausedAt == null && t.ResolutionDueAt < now),
                u.Availability))
            .ToListAsync(ct);
        workload = [.. workload.OrderByDescending(w => w.Open).ThenBy(w => w.Name)];

        var activity = await db.TicketActivities.AsNoTracking().Include(a => a.Ticket).Include(a => a.Actor)
            .OrderByDescending(a => a.Id).Take(15).ToListAsync(ct);

        return new DashboardDto(counts?.Mine ?? 0, counts?.Unassigned ?? 0, counts?.All ?? 0, counts?.Critical ?? 0,
            counts?.Waiting ?? 0, counts?.Overdue ?? 0, resolvedToday, recent,
            critical.Select(t => ToSummary(t, now, caller)).ToList(), workload,
            activity.Select(a => new RecentActivityDto(a.Id, a.Ticket!.Number, a.Ticket.DisplayNumber, a.Ticket.Subject, a.Type, a.Description,
                a.Actor is null ? null : new PersonRef(a.Actor.Id, a.Actor.DisplayName), a.IsInternal, a.CreatedAt)).ToList());
    }

    public async Task<TicketDetailDto> GetAsync(int number, Caller caller, CancellationToken ct)
    {
        var t = await LoadForCallerAsync(number, caller, ct);
        if (caller.IsStaff) await RecordRecentAsync(t.Id, caller.Id, ct);
        return await ToDetailAsync(t, caller, ct);
    }

    /// <summary>Remembers the last 20 tickets a technician opened ("recently viewed").</summary>
    private async Task RecordRecentAsync(int ticketId, int userId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var updated = await db.RecentTickets.Where(r => r.UserId == userId && r.TicketId == ticketId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.ViewedAt, now), ct);
        if (updated == 0)
        {
            try
            {
                db.RecentTickets.Add(new RecentTicket { UserId = userId, TicketId = ticketId, ViewedAt = now });
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException) { db.ChangeTracker.Clear(); } // opened twice at the same moment
            var keep = await db.RecentTickets.Where(r => r.UserId == userId).OrderByDescending(r => r.ViewedAt).Skip(20).Select(r => r.TicketId).ToListAsync(ct);
            if (keep.Count > 0) await db.RecentTickets.Where(r => r.UserId == userId && keep.Contains(r.TicketId)).ExecuteDeleteAsync(ct);
        }
    }

    // ---------- Commands ----------

    public async Task<TicketDetailDto> CreateAsync(CreateTicketRequest r, Caller caller, CancellationToken ct)
    {
        var requester = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var t = await CreateCoreAsync(r, requester, caller, new CreateOptions(), ct);
        return await ToDetailAsync(t, caller, ct);
    }

    /// <summary>IT creates a ticket for an employee (phone call, walk-up). The requester can then see it as their own.</summary>
    public async Task<TicketDetailDto> CreateOnBehalfAsync(OnBehalfRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var requester = await db.Users.FirstOrDefaultAsync(u => u.Id == r.RequesterId && u.IsActive, ct)
                        ?? throw AppProblemException.BadRequest("Choose an active person as the requester.");
        List<string> tags = [];
        if (r.TemplateId is { } tid)
        {
            var tpl = await db.TicketTemplates.AsNoTracking().FirstOrDefaultAsync(x => x.Id == tid && x.IsActive, ct)
                      ?? throw AppProblemException.BadRequest("Template not found.");
            tags = SplitTags(tpl.Tags);
        }
        var t = await CreateCoreAsync(r.Ticket, requester, caller,
            new CreateOptions(CreatedById: caller.Id, Priority: r.Priority, Tags: tags, AssignToCreator: r.AssignToMe), ct);
        return await ToDetailAsync(t, caller, ct);
    }

    internal async Task<Ticket> CreateCoreAsync(CreateTicketRequest r, User requester, Caller caller, CreateOptions o, CancellationToken ct)
    {
        await EnsureActiveAsync(db.TicketCategories, r.CategoryId, "Category", ct);
        await EnsureActiveAsync(db.Locations, r.LocationId, "Location", ct);
        if (r.DepartmentId is { } d) await EnsureActiveAsync(db.Departments, d, "Department", ct);

        var now = clock.GetUtcNow();
        var impact = r.BusinessImpact!.Value;
        var t = new Ticket
        {
            Subject = TextInput.Required(r.Subject, 200, "Subject"),
            Description = TextInput.Required(r.Description, 8000, "Description"),
            CategoryId = r.CategoryId, LocationId = r.LocationId, DepartmentId = r.DepartmentId ?? requester.DepartmentId,
            ProductionLine = TextInput.Clean(r.ProductionLine, 100),
            ComputerNameOrAssetTag = TextInput.Clean(r.ComputerNameOrAssetTag, 100),
            ContactInfo = TextInput.Clean(r.ContactInfo, 200),
            BusinessImpact = impact,
            Priority = o.Priority
                       ?? await db.ImpactPriorityRules.Where(x => x.Impact == impact).Select(x => (TicketPriority?)x.Priority).FirstOrDefaultAsync(ct)
                       ?? TicketWorkflow.SuggestedPriority(impact),
            Status = TicketStatus.Open, RequesterId = requester.Id, CreatedAt = now, UpdatedAt = now, PublicUpdatedAt = now,
            CreatedById = o.CreatedById, RequestTypeId = o.RequestType?.Id, RequestDataJson = o.RequestDataJson,
        };
        t.AssetId = await MatchAssetAsync(t.ComputerNameOrAssetTag, ct);
        t.Location = await db.Locations.FirstAsync(l => l.Id == t.LocationId, ct);
        var policy = await sla.ApplyAsync(t, now, ct);

        // One transaction: the ticket, its first activity entry, approvals and notifications are saved together or not at all.
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            db.Tickets.Add(t);
            await db.SaveChangesAsync(ct); // assigns the ticket number from the database sequence
            var creator = o.CreatedById is { } cid && cid != requester.Id ? await db.Users.FirstAsync(u => u.Id == cid, ct) : null;
            AddActivity(t, caller.Id, ActivityType.Created, creator is null
                ? $"Ticket submitted by {requester.DisplayName}"
                : $"Ticket logged by {creator.DisplayName} on behalf of {requester.DisplayName}");
            notify.TicketSubmitted(t, requester, policy?.NotifyImmediately ?? false);
            if (creator is not null)
                notify.InApp(requester.Id, InAppKind.StatusChanged, $"IT logged {t.DisplayNumber} for you", t.Subject, t, staff: false);
            if (o.RequestType is not null) await ApprovalService.StartAsync(db, notify, realtime, roleOptions.Value, t, o.RequestType, requester, now, ct);
            await sla.SyncPauseAsync(t, ct);
            if (o.Tags is { Count: > 0 }) await SetTagsCoreAsync(t, o.Tags, ct);
            if (policy?.NotifyImmediately == true) await NotifyStaffAsync(InAppKind.CriticalIncident,
                $"{TicketWorkflow.Label(t.Priority)}: {t.DisplayNumber}", $"{t.Subject} ({t.Location.Name})", t, exceptUserId: caller.Id, ct);

            if (o.AssignToCreator && caller.IsStaff) await AssignCoreAsync(t, caller.Id, caller, ct);
            else if (t.ApprovalState != ApprovalState.Pending && await AutoAssignEnabledAsync(ct))
            {
                var best = (await SuggestAssigneesAsync(t, ct)).FirstOrDefault(s => s.Availability == TechnicianAvailability.Available);
                if (best is not null)
                {
                    await AssignCoreAsync(t, best.Technician.Id, caller, ct, systemReason: "automatic assignment");
                }
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        realtime.TicketChanged(t.Number, t.RequesterId, isPublic: true);
        return t;
    }

    public async Task<TicketDetailDto> UpdateAsync(int number, UpdateTicketRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var t = await LoadForCallerAsync(number, caller, ct);
        SetExpectedVersion(t, r.RowVersion);
        var actor = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var isPublic = await ApplyChangesAsync(t, r.Status, r.Priority, r.CategoryId, r.LocationId, r.DepartmentId, r.ProductionLine, r.AssetId,
            r.ResolutionNotes, caller, actor, ct);
        Touch(t, isPublic);
        await NotifyWatchersAsync(t, caller.Id, $"{t.DisplayNumber} was updated by {actor.DisplayName}", ct);
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
    }

    /// <summary>Changes several tickets the same way. Every ticket is checked first; all succeed or none do.</summary>
    public async Task<int> BulkUpdateAsync(BulkUpdateRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        if (r.Status is null && r.Priority is null && r.CategoryId is null)
            throw AppProblemException.BadRequest("Choose a status, priority or category to change.");
        var numbers = r.TicketNumbers.Distinct().ToList();
        return await RetryOnConcurrencyAsync(async () =>
        {
            var tickets = await db.Tickets.Where(t => numbers.Contains(t.Number)).ToListAsync(ct);
            var missing = numbers.Except(tickets.Select(t => t.Number)).ToList();
            if (missing.Count > 0) throw AppProblemException.BadRequest("Tickets not found: " + string.Join(", ", missing.Select(Ticket.FormatNumber)));
            var actor = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            foreach (var t in tickets)
            {
                try
                {
                    var isPublic = await ApplyChangesAsync(t, r.Status, r.Priority, r.CategoryId, null, null, null, null,
                        r.Status == TicketStatus.Resolved ? r.ResolutionNotes : null, caller, actor, ct);
                    Touch(t, isPublic);
                }
                catch (AppProblemException e)
                {
                    throw AppProblemException.BadRequest($"{t.DisplayNumber}: {e.Detail ?? e.Title} Nothing was changed.");
                }
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return tickets.Count;
        }, ct);
    }

    /// <summary>Applies IT changes to one ticket. Returns whether anything the requester can see changed.</summary>
    private async Task<bool> ApplyChangesAsync(Ticket t, TicketStatus? status, TicketPriority? priority, int? categoryId, int? locationId,
        int? departmentId, string? productionLine, int? assetId, string? resolutionNotes, Caller caller, User actor, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var requester = await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct);
        var isPublic = false;

        if (resolutionNotes is not null)
        {
            var notes = TextInput.Clean(resolutionNotes, 4000);
            if (notes != t.ResolutionNotes) { t.ResolutionNotes = notes; isPublic = true; }
        }

        if (priority is { } p && p != t.Priority)
        {
            var old = t.Priority;
            t.Priority = p;
            var policy = await sla.ApplyAsync(t, t.CreatedAt, ct);
            AddActivity(t, caller.Id, ActivityType.PriorityChanged,
                $"Priority changed from {TicketWorkflow.Label(old)} to {TicketWorkflow.Label(p)} by {actor.DisplayName}",
                TicketWorkflow.Label(old), TicketWorkflow.Label(p));
            if (policy?.NotifyImmediately == true && p < old)
            {
                t.Location ??= await db.Locations.FirstAsync(l => l.Id == t.LocationId, ct);
                notify.CriticalIncident(t, actor.DisplayName);
                await NotifyStaffAsync(InAppKind.CriticalIncident, $"{TicketWorkflow.Label(p)}: {t.DisplayNumber}", t.Subject, t, caller.Id, ct);
            }
            isPublic = true;
        }

        if (categoryId is { } c && c != t.CategoryId)
        {
            await EnsureActiveAsync(db.TicketCategories, c, "Category", ct);
            await FieldChangedAsync(t, caller, actor, "Category", t.CategoryId, c, db.TicketCategories, x => x.Name, ct);
            t.CategoryId = c;
            isPublic = true;
        }
        if (locationId is { } l && l != t.LocationId)
        {
            await EnsureActiveAsync(db.Locations, l, "Location", ct);
            await FieldChangedAsync(t, caller, actor, "Location", t.LocationId, l, db.Locations, x => x.Name, ct);
            t.LocationId = l;
            isPublic = true;
        }
        if (departmentId is { } d && d != t.DepartmentId)
        {
            await EnsureActiveAsync(db.Departments, d, "Department", ct);
            await FieldChangedAsync(t, caller, actor, "Department", t.DepartmentId, d, db.Departments, x => x.Name, ct);
            t.DepartmentId = d;
            isPublic = true;
        }
        if (productionLine is not null)
        {
            var line = TextInput.Clean(productionLine, 100);
            if (line != t.ProductionLine)
            {
                AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Production line set to \"{line ?? "none"}\" by {actor.DisplayName}");
                t.ProductionLine = line;
                isPublic = true;
            }
        }
        if (assetId is { } aid && aid != t.AssetId)
        {
            var asset = await db.Assets.FirstOrDefaultAsync(a => a.Id == aid, ct) ?? throw AppProblemException.BadRequest("Asset not found.");
            t.AssetId = asset.Id;
            AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Linked to asset {asset.AssetTag} ({asset.ComputerName}) by {actor.DisplayName}", isInternal: true);
        }

        if (status is { } s && s != t.Status)
        {
            if (!TicketWorkflow.CanTransition(t.Status, s, caller.Role))
                throw AppProblemException.BadRequest($"A ticket can't move from {TicketWorkflow.Label(t.Status)} to {TicketWorkflow.Label(s)}.");
            // A service request can't be worked on or completed before it is approved (it can only be closed/cancelled).
            if (t.ApprovalState == ApprovalState.Pending && s != TicketStatus.Closed)
                throw AppProblemException.BadRequest("This request is waiting for approval. It can only be closed until every approval stage has approved it.");
            if (t.ApprovalState == ApprovalState.Rejected && TicketWorkflow.IsOpen(s))
                throw AppProblemException.BadRequest("This request was rejected. Ask the employee to submit a new request.");
            if (s == TicketStatus.Resolved && string.IsNullOrWhiteSpace(t.ResolutionNotes))
                throw AppProblemException.BadRequest("Add resolution notes before resolving the ticket.");

            var from = t.Status;
            t.Status = s;
            if (s == TicketStatus.Resolved) { t.ResolvedAt = now; t.FirstResponseAt ??= now; }
            if (s == TicketStatus.Closed) t.ClosedAt = now;
            if (TicketWorkflow.IsOpen(s) && !TicketWorkflow.IsOpen(from))
            {
                t.ResolvedAt = null; t.ClosedAt = null;
                await sla.ApplyAsync(t, now, ct, resolutionOnly: true);
            }
            AddActivity(t, caller.Id, s == TicketStatus.Resolved ? ActivityType.Resolved : ActivityType.StatusChanged,
                $"Status changed from {TicketWorkflow.Label(from)} to {TicketWorkflow.Label(s)} by {actor.DisplayName}",
                TicketWorkflow.Label(from), TicketWorkflow.Label(s));
            notify.StatusChanged(t, requester, from);
            await sla.SyncPauseAsync(t, ct);
            isPublic = true;
        }
        return isPublic;
    }

    public async Task<TicketDetailDto> AssignAsync(int number, AssignRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        async Task<TicketDetailDto> Run()
        {
            var t = await LoadForCallerAsync(number, caller, ct);
            if (r.RowVersion is not null) SetExpectedVersion(t, r.RowVersion);
            await AssignCoreAsync(t, r.AssigneeId, caller, ct);
            await db.SaveChangesAsync(ct);
            return await ToDetailAsync(t, caller, ct);
        }
        // With an explicit rowVersion the caller wants a conflict reported; without one, apply on top of the latest version.
        return r.RowVersion is null ? await RetryOnConcurrencyAsync(Run, ct) : await Run();
    }

    /// <summary>Assigns many tickets at once. All succeed or none do.</summary>
    public async Task<int> BulkAssignAsync(BulkAssignRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var numbers = r.TicketNumbers.Distinct().ToList();
        return await RetryOnConcurrencyAsync(async () =>
        {
            var tickets = await db.Tickets.Where(t => numbers.Contains(t.Number)).ToListAsync(ct);
            var missing = numbers.Except(tickets.Select(t => t.Number)).ToList();
            if (missing.Count > 0) throw AppProblemException.BadRequest("Tickets not found: " + string.Join(", ", missing.Select(Ticket.FormatNumber)));
            foreach (var t in tickets) await AssignCoreAsync(t, r.AssigneeId, caller, ct);
            await db.SaveChangesAsync(ct);
            return tickets.Count;
        }, ct);
    }

    internal async Task AssignCoreAsync(Ticket t, int? assigneeId, Caller caller, CancellationToken ct, string? systemReason = null)
    {
        if (t.AssigneeId == assigneeId) return;
        if (t.Status == TicketStatus.Closed) throw AppProblemException.BadRequest($"{t.DisplayNumber} is closed.");
        var actor = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        User? tech = null;
        if (assigneeId is { } id)
        {
            // Uses the effective role (Entra groups and the configured role source), not just the role stored in the app.
            tech = await UserProvisioning.WhereStaff(db.Users, roleOptions.Value).FirstOrDefaultAsync(u => u.Id == id && u.IsActive, ct);
            if (tech is null) throw AppProblemException.BadRequest("Tickets can only be assigned to active IT Staff or Administrators.");
        }
        var oldName = t.AssigneeId is { } oldId ? (await db.Users.FirstAsync(u => u.Id == oldId, ct)).DisplayName : null;
        t.AssigneeId = assigneeId;
        Touch(t, isPublic: true);
        var by = systemReason is null ? $"by {actor.DisplayName}" : $"({systemReason})";
        if (tech is null)
        {
            AddActivity(t, caller.Id, ActivityType.Unassigned, $"Unassigned from {oldName} {by}", oldName, null);
        }
        else
        {
            var verb = oldName is null ? "Assigned" : "Reassigned";
            AddActivity(t, systemReason is null ? caller.Id : null, ActivityType.Assigned, $"{verb} to {tech.DisplayName} {by}", oldName, tech.DisplayName);
            notify.TechnicianAssigned(t, tech, await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct), systemReason is null ? caller.Id : 0);
        }
    }

    /// <summary>Replies never conflict with each other: if the ticket row changed meanwhile, the reply is simply re-applied.</summary>
    public Task<TicketDetailDto> AddCommentAsync(int number, AddCommentRequest r, Caller caller, CancellationToken ct) =>
        RetryOnConcurrencyAsync(() => AddCommentCoreAsync(number, r, caller, ct), ct);

    private async Task<TicketDetailDto> AddCommentCoreAsync(int number, AddCommentRequest r, Caller caller, CancellationToken ct)
    {
        var t = await LoadForCallerAsync(number, caller, ct);
        if (r.IsInternal && !caller.IsStaff) throw AppProblemException.Forbidden("Only IT can add internal notes.");
        if (t.Status == TicketStatus.Closed && !caller.IsStaff)
            throw AppProblemException.BadRequest("This ticket is closed. Please submit a new ticket.");

        var author = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var now = clock.GetUtcNow();
        var body = TextInput.Required(r.Body, 8000, "Reply");
        db.TicketComments.Add(new TicketComment { TicketId = t.Id, AuthorId = author.Id, Body = body, IsInternal = r.IsInternal, CreatedAt = now });

        if (r.IsInternal)
        {
            // Only the IT-side "last updated" time moves, so a requester can't tell a note was added.
            Touch(t, isPublic: false);
            AddActivity(t, caller.Id, ActivityType.InternalNote, $"Internal note added by {author.DisplayName}", isInternal: true);
            await NotifyWatchersAsync(t, caller.Id, $"Internal note on {t.DisplayNumber} from {author.DisplayName}", ct);
        }
        else
        {
            Touch(t, isPublic: true);
            AddActivity(t, caller.Id, ActivityType.PublicReply, $"Reply from {author.DisplayName}");
            if (caller.IsStaff && caller.Id != t.RequesterId) t.FirstResponseAt ??= now;
            // A requester replying to a ticket that was waiting on them puts it back in IT's queue.
            if (caller.Id == t.RequesterId && t.Status == TicketStatus.WaitingOnRequester)
            {
                t.Status = TicketStatus.Open;
                AddActivity(t, caller.Id, ActivityType.StatusChanged, "Status changed to Open after the requester replied",
                    TicketWorkflow.Label(TicketStatus.WaitingOnRequester), TicketWorkflow.Label(TicketStatus.Open));
                await sla.SyncPauseAsync(t, ct);
            }
            var requester = await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct);
            var assignee = t.AssigneeId is { } aid ? await db.Users.FirstAsync(u => u.Id == aid, ct) : null;
            notify.ReplyAdded(t, author, caller.IsStaff && caller.Id != t.RequesterId, requester, assignee);
            await NotifyWatchersAsync(t, caller.Id, $"New reply on {t.DisplayNumber} from {author.DisplayName}", ct, skipUserId: assignee?.Id);
        }
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
    }

    public Task<TicketDetailDto> ReopenAsync(int number, ReopenRequest r, Caller caller, CancellationToken ct) =>
        RetryOnConcurrencyAsync(() => ReopenCoreAsync(number, r, caller, ct), ct);

    private async Task<TicketDetailDto> ReopenCoreAsync(int number, ReopenRequest r, Caller caller, CancellationToken ct)
    {
        var t = await LoadForCallerAsync(number, caller, ct);
        if (t.RequesterId != caller.Id)
            throw AppProblemException.Forbidden("Only the person who submitted the ticket can reopen it. IT can change the status instead.");
        var now = clock.GetUtcNow();
        if (!TicketWorkflow.CanRequesterReopen(t, now, Opts.ReopenWindowDays))
            throw AppProblemException.BadRequest(t.Status == TicketStatus.Resolved
                ? $"Tickets can only be reopened within {Opts.ReopenWindowDays} days of being resolved. Please submit a new ticket."
                : "Only resolved tickets can be reopened.");

        var requester = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var reason = TextInput.Required(r.Reason, 2000, "Reason");
        t.Status = TicketStatus.Open;
        t.ResolvedAt = null;
        Touch(t, isPublic: true);
        await sla.ApplyAsync(t, now, ct, resolutionOnly: true);
        db.TicketComments.Add(new TicketComment { TicketId = t.Id, AuthorId = caller.Id, Body = "Reopened: " + reason, CreatedAt = now });
        AddActivity(t, caller.Id, ActivityType.Reopened, $"Reopened by {requester.DisplayName}",
            TicketWorkflow.Label(TicketStatus.Resolved), TicketWorkflow.Label(TicketStatus.Open));
        var assignee = t.AssigneeId is { } aid ? await db.Users.FirstAsync(u => u.Id == aid, ct) : null;
        notify.ReplyAdded(t, requester, false, requester, assignee);
        await NotifyWatchersAsync(t, caller.Id, $"{t.DisplayNumber} was reopened by {requester.DisplayName}", ct, skipUserId: assignee?.Id);
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
    }

    public Task<TicketDetailDto> CloseAsRequesterAsync(int number, CloseRequest r, Caller caller, CancellationToken ct) =>
        RetryOnConcurrencyAsync(() => CloseAsRequesterCoreAsync(number, r, caller, ct), ct);

    /// <summary>
    /// The requester closes their own ticket ("it's fixed now" or "no longer needed"). IT closes tickets through the
    /// normal status change instead. A closed ticket can't be reopened by the requester; they submit a new one.
    /// </summary>
    private async Task<TicketDetailDto> CloseAsRequesterCoreAsync(int number, CloseRequest r, Caller caller, CancellationToken ct)
    {
        var t = await LoadForCallerAsync(number, caller, ct);
        if (t.RequesterId != caller.Id)
            throw AppProblemException.Forbidden("Only the person who submitted the ticket can close it here. IT can change the status instead.");
        if (t.Status == TicketStatus.Closed) throw AppProblemException.BadRequest($"{t.DisplayNumber} is already closed.");

        var now = clock.GetUtcNow();
        var requester = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var reason = TextInput.Clean(r.Reason, 2000);
        var from = t.Status;
        t.Status = TicketStatus.Closed;
        t.ClosedAt = now;
        Touch(t, isPublic: true);
        db.TicketComments.Add(new TicketComment
        {
            TicketId = t.Id, AuthorId = caller.Id, CreatedAt = now,
            Body = string.IsNullOrEmpty(reason) ? "Closed by the requester." : "Closed by the requester: " + reason,
        });
        AddActivity(t, caller.Id, ActivityType.StatusChanged, $"Closed by {requester.DisplayName}",
            TicketWorkflow.Label(from), TicketWorkflow.Label(TicketStatus.Closed));
        var assignee = t.AssigneeId is { } aid ? await db.Users.FirstAsync(u => u.Id == aid, ct) : null;
        notify.ReplyAdded(t, requester, false, requester, assignee);
        await NotifyWatchersAsync(t, caller.Id, $"{t.DisplayNumber} was closed by {requester.DisplayName}", ct, skipUserId: assignee?.Id);
        await sla.SyncPauseAsync(t, ct);
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
    }

    // ---------- Assignment suggestions ----------

    public async Task<IReadOnlyList<AssignmentSuggestionDto>> SuggestionsAsync(int number, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var t = await LoadForCallerAsync(number, caller, ct);
        return await SuggestAssigneesAsync(t, ct);
    }

    /// <summary>
    /// Ranks technicians for a ticket by availability, current open workload (critical tickets weigh more), same site and
    /// category skill. Suggestions only: nothing is assigned unless an Administrator turned automatic assignment on.
    /// </summary>
    internal async Task<IReadOnlyList<AssignmentSuggestionDto>> SuggestAssigneesAsync(Ticket t, CancellationToken ct)
    {
        var open = TicketWorkflow.OpenStatuses.ToList();
        var techs = await UserProvisioning.WhereStaff(db.Users.AsNoTracking(), roleOptions.Value).Where(u => u.IsActive)
            .Select(u => new
            {
                u.Id, u.DisplayName, u.Availability, u.LocationId,
                Open = db.Tickets.Count(x => x.AssigneeId == u.Id && open.Contains(x.Status)),
                Critical = db.Tickets.Count(x => x.AssigneeId == u.Id && open.Contains(x.Status) && x.Priority == TicketPriority.P1Critical),
                Skill = db.TechnicianSkills.Any(s => s.UserId == u.Id && s.CategoryId == t.CategoryId),
            }).ToListAsync(ct);
        return techs.Select(x =>
        {
            var reasons = new List<string>();
            double score = 100;
            score += x.Availability switch { TechnicianAvailability.Available => 40, TechnicianAvailability.Busy => 0, _ => -200 };
            reasons.Add(x.Availability == TechnicianAvailability.Available ? "Available" : $"Status: {x.Availability}");
            score -= x.Open * 6 + x.Critical * 15;
            reasons.Add($"{x.Open} open ticket{(x.Open == 1 ? "" : "s")}" + (x.Critical > 0 ? $", {x.Critical} critical" : ""));
            var sameSite = x.LocationId == t.LocationId;
            if (sameSite) { score += 20; reasons.Add("Same site"); }
            if (x.Skill) { score += 25; reasons.Add("Knows this category"); }
            return new AssignmentSuggestionDto(new PersonRef(x.Id, x.DisplayName), x.Availability, x.Open, x.Critical, sameSite, x.Skill, Math.Round(score, 1), reasons);
        }).OrderByDescending(s => s.Score).ThenBy(s => s.Technician.Name).ToList();
    }

    private async Task<bool> AutoAssignEnabledAsync(CancellationToken ct) =>
        await db.AppSettings.Where(s => s.Key == AppSettingKeys.AutoAssign).Select(s => s.Value).FirstOrDefaultAsync(ct) == "true";

    // ---------- Access control ----------

    /// <summary>
    /// Loads a ticket the caller may see. Requesters asking for someone else's ticket get the same 404 as a
    /// missing ticket (so ticket numbers can't be probed), and the attempt is written to the audit log.
    /// </summary>
    internal async Task<Ticket> LoadForCallerAsync(int number, Caller caller, CancellationToken ct)
    {
        var t = await db.Tickets.FirstOrDefaultAsync(x => x.Number == number, ct);
        if (t is not null && (caller.IsStaff || t.RequesterId == caller.Id)) return t;
        if (t is not null)
        {
            db.AddAuditEvent("AccessDenied", nameof(Ticket), t.Id.ToString(CultureInfo.InvariantCulture),
                new { Ticket = t.DisplayNumber, Reason = "Requester attempted to access another employee's ticket" });
            await db.SaveChangesAsync(ct);
        }
        throw AppProblemException.NotFound("Ticket");
    }

    internal Task SyncSlaAsync(Ticket t, CancellationToken ct) => sla.SyncPauseAsync(t, ct);

    internal static void RequireStaff(Caller caller)
    {
        if (!caller.IsStaff) throw AppProblemException.Forbidden("Only IT can do this.");
    }

    // ---------- Helpers shared with the other ticket services ----------

    /// <summary>
    /// Marks a ticket as changed. Every change moves the IT-side time; only changes the requester can see move the public one.
    /// Also queues a real-time signal (sent after the request succeeds).
    /// </summary>
    internal void Touch(Ticket t, bool isPublic)
    {
        var now = clock.GetUtcNow();
        t.UpdatedAt = now;
        if (isPublic) t.PublicUpdatedAt = now;
        if (t.Number > 0) realtime.TicketChanged(t.Number, t.RequesterId, isPublic);
    }

    /// <summary>In-app notice to the ticket's watchers (IT staff), except the person who made the change.</summary>
    internal async Task NotifyWatchersAsync(Ticket t, int actorId, string title, CancellationToken ct, int? skipUserId = null)
    {
        var watchers = await db.TicketWatchers.Where(w => w.TicketId == t.Id && w.UserId != actorId && w.UserId != skipUserId)
            .Select(w => w.UserId).ToListAsync(ct);
        foreach (var w in watchers) notify.InApp(w, InAppKind.WatchedTicketUpdated, title, t.Subject, t, staff: true);
    }

    internal async Task NotifyStaffAsync(InAppKind kind, string title, string? body, Ticket? t, int? exceptUserId, CancellationToken ct)
    {
        var staff = await UserProvisioning.WhereStaff(db.Users, roleOptions.Value).Where(u => u.IsActive && u.Id != exceptUserId)
            .Select(u => u.Id).ToListAsync(ct);
        foreach (var id in staff) notify.InApp(id, kind, title, body, t, staff: true);
    }

    internal async Task SetTagsCoreAsync(Ticket t, IEnumerable<string> names, CancellationToken ct)
    {
        var wanted = names.Select(n => NormalizeTag(n)).Where(n => n is not null).Select(n => n!).Distinct().Take(20).ToList();
        var existing = await db.Tags.Where(x => wanted.Contains(x.Name)).ToListAsync(ct);
        foreach (var name in wanted.Except(existing.Select(e => e.Name)))
        {
            var tag = new Tag { Name = name, CreatedAt = clock.GetUtcNow() };
            db.Tags.Add(tag);
            existing.Add(tag);
        }
        var current = await db.TicketTags.Where(x => x.TicketId == t.Id).ToListAsync(ct);
        db.TicketTags.RemoveRange(current.Where(c => !existing.Any(e => e.Id == c.TagId)));
        foreach (var tag in existing.Where(e => e.Id == 0 || !current.Any(c => c.TagId == e.Id)))
            db.TicketTags.Add(new TicketTag { Ticket = t.Id == 0 ? t : null, TicketId = t.Id, Tag = tag, CreatedAt = clock.GetUtcNow() });
    }

    /// <summary>Tags are short lower-case words: letters, digits, dash and underscore.</summary>
    internal static string? NormalizeTag(string? s)
    {
        var clean = TextInput.Clean(s, 40)?.ToLowerInvariant().Replace(' ', '-');
        if (clean is null) return null;
        if (!clean.All(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_')) throw AppProblemException.BadRequest($"Tag \"{clean}\" can only contain letters, digits, - and _.");
        return clean;
    }

    internal static List<string> SplitTags(string? csv) =>
        (csv ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

    /// <summary>
    /// Re-runs an operation from scratch (fresh reads) when the ticket row was changed by someone else in between.
    /// Only for operations that don't depend on what the caller last saw (replies, assignment without rowVersion).
    /// </summary>
    internal async Task<T> RetryOnConcurrencyAsync<T>(Func<Task<T>> operation, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try { return await operation(); }
            catch (DbUpdateConcurrencyException) when (attempt < 5)
            {
                db.ChangeTracker.Clear();
                realtime.Discard();
                await Task.Delay(Random.Shared.Next(10, 50) * attempt, ct);
            }
        }
    }

    internal void SetExpectedVersion(Ticket t, string rowVersion)
    {
        byte[] expected;
        try { expected = Convert.FromBase64String(rowVersion); }
        catch (FormatException) { throw AppProblemException.BadRequest("rowVersion is not valid."); }
        db.Entry(t).Property(x => x.RowVersion).OriginalValue = expected;
    }

    private async Task<int?> MatchAssetAsync(string? text, CancellationToken ct)
    {
        if (text is null) return null;
        return await db.Assets.Where(a => a.AssetTag == text || a.ComputerName == text).Select(a => (int?)a.Id).FirstOrDefaultAsync(ct);
    }

    internal static async Task EnsureActiveAsync<T>(DbSet<T> set, int id, string what, CancellationToken ct) where T : class
    {
        var exists = await set.AnyAsync(e => EF.Property<int>(e, "Id") == id && EF.Property<bool>(e, "IsActive"), ct);
        if (!exists) throw AppProblemException.BadRequest($"{what} is not valid.");
    }

    private async Task FieldChangedAsync<T>(Ticket t, Caller caller, User actor, string field, int? oldId, int newId,
        DbSet<T> set, Func<T, string> name, CancellationToken ct) where T : class
    {
        var oldName = oldId is { } o ? name((await set.FindAsync([o], ct))!) : "none";
        var newName = name((await set.FindAsync([newId], ct))!);
        AddActivity(t, caller.Id, ActivityType.FieldChanged, $"{field} changed from {oldName} to {newName} by {actor.DisplayName}", oldName, newName);
    }

    internal void AddActivity(Ticket t, int? actorId, ActivityType type, string description, string? oldValue = null, string? newValue = null, bool isInternal = false) =>
        db.TicketActivities.Add(new TicketActivity
        {
            Ticket = t, ActorId = actorId, Type = type, IsInternal = isInternal, CreatedAt = clock.GetUtcNow(),
            Description = description.Length > 500 ? description[..500] : description,
            OldValue = oldValue?.Length > 200 ? oldValue[..200] : oldValue,
            NewValue = newValue?.Length > 200 ? newValue[..200] : newValue,
        });

    internal static int? ParseTicketNumber(string text) => ParseNumber(text, "BW-");

    internal static int? ParseNumber(string text, string prefix)
    {
        var s = text.Trim();
        if (s.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) s = s[prefix.Length..];
        return int.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;
    }

    private static List<T> ParseList<T>(string? csv, string name) where T : struct, Enum
    {
        if (string.IsNullOrWhiteSpace(csv)) return [];
        return csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(v => Enum.TryParse<T>(v, true, out var e) && Enum.IsDefined(e) ? e : throw AppProblemException.BadRequest($"Unknown {name} '{v}'."))
            .ToList();
    }

    private DateTimeOffset StartOfToday(DateTimeOffset now)
    {
        var tz = TimeZoneInfo.FindSystemTimeZoneById(Opts.TimeZone);
        var local = TimeZoneInfo.ConvertTime(now, tz);
        var midnight = new DateTime(local.Year, local.Month, local.Day, 0, 0, 0, DateTimeKind.Unspecified);
        return new DateTimeOffset(midnight, tz.GetUtcOffset(midnight));
    }

    internal static IQueryable<Ticket> WithSummaryIncludes(IQueryable<Ticket> q) =>
        q.Include(t => t.Category).Include(t => t.Location).Include(t => t.Department).Include(t => t.Requester).Include(t => t.Assignee)
         .Include(t => t.Incident);

    internal async Task<Dictionary<int, List<string>>> TagsForAsync(List<int> ticketIds, CancellationToken ct) =>
        (await db.TicketTags.AsNoTracking().Where(x => ticketIds.Contains(x.TicketId)).Select(x => new { x.TicketId, x.Tag!.Name }).ToListAsync(ct))
        .GroupBy(x => x.TicketId).ToDictionary(g => g.Key, g => g.Select(x => x.Name).OrderBy(n => n).ToList());

    /// <summary>List row. Requesters get the public "last updated" time and none of the IT-only fields.</summary>
    internal static TicketSummaryDto ToSummary(Ticket t, DateTimeOffset now, Caller caller, List<string>? tags = null) => new(
        t.Number, t.DisplayNumber, t.Subject, t.Status, TicketWorkflow.Label(t.Status), t.Priority, TicketWorkflow.Label(t.Priority),
        t.Category!.Name, t.Category.IsProductionRelated, t.Location!.Name, t.Department?.Name,
        new PersonRef(t.RequesterId, t.Requester!.DisplayName),
        t.Assignee is null ? null : new PersonRef(t.Assignee.Id, t.Assignee.DisplayName),
        t.CreatedAt, caller.IsStaff ? t.UpdatedAt : t.PublicUpdatedAt, t.ResolutionDueAt, IsOverdue(t, now),
        IsPaused(t), t.ApprovalState,
        caller.IsStaff ? t.Incident?.Number : null,
        caller.IsStaff ? t.EscalationLevel : 0,
        caller.IsStaff ? tags ?? [] : null,
        t.MergedIntoTicketId is not null);

    internal static bool IsPaused(Ticket t) => t.SlaPausedAt is not null && TicketWorkflow.IsOpen(t.Status);
    private static bool IsOverdue(Ticket t, DateTimeOffset now) => TicketWorkflow.IsOpen(t.Status) && t.SlaPausedAt is null && t.ResolutionDueAt < now;

    internal static TicketRefDto Ref(Ticket t) => new(t.Number, t.DisplayNumber, t.Subject, t.Status, TicketWorkflow.Label(t.Status));

    internal async Task<TicketDetailDto> ToDetailAsync(Ticket t, Caller caller, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var x = await db.Tickets.AsNoTracking()
            .Include(e => e.Category).Include(e => e.Location).Include(e => e.Department)
            .Include(e => e.Requester).Include(e => e.Assignee).Include(e => e.Asset)
            .FirstAsync(e => e.Id == t.Id, ct);

        // Requesters never receive internal notes, internal activity or internal attachments.
        var comments = await db.TicketComments.AsNoTracking().Include(c => c.Author)
            .Where(c => c.TicketId == t.Id && (caller.IsStaff || !c.IsInternal)).OrderBy(c => c.CreatedAt).ThenBy(c => c.Id).ToListAsync(ct);
        var activity = await db.TicketActivities.AsNoTracking().Include(a => a.Actor)
            .Where(a => a.TicketId == t.Id && (caller.IsStaff || !a.IsInternal)).OrderBy(a => a.CreatedAt).ThenBy(a => a.Id).ToListAsync(ct);
        var files = await db.Attachments.AsNoTracking().Include(a => a.UploadedBy)
            .Where(a => a.TicketId == t.Id && (caller.IsStaff || !a.IsInternal)).OrderBy(a => a.CreatedAt).ToListAsync(ct);
        var staffAuthors = await UserProvisioning.WhereStaff(db.Users.AsNoTracking(), roleOptions.Value)
            .Where(u => comments.Select(c => c.AuthorId).Contains(u.Id)).Select(u => u.Id).ToListAsync(ct);

        return new TicketDetailDto(
            x.Number, x.DisplayNumber, x.Subject, x.Description, x.Status, TicketWorkflow.Label(x.Status), x.Priority, TicketWorkflow.Label(x.Priority),
            x.BusinessImpact, x.CategoryId, x.Category!.Name, x.Category.IsProductionRelated,
            x.LocationId, x.Location!.Name, x.DepartmentId, x.Department?.Name,
            x.ProductionLine, x.ComputerNameOrAssetTag, x.ContactInfo,
            new PersonRef(x.RequesterId, x.Requester!.DisplayName), x.Requester.Email, x.Requester.Phone, x.Requester.JobTitle,
            x.Assignee is null ? null : new PersonRef(x.Assignee.Id, x.Assignee.DisplayName), x.ResolutionNotes,
            x.CreatedAt, caller.IsStaff ? x.UpdatedAt : x.PublicUpdatedAt, x.FirstResponseAt, x.ResolvedAt, x.FirstResponseDueAt, x.ResolutionDueAt, IsOverdue(x, now),
            x.RequesterId == caller.Id && TicketWorkflow.CanRequesterReopen(x, now, Opts.ReopenWindowDays),
            Convert.ToBase64String(x.RowVersion),
            caller.IsStaff && x.Asset is not null ? new AssetRefDto(x.Asset.Id, x.Asset.ComputerName, x.Asset.AssetTag, x.Asset.Model) : null,
            comments.Select(c => new CommentDto(c.Id, new PersonRef(c.AuthorId, c.Author!.DisplayName),
                staffAuthors.Contains(c.AuthorId) && c.AuthorId != x.RequesterId, c.Body, c.IsInternal, c.CreatedAt)).ToList(),
            activity.Select(a => new ActivityDto(a.Id, a.Type, a.Description,
                a.Actor is null ? null : new PersonRef(a.Actor.Id, a.Actor.DisplayName), a.IsInternal, a.CreatedAt)).ToList(),
            files.Select(f => new AttachmentDto(f.Id, f.OriginalFileName, f.ContentType, f.SizeBytes,
                new PersonRef(f.UploadedById, f.UploadedBy!.DisplayName), f.IsInternal, f.CreatedAt, f.ScanStatus)).ToList(),
            await ExtrasAsync(x, activity, caller, ct));
    }

    private async Task<TicketExtrasDto> ExtrasAsync(Ticket x, List<TicketActivity> activity, Caller caller, CancellationToken ct)
    {
        var createdBy = x.CreatedById is { } cb && cb != x.RequesterId
            ? await db.Users.AsNoTracking().Where(u => u.Id == cb).Select(u => new PersonRef(u.Id, u.DisplayName)).FirstOrDefaultAsync(ct) : null;
        var policy = await db.SlaPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.Priority == x.Priority, ct);
        var request = await ApprovalService.RequestInfoAsync(db, x, caller, ct);
        var incident = x.IncidentId is { } iid ? await IncidentService.BriefAsync(db, iid, ct) : null;
        var breaches = await db.SlaEvents.AsNoTracking().Where(e => e.TicketId == x.Id && e.Kind == SlaEventKind.Breached).Select(e => e.Target).ToListAsync(ct);

        if (!caller.IsStaff)
        {
            // Requesters: whether it was merged (no link to another person's ticket), the incident's public face, their request and approvals.
            var mergedInto = x.MergedIntoTicketId is { } mid
                ? await db.Tickets.AsNoTracking().Where(m => m.Id == mid && m.RequesterId == caller.Id).FirstOrDefaultAsync(ct) : null;
            return new TicketExtrasDto(createdBy, [], false, false, [], [], null, [], x.MergedIntoTicketId is not null,
                mergedInto is null ? null : Ref(mergedInto), [], incident, request,
                new SlaInfoDto(policy?.CalendarMode ?? SlaCalendarMode.Continuous, IsPaused(x), IsPaused(x) ? x.SlaPausedAt : null, 0,
                    breaches.Contains(SlaTarget.FirstResponse), breaches.Contains(SlaTarget.Resolution), []), []);
        }

        var tags = (await TagsForAsync([x.Id], ct)).GetValueOrDefault(x.Id) ?? [];
        var watchers = await db.TicketWatchers.AsNoTracking().Where(w => w.TicketId == x.Id).OrderBy(w => w.User!.DisplayName)
            .Select(w => new PersonRef(w.UserId, w.User!.DisplayName)).ToListAsync(ct);
        var isFavorite = await db.FavoriteTickets.AnyAsync(f => f.TicketId == x.Id && f.UserId == caller.Id, ct);
        var linkIds = await db.TicketLinks.AsNoTracking().Where(l => l.TicketId == x.Id || l.RelatedTicketId == x.Id)
            .Select(l => l.TicketId == x.Id ? l.RelatedTicketId : l.TicketId).ToListAsync(ct);
        var related = await db.Tickets.AsNoTracking().Where(t => linkIds.Contains(t.Id)).OrderBy(t => t.Number).ToListAsync(ct);
        var parent = x.ParentTicketId is { } pid ? await db.Tickets.AsNoTracking().FirstOrDefaultAsync(t => t.Id == pid, ct) : null;
        var children = await db.Tickets.AsNoTracking().Where(t => t.ParentTicketId == x.Id).OrderBy(t => t.Number).ToListAsync(ct);
        var merged = x.MergedIntoTicketId is { } m2 ? await db.Tickets.AsNoTracking().FirstOrDefaultAsync(t => t.Id == m2, ct) : null;
        var mergedFrom = await db.Tickets.AsNoTracking().Where(t => t.MergedIntoTicketId == x.Id).OrderBy(t => t.Number).ToListAsync(ct);
        var events = await db.SlaEvents.AsNoTracking().Where(e => e.TicketId == x.Id).OrderBy(e => e.OccurredAt).ThenBy(e => e.Id)
            .Select(e => new SlaEventDto(e.Id, x.Number, x.DisplayNumber, e.Kind, e.Target, e.Detail, e.OccurredAt)).ToListAsync(ct);
        var history = activity.Where(a => a.Type is ActivityType.Assigned or ActivityType.Unassigned)
            .Select(a => new AssignmentHistoryDto(a.CreatedAt, a.OldValue, a.NewValue, a.Actor is null ? null : new PersonRef(a.Actor.Id, a.Actor.DisplayName)))
            .ToList();

        return new TicketExtrasDto(createdBy, tags, watchers.Any(w => w.Id == caller.Id), isFavorite, watchers,
            related.Select(Ref).ToList(), parent is null ? null : Ref(parent), children.Select(Ref).ToList(),
            x.MergedIntoTicketId is not null, merged is null ? null : Ref(merged), mergedFrom.Select(Ref).ToList(),
            incident, request,
            new SlaInfoDto(policy?.CalendarMode ?? SlaCalendarMode.Continuous, IsPaused(x), IsPaused(x) ? x.SlaPausedAt : null, x.EscalationLevel,
                breaches.Contains(SlaTarget.FirstResponse), breaches.Contains(SlaTarget.Resolution), events),
            history);
    }

    // ---------- Export ----------

    /// <summary>
    /// CSV of the tickets the caller may see with the given filters (at most 5,000 rows). Contains ticket fields only:
    /// never comments, internal notes or attachments. Every cell is protected against spreadsheet formula injection.
    /// </summary>
    public async Task<(string Csv, int Rows)> ExportCsvAsync(TicketQuery q, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var now = clock.GetUtcNow();
        var tickets = await WithSummaryIncludes(ApplySort(BuildQuery(q, caller, now), q.Sort, q.Dir, caller)).Take(5000).ToListAsync(ct);
        var tags = await TagsForAsync(tickets.Select(t => t.Id).ToList(), ct);
        var sb = new System.Text.StringBuilder();
        Csv.Row(sb, "Ticket", "Subject", "Status", "Priority", "Category", "Location", "Department", "Production line", "Requester",
            "Assigned to", "Created (UTC)", "Last updated (UTC)", "Resolution due (UTC)", "Overdue", "SLA paused", "Resolved (UTC)",
            "Approval", "Incident", "Escalation level", "Tags");
        foreach (var t in tickets)
        {
            Csv.Row(sb, t.DisplayNumber, t.Subject, TicketWorkflow.Label(t.Status), TicketWorkflow.Label(t.Priority), t.Category!.Name,
                t.Location!.Name, t.Department?.Name, t.ProductionLine, t.Requester!.DisplayName, t.Assignee?.DisplayName,
                Csv.Time(t.CreatedAt), Csv.Time(t.UpdatedAt), Csv.Time(t.ResolutionDueAt), IsOverdue(t, now) ? "Yes" : "No",
                IsPaused(t) ? "Yes" : "No", Csv.Time(t.ResolvedAt), t.ApprovalState == ApprovalState.None ? "" : t.ApprovalState.ToString(),
                t.Incident?.DisplayNumber, t.EscalationLevel.ToString(CultureInfo.InvariantCulture),
                string.Join(" ", tags.GetValueOrDefault(t.Id) ?? []));
        }
        db.AddAuditEvent("TicketsExported", nameof(Ticket), null, new { Rows = tickets.Count, Filters = JsonSerializer.Serialize(q) });
        await db.SaveChangesAsync(ct);
        return (sb.ToString(), tickets.Count);
    }
}

/// <summary>CSV writing (RFC 4180) with protection against formula injection in Excel and other spreadsheets.</summary>
public static class Csv
{
    public static void Row(System.Text.StringBuilder sb, params string?[] cells)
    {
        sb.Append(string.Join(",", cells.Select(Cell)));
        sb.Append("\r\n");
    }

    /// <summary>
    /// Quotes every cell, doubles quotes, and prefixes an apostrophe to any value a spreadsheet would treat as a formula
    /// (starting with =, +, -, @, tab or carriage return; OWASP guidance), so it is shown as text instead of being run.
    /// </summary>
    public static string Cell(string? value)
    {
        var v = value ?? "";
        if (v.Length > 0 && v[0] is '=' or '+' or '-' or '@' or '\t' or '\r' or '\n' or '|' or '%') v = "'" + v;
        return "\"" + v.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
    }

    public static string Time(DateTimeOffset? t) => t?.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? "";
}
