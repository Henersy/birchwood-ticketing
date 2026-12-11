using System.Text.RegularExpressions;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// IT-side ticket organisation: related tickets, parent/child, merging, watchers, tags, favourites, escalation,
/// plus duplicate detection (also used by employees, restricted to their own tickets).
/// </summary>
public sealed partial class TicketRelationsService(HelpDeskDbContext db, TicketService tickets, SlaService sla, NotificationService notify, TimeProvider clock,
    Microsoft.Extensions.Options.IOptions<Auth.RoleMappingOptions> roleOptions)
{
    // ---------- Related tickets ----------

    public async Task<TicketDetailDto> LinkAsync(int number, int relatedNumber, Caller caller, bool link, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        if (number == relatedNumber) throw AppProblemException.BadRequest("A ticket can't be related to itself.");
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        var other = await db.Tickets.FirstOrDefaultAsync(x => x.Number == relatedNumber, ct) ?? throw AppProblemException.BadRequest($"{Ticket.FormatNumber(relatedNumber)} doesn't exist.");
        var (a, b) = t.Id < other.Id ? (t.Id, other.Id) : (other.Id, t.Id);
        var existing = await db.TicketLinks.FirstOrDefaultAsync(l => l.TicketId == a && l.RelatedTicketId == b, ct);
        var me = await Me(caller, ct);
        if (link && existing is null)
        {
            db.TicketLinks.Add(new TicketLink { TicketId = a, RelatedTicketId = b, CreatedById = caller.Id, CreatedAt = clock.GetUtcNow() });
            tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Related to {other.DisplayNumber} by {me.DisplayName}", isInternal: true);
            tickets.AddActivity(other, caller.Id, ActivityType.FieldChanged, $"Related to {t.DisplayNumber} by {me.DisplayName}", isInternal: true);
        }
        else if (!link && existing is not null)
        {
            db.TicketLinks.Remove(existing);
            tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, $"No longer related to {other.DisplayNumber} ({me.DisplayName})", isInternal: true);
            tickets.AddActivity(other, caller.Id, ActivityType.FieldChanged, $"No longer related to {t.DisplayNumber} ({me.DisplayName})", isInternal: true);
        }
        tickets.Touch(t, isPublic: false);
        tickets.Touch(other, isPublic: false);
        await db.SaveChangesAsync(ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    // ---------- Parent and child ----------

    public async Task<TicketDetailDto> SetParentAsync(int number, int? parentNumber, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        var me = await Me(caller, ct);
        Ticket? parent = null;
        if (parentNumber is { } pn)
        {
            if (pn == number) throw AppProblemException.BadRequest("A ticket can't be its own parent.");
            parent = await db.Tickets.FirstOrDefaultAsync(x => x.Number == pn, ct) ?? throw AppProblemException.BadRequest($"{Ticket.FormatNumber(pn)} doesn't exist.");
            // Walk up from the new parent: if we reach this ticket, the link would make a loop.
            var cursor = parent.ParentTicketId;
            for (var depth = 0; cursor is { } c && depth < 50; depth++)
            {
                if (c == t.Id) throw AppProblemException.BadRequest($"{parent.DisplayNumber} is already below {t.DisplayNumber}, so it can't be its parent.");
                cursor = await db.Tickets.Where(x => x.Id == c).Select(x => x.ParentTicketId).FirstOrDefaultAsync(ct);
            }
        }
        if (t.ParentTicketId == parent?.Id) return await tickets.ToDetailAsync(t, caller, ct);
        var oldParent = t.ParentTicketId is { } op ? await db.Tickets.FirstAsync(x => x.Id == op, ct) : null;
        t.ParentTicketId = parent?.Id;
        tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, parent is null
            ? $"Detached from parent {oldParent?.DisplayNumber} by {me.DisplayName}"
            : $"Made a child of {parent.DisplayNumber} by {me.DisplayName}", oldParent?.DisplayNumber, parent?.DisplayNumber, isInternal: true);
        if (parent is not null) { tickets.AddActivity(parent, caller.Id, ActivityType.FieldChanged, $"{t.DisplayNumber} added as a child by {me.DisplayName}", isInternal: true); tickets.Touch(parent, false); }
        if (oldParent is not null) tickets.Touch(oldParent, false);
        tickets.Touch(t, isPublic: false);
        await db.SaveChangesAsync(ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    // ---------- Merge ----------

    /// <summary>
    /// Merges a duplicate into the ticket IT will keep working. The duplicate is closed with a pointer to the target; its own
    /// conversation, files and history stay on it untouched. Its requester keeps seeing their ticket, with a public note,
    /// but is never shown another employee's ticket. Merging tickets from different people needs explicit confirmation.
    /// </summary>
    public async Task<TicketDetailDto> MergeAsync(int number, MergeRequest r, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        if (number == r.TargetNumber) throw AppProblemException.BadRequest("Choose a different ticket to merge into.");
        return await tickets.RetryOnConcurrencyAsync(async () =>
        {
            var source = await tickets.LoadForCallerAsync(number, caller, ct);
            var target = await db.Tickets.FirstOrDefaultAsync(x => x.Number == r.TargetNumber, ct) ?? throw AppProblemException.BadRequest($"{Ticket.FormatNumber(r.TargetNumber)} doesn't exist.");
            if (source.MergedIntoTicketId is not null) throw AppProblemException.Conflict($"{source.DisplayNumber} was already merged.");
            if (target.MergedIntoTicketId is not null || target.Status == TicketStatus.Closed)
                throw AppProblemException.BadRequest($"{target.DisplayNumber} is closed or merged. Merge into an open ticket.");
            if (source.Status == TicketStatus.Closed) throw AppProblemException.BadRequest($"{source.DisplayNumber} is already closed.");
            if (source.RequesterId != target.RequesterId && !r.ConfirmDifferentRequesters)
                throw AppProblemException.Conflict("These tickets are from different people. Confirm the merge: each person keeps their own ticket and neither sees the other's.");
            if (source.ApprovalState == ApprovalState.Pending) throw AppProblemException.BadRequest("A request waiting for approval can't be merged.");

            var me = await Me(caller, ct);
            var now = clock.GetUtcNow();
            var note = TextInput.Clean(r.Note, 2000);
            var from = source.Status;
            source.MergedIntoTicketId = target.Id;
            source.Status = TicketStatus.Closed;
            source.ClosedAt = now;
            source.SlaPausedAt = null;
            source.ResolutionNotes ??= source.RequesterId == target.RequesterId
                ? $"Merged into your ticket {target.DisplayNumber}."
                : "IT is handling this together with another report of the same problem.";
            db.TicketComments.Add(new TicketComment
            {
                TicketId = source.Id, AuthorId = caller.Id, CreatedAt = now,
                Body = source.RequesterId == target.RequesterId
                    ? $"This ticket was combined with your ticket {target.DisplayNumber}. Please follow that ticket for updates."
                    : "IT found that this is the same problem as another report and is handling them together. You don't need to do anything; IT will contact you if needed.",
            });
            var sameRequester = source.RequesterId == target.RequesterId;
            // The employee's timeline names the kept ticket only if it is also theirs; IT's internal entry always names it.
            tickets.AddActivity(source, caller.Id, ActivityType.StatusChanged,
                sameRequester ? $"Merged into {target.DisplayNumber} by {me.DisplayName}" : $"Closed by {me.DisplayName}: handled together with another report of the same problem",
                TicketWorkflow.Label(from), TicketWorkflow.Label(TicketStatus.Closed));
            if (!sameRequester)
                tickets.AddActivity(source, caller.Id, ActivityType.FieldChanged, $"Merged into {target.DisplayNumber} by {me.DisplayName}", isInternal: true);
            db.TicketComments.Add(new TicketComment
            {
                TicketId = target.Id, AuthorId = caller.Id, IsInternal = true, CreatedAt = now,
                Body = $"Merged {source.DisplayNumber} into this ticket" + (note is null ? "." : $": {note}") +
                       $"\n\nOriginal subject: {source.Subject}\nOriginal description: {source.Description}",
            });
            tickets.AddActivity(target, caller.Id, ActivityType.FieldChanged, $"{source.DisplayNumber} merged into this ticket by {me.DisplayName}", isInternal: true);
            // The duplicate's requester follows the kept ticket only if it is their own.
            tickets.Touch(source, isPublic: true);
            tickets.Touch(target, isPublic: false);
            await db.SaveChangesAsync(ct);
            return await tickets.ToDetailAsync(source, caller, ct);
        }, ct);
    }

    // ---------- Watchers, tags, favourites ----------

    /// <summary>Adds or removes a watcher. Watchers are IT staff only, so following a ticket never exposes it to another employee.</summary>
    public async Task<TicketDetailDto> WatchAsync(int number, int? userId, bool watch, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        var target = userId ?? caller.Id;
        var existing = await db.TicketWatchers.FirstOrDefaultAsync(w => w.TicketId == t.Id && w.UserId == target, ct);
        if (watch && existing is null)
        {
            var staff = await Auth.UserProvisioning.WhereStaff(db.Users, roleOptions.Value, AppRole.ITStaff).AnyAsync(u => u.Id == target && u.IsActive, ct);
            if (!staff) throw AppProblemException.BadRequest("Only IT staff can watch tickets.");
            db.TicketWatchers.Add(new TicketWatcher { TicketId = t.Id, UserId = target, AddedById = caller.Id, CreatedAt = clock.GetUtcNow() });
            if (target != caller.Id)
                notify.InApp(target, InAppKind.WatchedTicketUpdated, $"You were added as a watcher on {t.DisplayNumber}", t.Subject, t, staff: true);
        }
        else if (!watch && existing is not null) db.TicketWatchers.Remove(existing);
        await db.SaveChangesAsync(ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    public async Task<TicketDetailDto> SetTagsAsync(int number, TagsRequest r, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        var before = (await tickets.TagsForAsync([t.Id], ct)).GetValueOrDefault(t.Id) ?? [];
        await tickets.SetTagsCoreAsync(t, r.Tags, ct);
        var after = r.Tags.Select(TicketService.NormalizeTag).OfType<string>().Distinct().OrderBy(x => x).ToList();
        if (!before.SequenceEqual(after))
        {
            var me = await Me(caller, ct);
            tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged, $"Tags set to {(after.Count == 0 ? "none" : string.Join(", ", after))} by {me.DisplayName}", isInternal: true);
            tickets.Touch(t, isPublic: false);
        }
        await db.SaveChangesAsync(ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    public async Task<IReadOnlyList<string>> AllTagsAsync(CancellationToken ct) =>
        await db.Tags.AsNoTracking().OrderBy(t => t.Name).Select(t => t.Name).Take(500).ToListAsync(ct);

    public async Task FavoriteAsync(int number, bool favorite, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        var existing = await db.FavoriteTickets.FirstOrDefaultAsync(f => f.TicketId == t.Id && f.UserId == caller.Id, ct);
        if (favorite && existing is null) db.FavoriteTickets.Add(new FavoriteTicket { TicketId = t.Id, UserId = caller.Id, CreatedAt = clock.GetUtcNow() });
        else if (!favorite && existing is not null) db.FavoriteTickets.Remove(existing);
        await db.SaveChangesAsync(ct);
    }

    // ---------- Escalation ----------

    /// <summary>Manual escalation: raises the escalation level (optionally the priority), records it in SLA history and alerts IT.</summary>
    public async Task<TicketDetailDto> EscalateAsync(int number, EscalateRequest r, Caller caller, CancellationToken ct)
    {
        TicketService.RequireStaff(caller);
        var t = await tickets.LoadForCallerAsync(number, caller, ct);
        if (!TicketWorkflow.IsOpen(t.Status)) throw AppProblemException.BadRequest("Only open tickets can be escalated.");
        var me = await Me(caller, ct);
        var reason = TextInput.Required(r.Reason, 1000, "Reason");
        t.EscalationLevel++;
        var isPublic = false;
        if (r.Priority is { } p && p < t.Priority)
        {
            var old = t.Priority;
            t.Priority = p;
            await sla.ApplyAsync(t, t.CreatedAt, ct);
            tickets.AddActivity(t, caller.Id, ActivityType.PriorityChanged, $"Priority changed from {TicketWorkflow.Label(old)} to {TicketWorkflow.Label(p)} by {me.DisplayName}",
                TicketWorkflow.Label(old), TicketWorkflow.Label(p));
            isPublic = true;
        }
        tickets.AddActivity(t, caller.Id, ActivityType.SlaWarning, $"Escalated to level {t.EscalationLevel} by {me.DisplayName}: {reason}", isInternal: true);
        sla.Record(t, SlaEventKind.ManualEscalation, null, $"Level {t.EscalationLevel} by {me.DisplayName}: {reason}");
        var policy = await db.SlaPolicies.AsNoTracking().FirstOrDefaultAsync(x => x.Priority == t.Priority, ct);
        notify.ManualEscalation(t, policy?.EscalationContact, reason);
        await tickets.NotifyStaffAsync(InAppKind.Escalated, $"{t.DisplayNumber} escalated (level {t.EscalationLevel})", reason, t, caller.Id, ct);
        tickets.Touch(t, isPublic);
        await db.SaveChangesAsync(ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    // ---------- Duplicate detection ----------

    /// <summary>
    /// Suggests tickets (and active incidents) that look like the same problem. Never merges anything.
    /// Requesters only ever see their own tickets plus active incidents (title and status only), so nothing about another
    /// employee is revealed. IT sees every open ticket.
    /// </summary>
    public async Task<IReadOnlyList<DuplicateCandidateDto>> FindDuplicatesAsync(DuplicateCheckRequest r, Caller caller, CancellationToken ct)
    {
        var words = Words(r.Subject + " " + r.Description);
        var asset = TextInput.Clean(r.ComputerNameOrAssetTag, 100);
        if (words.Count == 0 && asset is null) return [];
        var since = clock.GetUtcNow().AddDays(-30);
        var open = TicketWorkflow.OpenStatuses.ToList();
        var pool = db.Tickets.AsNoTracking().Where(t => open.Contains(t.Status) && t.CreatedAt >= since && t.MergedIntoTicketId == null);
        if (!caller.IsStaff) pool = pool.Where(t => t.RequesterId == caller.Id);
        if (r.ExcludeNumber is { } ex) pool = pool.Where(t => t.Number != ex);
        var candidates = await pool.OrderByDescending(t => t.CreatedAt).Take(500)
            .Select(t => new { t.Number, t.Subject, t.Description, t.CategoryId, t.LocationId, t.ComputerNameOrAssetTag, t.Status, t.CreatedAt, Requester = t.Requester!.DisplayName })
            .ToListAsync(ct);

        var results = new List<DuplicateCandidateDto>();
        foreach (var c in candidates)
        {
            var reasons = new List<string>();
            var score = Similarity(words, Words(c.Subject + " " + c.Description));
            if (score >= 0.2) reasons.Add("Similar wording");
            if (asset is not null && string.Equals(asset, c.ComputerNameOrAssetTag, StringComparison.OrdinalIgnoreCase)) { score += 0.5; reasons.Add("Same computer or asset"); }
            if (r.CategoryId == c.CategoryId) score += 0.1;
            if (r.LocationId == c.LocationId) score += 0.1;
            if (score >= 0.35 && reasons.Count > 0)
                results.Add(new DuplicateCandidateDto("ticket", c.Number, Ticket.FormatNumber(c.Number), c.Subject, TicketWorkflow.Label(c.Status),
                    Math.Round(Math.Min(score, 1), 2), string.Join(", ", reasons), c.CreatedAt, caller.IsStaff ? c.Requester : null));
        }

        // Known active incidents at the same site or about the same kind of problem: safe for everyone (title and status only).
        var active = new[] { IncidentStatus.Investigating, IncidentStatus.Identified, IncidentStatus.Monitoring };
        var incidents = await db.Incidents.AsNoTracking().Where(i => active.Contains(i.Status))
            .Select(i => new { i.Number, i.Title, i.Description, i.Status, i.CategoryId, Sites = i.Locations.Select(l => l.LocationId).ToList(), i.StartedAt })
            .ToListAsync(ct);
        foreach (var i in incidents)
        {
            var score = Similarity(words, Words(i.Title + " " + i.Description));
            if (r.LocationId is { } loc && i.Sites.Contains(loc)) score += 0.15;
            if (r.CategoryId == i.CategoryId) score += 0.15;
            if (score >= 0.3)
                results.Add(new DuplicateCandidateDto("incident", i.Number, Incident.FormatNumber(i.Number), i.Title, i.Status.ToString(),
                    Math.Round(Math.Min(score, 1), 2), "Known problem IT is already working on", i.StartedAt, null));
        }
        return results.OrderByDescending(x => x.Kind == "incident").ThenByDescending(x => x.Score).Take(5).ToList();
    }

    private static readonly HashSet<string> StopWords =
    [
        "the", "and", "for", "with", "that", "this", "from", "have", "has", "not", "but", "are", "was", "were", "can", "cant", "can't", "won't",
        "wont", "doesnt", "doesn't", "isnt", "isn't", "my", "our", "its", "it's", "when", "after", "again", "still", "please", "help", "need",
        "today", "morning", "just", "any", "all", "out", "keeps", "keep", "into", "on", "in", "at", "to", "of", "is", "it", "a", "an", "be", "no",
    ];

    [GeneratedRegex(@"[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*")]
    private static partial Regex WordPattern();

    internal static HashSet<string> Words(string? text) =>
        WordPattern().Matches((text ?? "").ToLowerInvariant()).Select(m => m.Value)
            .Where(w => w.Length >= 3 && !StopWords.Contains(w)).Select(w => w.EndsWith('s') && w.Length > 4 ? w[..^1] : w).ToHashSet();

    /// <summary>Overlap of distinctive words, weighted towards the shorter text (a short subject matching a long description counts).</summary>
    internal static double Similarity(HashSet<string> a, HashSet<string> b)
    {
        if (a.Count == 0 || b.Count == 0) return 0;
        var common = a.Intersect(b).Count();
        return (double)common / Math.Min(a.Count, b.Count) * 0.6 + (double)common / a.Union(b).Count() * 0.4;
    }

    private Task<User> Me(Caller caller, CancellationToken ct) => db.Users.FirstAsync(u => u.Id == caller.Id, ct);
}
