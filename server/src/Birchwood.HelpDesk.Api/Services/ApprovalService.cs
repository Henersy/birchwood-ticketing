using System.Text.Json;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Service catalog requests and their approval workflow. Every rule is enforced here on the server:
/// only the person an approval row names can decide it, only while its stage is the open one, never on their own request,
/// and a request can't be worked on or completed until every stage has approved it (see TicketService.ApplyChangesAsync).
/// Approving a request never performs any action on company systems; IT fulfils it by hand.
/// </summary>
public sealed class ApprovalService(HelpDeskDbContext db, TicketService tickets, NotificationService notify, RealtimeNotifier realtime,
    TimeProvider clock)
{
    // ---------- Catalog ----------

    public async Task<IReadOnlyList<CatalogItemDto>> CatalogAsync(bool includeInactive, CancellationToken ct)
    {
        var types = await db.ServiceRequestTypes.AsNoTracking().Include(t => t.Category).Include(t => t.Stages)
            .Where(t => includeInactive || t.IsActive).OrderBy(t => t.SortOrder).ThenBy(t => t.Name).ToListAsync(ct);
        return types.Select(ToItem).ToList();
    }

    internal static CatalogItemDto ToItem(ServiceRequestType t) => new(t.Id, t.Key, t.Name, t.Description, t.Icon, t.CategoryId, t.Category!.Name,
        Fields(t), t.Stages.OrderBy(s => s.StageOrder).Select(s => s.Name).ToList(), t.FulfilmentNote, t.IsActive);

    internal static List<CatalogFieldDto> Fields(ServiceRequestType t) =>
        (JsonSerializer.Deserialize<List<CatalogField>>(t.FieldsJson, ServiceCatalogDefaults.JsonOptions) ?? [])
        .Select(f => new CatalogFieldDto(f.Key, f.Label, f.Type, f.Required, f.Options, f.Help)).ToList();

    /// <summary>Submits a catalog request: validates the answers against the type's own field definitions, then creates the ticket.</summary>
    public async Task<TicketDetailDto> SubmitAsync(CatalogRequest r, Caller caller, CancellationToken ct)
    {
        var type = await db.ServiceRequestTypes.AsNoTracking().Include(t => t.Stages)
            .FirstOrDefaultAsync(t => t.Id == r.RequestTypeId && t.IsActive, ct) ?? throw AppProblemException.BadRequest("That request type isn't available.");
        var fields = Fields(type);
        var unknown = r.Answers.Keys.Where(k => fields.All(f => f.Key != k)).ToList();
        if (unknown.Count > 0) throw AppProblemException.BadRequest("Unknown fields: " + string.Join(", ", unknown));

        var answers = new Dictionary<string, string?>();
        var errors = new List<string>();
        foreach (var f in fields)
        {
            var max = f.Type is "textarea" or "multi" ? 2000 : 200;
            var value = TextInput.Clean(r.Answers.GetValueOrDefault(f.Key), max);
            if (f.Type == "multi" && value is not null)
            {
                // Several options, one per line. Every one must be an offered option; stored as a readable list.
                var picked = value.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct().ToList();
                if (picked.Any(p => f.Options?.Contains(p) != true)) errors.Add($"{f.Label}: choose from the options.");
                value = picked.Count == 0 ? null : string.Join(", ", picked);
            }
            if (f.Type == "checkbox") value = value is "true" or "on" or "yes" ? "Yes" : "No";
            if (f.Type == "select" && value is not null && f.Options?.Contains(value) != true) errors.Add($"{f.Label}: choose one of the options.");
            if (f.Type == "date" && value is not null && !DateOnly.TryParse(value, System.Globalization.CultureInfo.InvariantCulture, out _))
                errors.Add($"{f.Label}: enter a date.");
            if (f.Required && value is null) errors.Add($"{f.Label} is required.");
            answers[f.Key] = value;
        }
        if (errors.Count > 0) throw AppProblemException.BadRequest(string.Join(" ", errors));

        var requester = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var lines = fields.Where(f => answers[f.Key] is not null).Select(f => $"{f.Label}: {answers[f.Key]}");
        var details = TextInput.Clean(r.Details, 4000);
        var description = string.Join("\n", lines) + (details is null ? "" : "\n\n" + details);
        var summaryValue = fields.Where(f => f.Required && f.Type is "text" or "select").Select(f => answers[f.Key]).FirstOrDefault(v => v is not null);
        var create = new CreateTicketRequest
        {
            Subject = summaryValue is null ? type.Name : $"{type.Name}: {summaryValue}",
            Description = description.Length >= 10 ? description : type.Name + " request",
            CategoryId = type.CategoryId, LocationId = r.LocationId, DepartmentId = r.DepartmentId, ContactInfo = r.ContactInfo,
            BusinessImpact = type.DefaultImpact,
        };
        if (create.Subject.Length > 200) create.Subject = create.Subject[..200];
        var t = await tickets.CreateCoreAsync(create, requester, caller,
            new CreateOptions(RequestType: type, RequestDataJson: JsonSerializer.Serialize(answers)), ct);
        return await tickets.ToDetailAsync(t, caller, ct);
    }

    // ---------- Starting the workflow ----------

    /// <summary>Creates the approval rows for a new request. Stage 1 is opened; later stages wait.</summary>
    internal static async Task StartAsync(HelpDeskDbContext db, NotificationService notify, RealtimeNotifier realtime, RoleMappingOptions roles,
        Ticket t, ServiceRequestType type, User requester, DateTimeOffset now, CancellationToken ct)
    {
        var stages = type.Stages.OrderBy(s => s.StageOrder).ToList();
        if (stages.Count == 0) return;
        var admins = await UserProvisioning.WhereStaff(db.Users, roles, AppRole.Administrator).Where(u => u.IsActive).Select(u => u.Id).ToListAsync(ct);
        foreach (var (stage, index) in stages.Select((s, i) => (s, i)))
        {
            var approvers = ApproversFor(stage, requester, admins);
            // Nobody approves their own request. If that leaves no-one, Administrators decide.
            approvers.Remove(requester.Id);
            if (approvers.Count == 0) approvers = admins.Where(a => a != requester.Id).ToList();
            if (approvers.Count == 0) throw AppProblemException.Conflict("No one is set up to approve this request. Ask IT to add an approver.");
            foreach (var approverId in approvers.Distinct())
            {
                db.TicketApprovals.Add(new TicketApproval
                {
                    Ticket = t, StageOrder = index + 1, StageName = stage.Name, ApproverId = approverId,
                    Decision = index == 0 ? ApprovalDecision.Pending : ApprovalDecision.Waiting, CreatedAt = now,
                });
                if (index == 0) NotifyApprover(notify, realtime, approverId, t, requester);
            }
        }
        t.ApprovalState = ApprovalState.Pending;
    }

    private static List<int> ApproversFor(ApprovalStageDefinition stage, User requester, List<int> admins) => stage.ApproverKind switch
    {
        ApproverKind.Manager when requester.ManagerId is { } m => [m],
        ApproverKind.Manager => [.. admins], // no manager on file: Administrators decide
        ApproverKind.SpecificUser when stage.ApproverUserId is { } u => [u],
        _ => [.. admins],
    };

    private static void NotifyApprover(NotificationService notify, RealtimeNotifier realtime, int approverId, Ticket t, User requester)
    {
        notify.InAppLink(approverId, InAppKind.ApprovalRequested, $"Approval needed: {t.DisplayNumber}", $"{requester.DisplayName}: {t.Subject}", "/approvals");
        realtime.ApprovalsChanged(approverId);
    }

    // ---------- Deciding ----------

    public async Task<IReadOnlyList<MyApprovalDto>> MineAsync(Caller caller, bool pendingOnly, CancellationToken ct)
    {
        var rows = await db.TicketApprovals.AsNoTracking()
            .Include(a => a.Ticket).ThenInclude(t => t!.Requester).ThenInclude(u => u!.Department)
            .Include(a => a.Ticket).ThenInclude(t => t!.RequestType)
            .Where(a => a.ApproverId == caller.Id && (pendingOnly ? a.Decision == ApprovalDecision.Pending : a.Decision != ApprovalDecision.Waiting))
            .OrderByDescending(a => a.Decision == ApprovalDecision.Pending).ThenByDescending(a => a.CreatedAt).Take(200).ToListAsync(ct);
        return rows.Select(a =>
        {
            var t = a.Ticket!;
            return new MyApprovalDto(a.Id, t.Number, t.DisplayNumber, t.Subject, t.RequestType?.Name ?? "Request",
                new PersonRef(t.RequesterId, t.Requester!.DisplayName), t.Requester.Department?.Name, a.StageName, a.Decision, a.Comment,
                a.CreatedAt, a.DecidedAt, Answers(t), t.Description);
        }).ToList();
    }

    /// <summary>Approve or reject. Refused unless the caller is this row's approver and the row is the open stage.</summary>
    public async Task<MyApprovalDto> DecideAsync(int approvalId, ApprovalDecisionRequest r, Caller caller, CancellationToken ct)
    {
        var a = await db.TicketApprovals.Include(x => x.Ticket).FirstOrDefaultAsync(x => x.Id == approvalId, ct);
        // Someone else's approval looks exactly like a missing one, and the attempt is audited.
        if (a is null || a.ApproverId != caller.Id)
        {
            if (a is not null)
            {
                db.AddAuditEvent("AccessDenied", nameof(TicketApproval), approvalId.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    new { Reason = "Tried to decide an approval assigned to someone else" });
                await db.SaveChangesAsync(ct);
            }
            throw AppProblemException.NotFound("Approval");
        }
        var t = a.Ticket!;
        if (t.RequesterId == caller.Id) throw AppProblemException.Forbidden("You can't approve your own request.");
        if (a.Decision != ApprovalDecision.Pending)
            throw AppProblemException.Conflict(a.Decision == ApprovalDecision.Waiting ? "An earlier approval stage hasn't finished yet." : "This approval was already decided.");
        if (t.ApprovalState != ApprovalState.Pending) throw AppProblemException.Conflict("This request is no longer waiting for approval.");

        var approve = r.Approve!.Value;
        var comment = TextInput.Clean(r.Comment, 2000);
        if (!approve && comment is null) throw AppProblemException.BadRequest("Say why the request is rejected.");
        var now = clock.GetUtcNow();
        var me = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        var requester = await db.Users.FirstAsync(u => u.Id == t.RequesterId, ct);

        a.Decision = approve ? ApprovalDecision.Approved : ApprovalDecision.Rejected;
        a.Comment = comment;
        a.DecidedAt = now;
        // Other approvers of the same stage (e.g. "any Administrator") no longer need to act.
        var siblings = await db.TicketApprovals.Where(x => x.TicketId == t.Id && x.StageOrder == a.StageOrder && x.Id != a.Id && x.Decision == ApprovalDecision.Pending).ToListAsync(ct);
        foreach (var s in siblings) { s.Decision = ApprovalDecision.Cancelled; s.DecidedAt = now; realtime.ApprovalsChanged(s.ApproverId); }

        tickets.AddActivity(t, caller.Id, ActivityType.FieldChanged,
            $"{a.StageName}: {(approve ? "approved" : "rejected")} by {me.DisplayName}" + (comment is null ? "" : $" (\"{comment}\")"));
        if (approve)
        {
            var next = await db.TicketApprovals.Where(x => x.TicketId == t.Id && x.Decision == ApprovalDecision.Waiting)
                .OrderBy(x => x.StageOrder).ToListAsync(ct);
            var nextStage = next.FirstOrDefault()?.StageOrder;
            if (nextStage is { } ns)
            {
                foreach (var n in next.Where(x => x.StageOrder == ns))
                {
                    n.Decision = ApprovalDecision.Pending;
                    NotifyApprover(notify, realtime, n.ApproverId, t, requester);
                }
            }
            else
            {
                t.ApprovalState = ApprovalState.Approved;
                tickets.AddActivity(t, null, ActivityType.StatusChanged, "All approvals complete: the request is ready for IT");
                notify.InApp(requester.Id, InAppKind.ApprovalDecided, $"{t.DisplayNumber} was approved", t.Subject, t, staff: false);
                await tickets.NotifyStaffAsync(InAppKind.ApprovalDecided, $"Approved request ready: {t.DisplayNumber}", t.Subject, t, null, ct);
            }
        }
        else
        {
            foreach (var w in await db.TicketApprovals.Where(x => x.TicketId == t.Id && x.Decision == ApprovalDecision.Waiting).ToListAsync(ct))
            {
                w.Decision = ApprovalDecision.Cancelled;
                w.DecidedAt = now;
            }
            t.ApprovalState = ApprovalState.Rejected;
            var from = t.Status;
            t.Status = TicketStatus.Closed;
            t.ClosedAt = now;
            t.ResolutionNotes = $"Request rejected at \"{a.StageName}\" by {me.DisplayName}: {comment}";
            tickets.AddActivity(t, caller.Id, ActivityType.StatusChanged, $"Status changed from {TicketWorkflow.Label(from)} to Closed (request rejected)",
                TicketWorkflow.Label(from), TicketWorkflow.Label(TicketStatus.Closed));
            notify.InApp(requester.Id, InAppKind.ApprovalDecided, $"{t.DisplayNumber} was not approved", comment, t, staff: false);
        }
        tickets.Touch(t, isPublic: true);
        await tickets.SyncSlaAsync(t, ct);
        realtime.ApprovalsChanged(caller.Id);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException)
        {
            throw AppProblemException.Conflict("Someone else decided this approval at the same moment. Reload to see the result.");
        }
        return (await MineAsync(caller, false, ct)).First(x => x.ApprovalId == a.Id);
    }

    // ---------- Ticket detail ----------

    internal static async Task<ServiceRequestInfoDto?> RequestInfoAsync(HelpDeskDbContext db, Ticket t, Caller caller, CancellationToken ct)
    {
        if (t.RequestTypeId is null) return null;
        var type = await db.ServiceRequestTypes.AsNoTracking().FirstAsync(x => x.Id == t.RequestTypeId, ct);
        var approvals = await db.TicketApprovals.AsNoTracking().Include(a => a.Approver).Where(a => a.TicketId == t.Id)
            .OrderBy(a => a.StageOrder).ThenBy(a => a.Id).ToListAsync(ct);
        return new ServiceRequestInfoDto(type.Id, type.Name, type.FulfilmentNote, Answers(t, type), t.ApprovalState,
            approvals.Select(a => new ApprovalDto(a.Id, a.StageOrder, a.StageName, new PersonRef(a.ApproverId, a.Approver!.DisplayName), a.Decision,
                a.Comment, a.DecidedAt, a.ApproverId == caller.Id && a.Decision == ApprovalDecision.Pending && t.RequesterId != caller.Id)).ToList());
    }

    private static List<RequestAnswerDto> Answers(Ticket t, ServiceRequestType? type = null)
    {
        type ??= t.RequestType;
        if (type is null || t.RequestDataJson is null) return [];
        var values = JsonSerializer.Deserialize<Dictionary<string, string?>>(t.RequestDataJson) ?? [];
        return Fields(type).Select(f => new RequestAnswerDto(f.Key, f.Label, values.GetValueOrDefault(f.Key))).ToList();
    }

    // ---------- Administration of request types ----------

    public async Task<IReadOnlyList<RequestTypeAdminDto>> AdminListAsync(CancellationToken ct)
    {
        var types = await db.ServiceRequestTypes.AsNoTracking().Include(t => t.Category).Include(t => t.Stages).ThenInclude(s => s.ApproverUser)
            .OrderBy(t => t.SortOrder).ToListAsync(ct);
        return types.Select(t => new RequestTypeAdminDto(ToItem(t), t.Stages.OrderBy(s => s.StageOrder)
            .Select(s => new StageAdminDto(s.StageOrder, s.Name, s.ApproverKind, s.ApproverUser is null ? null : new PersonRef(s.ApproverUser.Id, s.ApproverUser.DisplayName)))
            .ToList())).ToList();
    }

    /// <summary>Changes a request type's form and approval stages. Requests already submitted keep the stages they started with.</summary>
    public async Task<RequestTypeAdminDto> AdminUpdateAsync(int id, RequestTypeUpdateRequest r, CancellationToken ct)
    {
        var t = await db.ServiceRequestTypes.Include(x => x.Stages).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Request type");
        await TicketService.EnsureActiveAsync(db.TicketCategories, r.CategoryId, "Category", ct);
        string[] types = ["text", "textarea", "select", "multi", "date", "checkbox"];
        var fields = new List<CatalogField>();
        foreach (var f in r.Fields)
        {
            var key = TextInput.Required(f.Key, 40, "Field key");
            if (!key.All(ch => char.IsLetterOrDigit(ch) || ch == '_')) throw AppProblemException.BadRequest($"Field key \"{key}\" can only contain letters, digits and _.");
            if (!types.Contains(f.Type)) throw AppProblemException.BadRequest($"Field type must be one of {string.Join(", ", types)}.");
            var hasOptions = f.Type is "select" or "multi";
            var options = hasOptions ? f.Options?.Select(o => TextInput.Clean(o, 100)).OfType<string>().Distinct().Take(30).ToArray() : null;
            if (hasOptions && (options is null || options.Length == 0)) throw AppProblemException.BadRequest($"\"{f.Label}\" needs at least one option.");
            fields.Add(new CatalogField(key, TextInput.Required(f.Label, 150, "Field label"), f.Type, f.Required, options, TextInput.Clean(f.Help, 300)));
        }
        if (fields.Select(f => f.Key).Distinct().Count() != fields.Count) throw AppProblemException.BadRequest("Field keys must be unique.");
        foreach (var s in r.Stages.Where(s => s.ApproverKind == ApproverKind.SpecificUser))
        {
            if (s.ApproverUserId is not { } uid || !await db.Users.AnyAsync(u => u.Id == uid && u.IsActive, ct))
                throw AppProblemException.BadRequest($"Stage \"{s.Name}\" needs an active approver.");
        }

        t.Name = TextInput.Required(r.Name, 100, "Name");
        t.Description = TextInput.Required(r.Description, 500, "Description");
        t.CategoryId = r.CategoryId;
        t.IsActive = r.IsActive;
        t.FulfilmentNote = TextInput.Clean(r.FulfilmentNote, 1000);
        t.FieldsJson = JsonSerializer.Serialize(fields, ServiceCatalogDefaults.JsonOptions);
        // Stage definitions are replaced as a set (definitions only; decisions on existing requests are kept on the tickets).
        var keep = Math.Min(t.Stages.Count, r.Stages.Count);
        var ordered = t.Stages.OrderBy(s => s.StageOrder).ToList();
        for (var i = 0; i < r.Stages.Count; i++)
        {
            var src = r.Stages[i];
            var stage = i < keep ? ordered[i] : new ApprovalStageDefinition { Name = "", RequestTypeId = t.Id };
            stage.StageOrder = i + 1;
            stage.Name = TextInput.Required(src.Name, 100, "Stage name");
            stage.ApproverKind = src.ApproverKind;
            stage.ApproverUserId = src.ApproverKind == ApproverKind.SpecificUser ? src.ApproverUserId : null;
            if (i >= keep) db.ApprovalStageDefinitions.Add(stage);
        }
        // Removed stages: only the definitions go (audited). Requests already submitted keep their own approval rows and stage names.
        db.ApprovalStageDefinitions.RemoveRange(ordered.Skip(r.Stages.Count));
        await db.SaveChangesAsync(ct);
        return (await AdminListAsync(ct)).First(x => x.Item.Id == id);
    }
}
