using System.Globalization;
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

public sealed class TicketService(
    HelpDeskDbContext db, NotificationService notify, IOptions<HelpDeskOptions> options, TimeProvider clock)
{
    private HelpDeskOptions Opts => options.Value;

    // ---------- Queries ----------

    public async Task<PagedResult<TicketSummaryDto>> ListAsync(TicketQuery q, Caller caller, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var page = Math.Max(1, q.Page ?? 1);
        var size = Math.Clamp(q.PageSize ?? 25, 1, 100);
        var tickets = db.Tickets.AsNoTracking();

        // Ownership restriction is applied first and cannot be overridden by any filter.
        if (!caller.IsStaff) tickets = tickets.Where(t => t.RequesterId == caller.Id);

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

        var search = TextInput.Clean(q.Q, 100);
        if (search is not null)
        {
            var number = ParseTicketNumber(search);
            tickets = tickets.Where(t => t.Number == number || t.Subject.Contains(search) || t.Description.Contains(search)
                                         || t.Requester!.DisplayName.Contains(search) || (t.ComputerNameOrAssetTag != null && t.ComputerNameOrAssetTag.Contains(search)));
        }

        tickets = ApplySort(tickets, q.Sort, q.Dir);

        var total = await tickets.CountAsync(ct);
        var items = await WithSummaryIncludes(tickets).Skip((page - 1) * size).Take(size).ToListAsync(ct);
        return new PagedResult<TicketSummaryDto>(items.Select(t => ToSummary(t, now)).ToList(), page, size, total);
    }

    /// <summary>Sorting for every queue column. Ties are broken by ticket number so paging is stable.</summary>
    private static IQueryable<Ticket> ApplySort(IQueryable<Ticket> t, string? sort, string? dir)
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
            "updated" => By(x => x.UpdatedAt, false),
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
            "overdue" => t.Where(x => open.Contains(x.Status) && x.ResolutionDueAt < now),
            "resolved-today" => t.Where(x => x.ResolvedAt >= StartOfToday(now)),
            "recent" => t.Where(x => x.UpdatedAt >= now.AddHours(-24)),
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
            Overdue = g.Count(t => t.ResolutionDueAt < now),
        }).FirstOrDefaultAsync(ct);

        var resolvedToday = await db.Tickets.CountAsync(t => t.ResolvedAt >= today, ct);
        var recent = await db.Tickets.CountAsync(t => t.UpdatedAt >= now.AddHours(-24), ct);

        var critical = await WithSummaryIncludes(openTickets.Where(t => t.Priority == TicketPriority.P1Critical))
            .OrderBy(t => t.CreatedAt).Take(20).ToListAsync(ct);

        var staffRoles = new[] { (int)AppRole.ITStaff, (int)AppRole.Administrator };
        var workload = await db.Users.AsNoTracking()
            .Where(u => u.IsActive && staffRoles.Contains(u.RoleId))
            .Select(u => new WorkloadDto(u.Id, u.DisplayName,
                openTickets.Count(t => t.AssigneeId == u.Id),
                openTickets.Count(t => t.AssigneeId == u.Id && t.Priority == TicketPriority.P1Critical),
                openTickets.Count(t => t.AssigneeId == u.Id && t.ResolutionDueAt < now)))
            .ToListAsync(ct);
        workload = [.. workload.OrderByDescending(w => w.Open).ThenBy(w => w.Name)];

        var activity = await db.TicketActivities.AsNoTracking().Include(a => a.Ticket).Include(a => a.Actor)
            .OrderByDescending(a => a.Id).Take(15).ToListAsync(ct);

        return new DashboardDto(counts?.Mine ?? 0, counts?.Unassigned ?? 0, counts?.All ?? 0, counts?.Critical ?? 0,
            counts?.Waiting ?? 0, counts?.Overdue ?? 0, resolvedToday, recent,
            critical.Select(t => ToSummary(t, now)).ToList(), workload,
            activity.Select(a => new RecentActivityDto(a.Id, a.Ticket!.Number, a.Ticket.DisplayNumber, a.Ticket.Subject, a.Type, a.Description,
                a.Actor is null ? null : new PersonRef(a.Actor.Id, a.Actor.DisplayName), a.IsInternal, a.CreatedAt)).ToList());
    }

    public async Task<TicketDetailDto> GetAsync(int number, Caller caller, CancellationToken ct)
    {
        var t = await LoadForCallerAsync(number, caller, ct);
        return await ToDetailAsync(t, caller, ct);
    }

    // ---------- Commands ----------

    public async Task<TicketDetailDto> CreateAsync(CreateTicketRequest r, Caller caller, CancellationToken ct)
    {
        var requester = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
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
            Priority = await db.ImpactPriorityRules.Where(x => x.Impact == impact).Select(x => (TicketPriority?)x.Priority).FirstOrDefaultAsync(ct)
                       ?? TicketWorkflow.SuggestedPriority(impact),
            Status = TicketStatus.Open, RequesterId = requester.Id, CreatedAt = now, UpdatedAt = now,
        };
        t.AssetId = await MatchAssetAsync(t.ComputerNameOrAssetTag, ct);
        t.Location = await db.Locations.FirstAsync(l => l.Id == t.LocationId, ct);
        var policy = await ApplySlaAsync(t, now, ct);

        // One transaction: the ticket, its first activity entry and its notifications are saved together or not at all.
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            db.Tickets.Add(t);
            await db.SaveChangesAsync(ct); // assigns the ticket number from the database sequence
            AddActivity(t, caller.Id, ActivityType.Created, $"Ticket submitted by {requester.DisplayName}");
            notify.TicketSubmitted(t, requester, policy?.NotifyImmediately ?? false);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        return await ToDetailAsync(t, caller, ct);
    }

    public async Task<TicketDetailDto> UpdateAsync(int number, UpdateTicketRequest r, Caller caller, CancellationToken ct)
    {
        RequireStaff(caller);
        var t = await LoadForCallerAsync(number, caller, ct);
        SetExpectedVersion(t, r.RowVersion);
        var actor = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var now = clock.GetUtcNow();
        var requester = await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct);

        if (r.ResolutionNotes is not null) t.ResolutionNotes = TextInput.Clean(r.ResolutionNotes, 4000);

        if (r.Priority is { } p && p != t.Priority)
        {
            var old = t.Priority;
            t.Priority = p;
            var policy = await ApplySlaAsync(t, t.CreatedAt, ct);
            AddActivity(t, caller.Id, ActivityType.PriorityChanged,
                $"Priority changed from {TicketWorkflow.Label(old)} to {TicketWorkflow.Label(p)} by {actor.DisplayName}",
                TicketWorkflow.Label(old), TicketWorkflow.Label(p));
            if (policy?.NotifyImmediately == true && p < old)
            {
                t.Location ??= await db.Locations.FirstAsync(l => l.Id == t.LocationId, ct);
                notify.CriticalIncident(t, actor.DisplayName);
            }
        }

        if (r.CategoryId is { } c && c != t.CategoryId)
        {
            await EnsureActiveAsync(db.TicketCategories, c, "Category", ct);
            await FieldChangedAsync(t, caller, actor, "Category", t.CategoryId, c, db.TicketCategories, x => x.Name, ct);
            t.CategoryId = c;
        }
        if (r.LocationId is { } l && l != t.LocationId)
        {
            await EnsureActiveAsync(db.Locations, l, "Location", ct);
            await FieldChangedAsync(t, caller, actor, "Location", t.LocationId, l, db.Locations, x => x.Name, ct);
            t.LocationId = l;
        }
        if (r.DepartmentId is { } d && d != t.DepartmentId)
        {
            await EnsureActiveAsync(db.Departments, d, "Department", ct);
            await FieldChangedAsync(t, caller, actor, "Department", t.DepartmentId, d, db.Departments, x => x.Name, ct);
            t.DepartmentId = d;
        }
        if (r.ProductionLine is not null)
        {
            var line = TextInput.Clean(r.ProductionLine, 100);
            if (line != t.ProductionLine)
            {
                AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Production line set to \"{line ?? "none"}\" by {actor.DisplayName}");
                t.ProductionLine = line;
            }
        }
        if (r.AssetId is { } assetId && assetId != t.AssetId)
        {
            var asset = await db.Assets.FirstOrDefaultAsync(a => a.Id == assetId, ct) ?? throw AppProblemException.BadRequest("Asset not found.");
            t.AssetId = asset.Id;
            AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Linked to asset {asset.AssetTag} ({asset.ComputerName}) by {actor.DisplayName}", isInternal: true);
        }

        if (r.Status is { } s && s != t.Status)
        {
            if (!TicketWorkflow.CanTransition(t.Status, s, caller.Role))
                throw AppProblemException.BadRequest($"A ticket can't move from {TicketWorkflow.Label(t.Status)} to {TicketWorkflow.Label(s)}.");
            if (s == TicketStatus.Resolved && string.IsNullOrWhiteSpace(t.ResolutionNotes))
                throw AppProblemException.BadRequest("Add resolution notes before resolving the ticket.");

            var from = t.Status;
            t.Status = s;
            if (s == TicketStatus.Resolved) { t.ResolvedAt = now; t.FirstResponseAt ??= now; }
            if (s == TicketStatus.Closed) t.ClosedAt = now;
            if (TicketWorkflow.IsOpen(s) && !TicketWorkflow.IsOpen(from))
            {
                t.ResolvedAt = null; t.ClosedAt = null;
                await ApplySlaAsync(t, now, ct, resolutionOnly: true);
            }
            AddActivity(t, caller.Id, s == TicketStatus.Resolved ? ActivityType.Resolved : ActivityType.StatusChanged,
                $"Status changed from {TicketWorkflow.Label(from)} to {TicketWorkflow.Label(s)} by {actor.DisplayName}",
                TicketWorkflow.Label(from), TicketWorkflow.Label(s));
            notify.StatusChanged(t, requester, from);
        }

        t.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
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

    private async Task AssignCoreAsync(Ticket t, int? assigneeId, Caller caller, CancellationToken ct)
    {
        if (t.AssigneeId == assigneeId) return;
        if (t.Status == TicketStatus.Closed) throw AppProblemException.BadRequest($"{t.DisplayNumber} is closed.");
        var actor = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        User? tech = null;
        if (assigneeId is { } id)
        {
            tech = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
            if (tech is null || !tech.IsActive || tech.RoleId < (int)AppRole.ITStaff)
                throw AppProblemException.BadRequest("Tickets can only be assigned to active IT Staff or Administrators.");
        }
        var oldName = t.AssigneeId is { } oldId ? (await db.Users.FirstAsync(u => u.Id == oldId, ct)).DisplayName : null;
        t.AssigneeId = assigneeId;
        t.UpdatedAt = clock.GetUtcNow();
        if (tech is null)
        {
            AddActivity(t, caller.Id, ActivityType.Unassigned, $"Unassigned from {oldName} by {actor.DisplayName}", oldName, null);
        }
        else
        {
            var verb = oldName is null ? "Assigned" : "Reassigned";
            AddActivity(t, caller.Id, ActivityType.Assigned, $"{verb} to {tech.DisplayName} by {actor.DisplayName}", oldName, tech.DisplayName);
            notify.TechnicianAssigned(t, tech, await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct));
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
        t.UpdatedAt = now;

        if (r.IsInternal)
        {
            AddActivity(t, caller.Id, ActivityType.InternalNote, $"Internal note added by {author.DisplayName}", isInternal: true);
        }
        else
        {
            AddActivity(t, caller.Id, ActivityType.PublicReply, $"Reply from {author.DisplayName}");
            if (caller.IsStaff && caller.Id != t.RequesterId) t.FirstResponseAt ??= now;
            // A requester replying to a ticket that was waiting on them puts it back in IT's queue.
            if (caller.Id == t.RequesterId && t.Status == TicketStatus.WaitingOnRequester)
            {
                t.Status = TicketStatus.Open;
                AddActivity(t, caller.Id, ActivityType.StatusChanged, "Status changed to Open after the requester replied",
                    TicketWorkflow.Label(TicketStatus.WaitingOnRequester), TicketWorkflow.Label(TicketStatus.Open));
            }
            var requester = await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct);
            var assignee = t.AssigneeId is { } aid ? await db.Users.FirstAsync(u => u.Id == aid, ct) : null;
            notify.ReplyAdded(t, author, caller.IsStaff && caller.Id != t.RequesterId, requester, assignee);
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
        t.UpdatedAt = now;
        await ApplySlaAsync(t, now, ct, resolutionOnly: true);
        db.TicketComments.Add(new TicketComment { TicketId = t.Id, AuthorId = caller.Id, Body = "Reopened: " + reason, CreatedAt = now });
        AddActivity(t, caller.Id, ActivityType.Reopened, $"Reopened by {requester.DisplayName}",
            TicketWorkflow.Label(TicketStatus.Resolved), TicketWorkflow.Label(TicketStatus.Open));
        var assignee = t.AssigneeId is { } aid ? await db.Users.FirstAsync(u => u.Id == aid, ct) : null;
        notify.ReplyAdded(t, requester, false, requester, assignee);
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(t, caller, ct);
    }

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

    private static void RequireStaff(Caller caller)
    {
        if (!caller.IsStaff) throw AppProblemException.Forbidden("Only IT can do this.");
    }

    // ---------- Helpers ----------

    /// <summary>
    /// Re-runs an operation from scratch (fresh reads) when the ticket row was changed by someone else in between.
    /// Only for operations that don't depend on what the caller last saw (replies, assignment without rowVersion).
    /// </summary>
    private async Task<T> RetryOnConcurrencyAsync<T>(Func<Task<T>> operation, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try { return await operation(); }
            catch (DbUpdateConcurrencyException) when (attempt < 5)
            {
                db.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(10, 50) * attempt, ct);
            }
        }
    }

    private void SetExpectedVersion(Ticket t, string rowVersion)
    {
        byte[] expected;
        try { expected = Convert.FromBase64String(rowVersion); }
        catch (FormatException) { throw AppProblemException.BadRequest("rowVersion is not valid."); }
        db.Entry(t).Property(x => x.RowVersion).OriginalValue = expected;
    }

    private async Task<SlaPolicy?> ApplySlaAsync(Ticket t, DateTimeOffset from, CancellationToken ct, bool resolutionOnly = false)
    {
        var policy = await db.SlaPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.Priority == t.Priority, ct);
        if (policy is null) return null;
        if (!resolutionOnly) t.FirstResponseDueAt = t.CreatedAt.AddMinutes(policy.FirstResponseMinutes);
        t.ResolutionDueAt = from.AddMinutes(policy.ResolutionMinutes);
        t.SlaWarningSentAt = null;
        return policy;
    }

    private async Task<int?> MatchAssetAsync(string? text, CancellationToken ct)
    {
        if (text is null) return null;
        return await db.Assets.Where(a => a.AssetTag == text || a.ComputerName == text).Select(a => (int?)a.Id).FirstOrDefaultAsync(ct);
    }

    private static async Task EnsureActiveAsync<T>(DbSet<T> set, int id, string what, CancellationToken ct) where T : class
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

    private void AddActivity(Ticket t, int? actorId, ActivityType type, string description, string? oldValue = null, string? newValue = null, bool isInternal = false) =>
        db.TicketActivities.Add(new TicketActivity
        {
            Ticket = t, ActorId = actorId, Type = type, IsInternal = isInternal, CreatedAt = clock.GetUtcNow(),
            Description = description.Length > 500 ? description[..500] : description,
            OldValue = oldValue?.Length > 200 ? oldValue[..200] : oldValue,
            NewValue = newValue?.Length > 200 ? newValue[..200] : newValue,
        });

    internal static int? ParseTicketNumber(string text)
    {
        var s = text.Trim();
        if (s.StartsWith("BW-", StringComparison.OrdinalIgnoreCase)) s = s[3..];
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

    private static IQueryable<Ticket> WithSummaryIncludes(IQueryable<Ticket> q) =>
        q.Include(t => t.Category).Include(t => t.Location).Include(t => t.Department).Include(t => t.Requester).Include(t => t.Assignee);

    internal static TicketSummaryDto ToSummary(Ticket t, DateTimeOffset now) => new(
        t.Number, t.DisplayNumber, t.Subject, t.Status, TicketWorkflow.Label(t.Status), t.Priority, TicketWorkflow.Label(t.Priority),
        t.Category!.Name, t.Category.IsProductionRelated, t.Location!.Name, t.Department?.Name,
        new PersonRef(t.RequesterId, t.Requester!.DisplayName),
        t.Assignee is null ? null : new PersonRef(t.Assignee.Id, t.Assignee.DisplayName),
        t.CreatedAt, t.UpdatedAt, t.ResolutionDueAt, IsOverdue(t, now));

    private static bool IsOverdue(Ticket t, DateTimeOffset now) => TicketWorkflow.IsOpen(t.Status) && t.ResolutionDueAt < now;

    private async Task<TicketDetailDto> ToDetailAsync(Ticket t, Caller caller, CancellationToken ct)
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

        return new TicketDetailDto(
            x.Number, x.DisplayNumber, x.Subject, x.Description, x.Status, TicketWorkflow.Label(x.Status), x.Priority, TicketWorkflow.Label(x.Priority),
            x.BusinessImpact, x.CategoryId, x.Category!.Name, x.Category.IsProductionRelated,
            x.LocationId, x.Location!.Name, x.DepartmentId, x.Department?.Name,
            x.ProductionLine, x.ComputerNameOrAssetTag, x.ContactInfo,
            new PersonRef(x.RequesterId, x.Requester!.DisplayName), x.Requester.Email, x.Requester.Phone, x.Requester.JobTitle,
            x.Assignee is null ? null : new PersonRef(x.Assignee.Id, x.Assignee.DisplayName), x.ResolutionNotes,
            x.CreatedAt, x.UpdatedAt, x.FirstResponseAt, x.ResolvedAt, x.FirstResponseDueAt, x.ResolutionDueAt, IsOverdue(x, now),
            x.RequesterId == caller.Id && TicketWorkflow.CanRequesterReopen(x, now, Opts.ReopenWindowDays),
            Convert.ToBase64String(x.RowVersion),
            caller.IsStaff && x.Asset is not null ? new AssetRefDto(x.Asset.Id, x.Asset.ComputerName, x.Asset.AssetTag, x.Asset.Model) : null,
            comments.Select(c => new CommentDto(c.Id, new PersonRef(c.AuthorId, c.Author!.DisplayName),
                c.Author.RoleId >= (int)AppRole.ITStaff && c.AuthorId != x.RequesterId, c.Body, c.IsInternal, c.CreatedAt)).ToList(),
            activity.Select(a => new ActivityDto(a.Id, a.Type, a.Description,
                a.Actor is null ? null : new PersonRef(a.Actor.Id, a.Actor.DisplayName), a.IsInternal, a.CreatedAt)).ToList(),
            files.Select(f => new AttachmentDto(f.Id, f.OriginalFileName, f.ContentType, f.SizeBytes,
                new PersonRef(f.UploadedById, f.UploadedBy!.DisplayName), f.IsInternal, f.CreatedAt, f.ScanStatus)).ToList());
    }
}
