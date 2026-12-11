using System.Globalization;
using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Birchwood.HelpDesk.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Endpoints;

/// <summary>
/// Phase 3: ticket relations and bulk work, incidents, the service catalogue and approvals, technician productivity and SLA calendars.
/// Every route states its policy; ownership and confidentiality checks live in the services.
/// </summary>
public static class Phase3Endpoints
{
    public static void MapPhase3Endpoints(this IEndpointRouteBuilder app)
    {
        MapTicketExtras(app);
        MapIncidents(app);
        MapCatalog(app);
        MapProductivity(app);
        MapSlaAdmin(app);
    }

    // ---------- Tickets: relations, bulk changes, export, duplicates ----------
    private static void MapTicketExtras(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/tickets").WithTags("Tickets").RequireAuthorization(Policies.Requester);
        var staff = app.MapGroup("/api/tickets").WithTags("Tickets").RequireAuthorization(Policies.ITStaff);

        // Employees use this while writing a ticket: only their own tickets and known incidents come back.
        g.MapPost("/duplicates", (DuplicateCheckRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.FindDuplicatesAsync(r, user.ToCaller(), ct))
            .Validate<DuplicateCheckRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Possible duplicates. Suggestions only; nothing is merged. Requesters see only their own tickets and known incidents.");

        staff.MapPost("/bulk-update", async (BulkUpdateRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                Results.Ok(new { updated = await svc.BulkUpdateAsync(r, user.ToCaller(), ct) }))
            .Validate<BulkUpdateRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: change status, priority or category of up to 100 tickets. All or nothing.");

        staff.MapGet("/export", async (TicketService svc, ClaimsPrincipal user, [AsParameters] TicketQuery q, TimeProvider clock, CancellationToken ct) =>
            {
                var (csv, _) = await svc.ExportCsvAsync(q, user.ToCaller(), ct);
                var name = $"birchwood-tickets-{clock.GetUtcNow():yyyyMMdd-HHmm}.csv";
                // A byte-order mark so Excel reads UTF-8 names correctly.
                return Results.File(System.Text.Encoding.UTF8.GetPreamble().Concat(System.Text.Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv; charset=utf-8", name);
            })
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: CSV of tickets matching the filters (max 5,000). Ticket fields only: no conversations, internal notes or files.");

        staff.MapPost("/on-behalf", async (OnBehalfRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var t = await svc.CreateOnBehalfAsync(r, user.ToCaller(), ct);
                return Results.Created($"/api/tickets/{t.Number}", t);
            })
            .Validate<OnBehalfRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: log a ticket for an employee (phone call, walk-up). The employee is the requester.");

        staff.MapGet("/{number:int}/suggestions", (int number, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.SuggestionsAsync(number, user.ToCaller(), ct))
            .WithSummary("IT: technicians ranked by availability, workload, site and skills. Suggestions only.");

        staff.MapPost("/{number:int}/links", (int number, LinkTicketRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.LinkAsync(number, r.RelatedNumber, user.ToCaller(), link: true, ct))
            .Validate<LinkTicketRequest>().RequireRateLimiting(RateLimitPolicies.Writes).WithSummary("IT: mark two tickets as related.");

        staff.MapDelete("/{number:int}/links/{related:int}", (int number, int related, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.LinkAsync(number, related, user.ToCaller(), link: false, ct))
            .RequireRateLimiting(RateLimitPolicies.Writes);

        staff.MapPut("/{number:int}/parent", (int number, SetParentRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.SetParentAsync(number, r.ParentNumber, user.ToCaller(), ct))
            .Validate<SetParentRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: make this ticket a child of another (parentNumber null detaches it).");

        staff.MapPost("/{number:int}/merge", (int number, MergeRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.MergeAsync(number, r, user.ToCaller(), ct))
            .Validate<MergeRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: merge this ticket into targetNumber. Closes this one; history is kept on both.");

        staff.MapPut("/{number:int}/watchers/{userId:int}", (int number, int userId, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.WatchAsync(number, userId, watch: true, user.ToCaller(), ct))
            .RequireRateLimiting(RateLimitPolicies.Writes).WithSummary("IT: add a technician as a watcher.");

        staff.MapDelete("/{number:int}/watchers/{userId:int}", (int number, int userId, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.WatchAsync(number, userId, watch: false, user.ToCaller(), ct))
            .RequireRateLimiting(RateLimitPolicies.Writes);

        staff.MapPut("/{number:int}/tags", (int number, TagsRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.SetTagsAsync(number, r, user.ToCaller(), ct))
            .Validate<TagsRequest>().RequireRateLimiting(RateLimitPolicies.Writes).WithSummary("IT: replace the ticket's tags (IT-only labels).");

        staff.MapPut("/{number:int}/favorite", async (int number, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                await svc.FavoriteAsync(number, favorite: true, user.ToCaller(), ct);
                return Results.NoContent();
            }).RequireRateLimiting(RateLimitPolicies.Writes);

        staff.MapDelete("/{number:int}/favorite", async (int number, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                await svc.FavoriteAsync(number, favorite: false, user.ToCaller(), ct);
                return Results.NoContent();
            }).RequireRateLimiting(RateLimitPolicies.Writes);

        staff.MapPost("/{number:int}/escalate", (int number, EscalateRequest r, TicketRelationsService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.EscalateAsync(number, r, user.ToCaller(), ct))
            .Validate<EscalateRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: escalate (raises the escalation level, optionally the priority) and alert IT.");

        app.MapGet("/api/tags", (TicketRelationsService svc, CancellationToken ct) => svc.AllTagsAsync(ct))
            .RequireAuthorization(Policies.ITStaff).WithTags("Tickets");
    }

    // ---------- Incidents ----------
    private static void MapIncidents(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/incidents").WithTags("Incidents").RequireAuthorization(Policies.ITStaff);

        g.MapGet("", (IncidentService svc, string? status, bool? major, string? q, int page = 1, int pageSize = 25, CancellationToken ct = default) =>
            svc.ListAsync(status, major, q, page, pageSize, ct));
        g.MapGet("/{number:int}", (int number, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) => svc.GetAsync(number, user.ToCaller(), ct));
        g.MapPost("", async (IncidentRequest r, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var i = await svc.CreateAsync(r, user.ToCaller(), ct);
                return Results.Created($"/api/incidents/{i.Summary.Number}", i);
            })
            .Validate<IncidentRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Declare an incident (e.g. a production line or ERP outage) and optionally link tickets.");
        g.MapPatch("/{number:int}", (int number, IncidentUpdateRequest r, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.UpdateAsync(number, r, user.ToCaller(), ct))
            .Validate<IncidentUpdateRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Update status, owner, ETA, root cause, resolution and review. Requires rowVersion.");
        g.MapPost("/{number:int}/updates", (int number, IncidentNoteRequest r, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.AddNoteAsync(number, r, user.ToCaller(), ct))
            .Validate<IncidentNoteRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Timeline entry. Public updates are shown to employees whose tickets are linked.");
        g.MapPost("/{number:int}/tickets", (int number, IncidentTicketsRequest r, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.LinkTicketsAsync(number, r, user.ToCaller(), link: true, ct))
            .Validate<IncidentTicketsRequest>().RequireRateLimiting(RateLimitPolicies.Writes);
        g.MapPost("/{number:int}/tickets/remove", (int number, IncidentTicketsRequest r, IncidentService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.LinkTicketsAsync(number, r, user.ToCaller(), link: false, ct))
            .Validate<IncidentTicketsRequest>().RequireRateLimiting(RateLimitPolicies.Writes);
    }

    // ---------- Service catalogue and approvals ----------
    private static void MapCatalog(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/catalog", (ApprovalService svc, CancellationToken ct) => svc.CatalogAsync(includeInactive: false, ct))
            .RequireAuthorization(Policies.Requester).WithTags("Service catalog")
            .WithSummary("Request types employees can submit, with their form fields and approval stages.");

        app.MapPost("/api/catalog/requests", async (CatalogRequest r, ApprovalService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var t = await svc.SubmitAsync(r, user.ToCaller(), ct);
                return Results.Created($"/api/tickets/{t.Number}", t);
            })
            .Validate<CatalogRequest>().RequireAuthorization(Policies.Requester).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Service catalog").WithSummary("Submit a service request. Nothing is changed in company systems: IT fulfils it by hand.");

        // Approvers can be any employee (e.g. a manager), so this needs only sign-in; the service checks the approval is theirs.
        app.MapGet("/api/approvals", (ApprovalService svc, ClaimsPrincipal user, bool pending = true, CancellationToken ct = default) =>
                svc.MineAsync(user.ToCaller(), pending, ct))
            .RequireAuthorization(Policies.Requester).WithTags("Approvals").WithSummary("Approvals assigned to you.");

        app.MapPost("/api/approvals/{id:int}/decision", (int id, ApprovalDecisionRequest r, ApprovalService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.DecideAsync(id, r, user.ToCaller(), ct))
            .Validate<ApprovalDecisionRequest>().RequireAuthorization(Policies.Requester).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Approvals").WithSummary("Approve or reject (a comment is required to reject). Only the assigned approver, only the current stage.");

        var admin = app.MapGroup("/api/admin/request-types").WithTags("Administration")
            .RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes);
        admin.MapGet("", (ApprovalService svc, CancellationToken ct) => svc.AdminListAsync(ct));
        admin.MapPut("/{id:int}", (int id, RequestTypeUpdateRequest r, ApprovalService svc, CancellationToken ct) => svc.AdminUpdateAsync(id, r, ct))
            .Validate<RequestTypeUpdateRequest>().WithSummary("Change a request type's form fields and approval stages.");
    }

    // ---------- Technician productivity ----------
    private static void MapProductivity(IEndpointRouteBuilder app)
    {
        // Ticket templates: IT uses them, Administrators maintain them.
        app.MapGet("/api/ticket-templates", async (HelpDeskDbContext db, bool all = false, CancellationToken ct = default) =>
                (await db.TicketTemplates.AsNoTracking().Include(t => t.Category).Where(t => all || t.IsActive).OrderBy(t => t.Name).ToListAsync(ct))
                .Select(ToDto).ToList())
            .RequireAuthorization(Policies.ITStaff).WithTags("Templates");

        var adminTemplates = app.MapGroup("/api/admin/ticket-templates").WithTags("Templates")
            .RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes);
        adminTemplates.MapPost("", async (TicketTemplateRequest r, HelpDeskDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var t = new TicketTemplate { Name = "", Subject = "", Description = "", CreatedAt = clock.GetUtcNow() };
            await ApplyAsync(t, r, db, ct);
            db.TicketTemplates.Add(t);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/ticket-templates/{t.Id}", ToDto(await db.TicketTemplates.Include(x => x.Category).FirstAsync(x => x.Id == t.Id, ct)));
        }).Validate<TicketTemplateRequest>();
        adminTemplates.MapPut("/{id:int}", async (int id, TicketTemplateRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var t = await db.TicketTemplates.Include(x => x.Category).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Template");
            await ApplyAsync(t, r, db, ct);
            await db.SaveChangesAsync(ct);
            return ToDto(await db.TicketTemplates.Include(x => x.Category).FirstAsync(x => x.Id == t.Id, ct));
        }).Validate<TicketTemplateRequest>();

        // Reply templates: your own plus shared ones.
        var replies = app.MapGroup("/api/reply-templates").WithTags("Templates").RequireAuthorization(Policies.ITStaff);
        replies.MapGet("", async (HelpDeskDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var me = user.ToCaller().Id;
            return await db.ReplyTemplates.AsNoTracking().Where(r => r.OwnerId == me || r.OwnerId == null)
                .OrderByDescending(r => r.UseCount).ThenBy(r => r.Name)
                .Select(r => new ReplyTemplateDto(r.Id, r.Name, r.Body, r.IsInternal, r.OwnerId == null, r.OwnerId == me, r.UseCount)).ToListAsync(ct);
        });
        replies.MapPost("", async (ReplyTemplateRequest r, HelpDeskDbContext db, ClaimsPrincipal user, TimeProvider clock, CancellationToken ct) =>
        {
            var caller = user.ToCaller();
            if (r.Shared && caller.Role != AppRole.Administrator) throw AppProblemException.Forbidden("Only Administrators can share reply templates with all of IT.");
            if (await db.ReplyTemplates.CountAsync(x => x.OwnerId == caller.Id, ct) >= 50) throw AppProblemException.BadRequest("You can keep up to 50 reply templates.");
            var t = new ReplyTemplate
            {
                OwnerId = r.Shared ? null : caller.Id, Name = TextInput.Required(r.Name, 100, "Name"), Body = TextInput.Required(r.Body, 4000, "Text"),
                IsInternal = r.IsInternal, CreatedAt = clock.GetUtcNow(),
            };
            db.ReplyTemplates.Add(t);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/reply-templates/{t.Id}", new ReplyTemplateDto(t.Id, t.Name, t.Body, t.IsInternal, t.OwnerId == null, t.OwnerId == caller.Id, 0));
        }).Validate<ReplyTemplateRequest>().RequireRateLimiting(RateLimitPolicies.Writes);
        replies.MapPut("/{id:int}", async (int id, ReplyTemplateRequest r, HelpDeskDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var t = await EditableReplyAsync(db, id, user.ToCaller(), ct);
            t.Name = TextInput.Required(r.Name, 100, "Name");
            t.Body = TextInput.Required(r.Body, 4000, "Text");
            t.IsInternal = r.IsInternal;
            await db.SaveChangesAsync(ct);
            return new ReplyTemplateDto(t.Id, t.Name, t.Body, t.IsInternal, t.OwnerId == null, t.OwnerId == user.ToCaller().Id, t.UseCount);
        }).Validate<ReplyTemplateRequest>().RequireRateLimiting(RateLimitPolicies.Writes);
        replies.MapDelete("/{id:int}", async (int id, HelpDeskDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            db.ReplyTemplates.Remove(await EditableReplyAsync(db, id, user.ToCaller(), ct));
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicies.Writes);
        replies.MapPost("/{id:int}/used", async (int id, HelpDeskDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var me = user.ToCaller().Id;
            var n = await db.ReplyTemplates.Where(r => r.Id == id && (r.OwnerId == me || r.OwnerId == null))
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.UseCount, r => r.UseCount + 1), ct);
            return n == 0 ? throw AppProblemException.NotFound("Reply template") : Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicies.Writes).ExcludeFromDescription();

        // People search for IT (logging a ticket on someone's behalf). Active people only, at most 20, name/email/site only.
        app.MapGet("/api/people", async (HelpDeskDbContext db, string? q, CancellationToken ct) =>
            {
                var text = (q ?? "").Trim();
                if (text.Length < 2) return [];
                if (text.Length > 100) throw AppProblemException.BadRequest("Search text is too long.");
                return await db.Users.AsNoTracking().Where(u => u.IsActive && (u.DisplayName.Contains(text) || u.Email.Contains(text)))
                    .OrderBy(u => u.DisplayName).Take(20)
                    .Select(u => new PersonSearchDto(u.Id, u.DisplayName, u.Email, u.Department!.Name, u.Location!.Name, u.LocationId, u.DepartmentId))
                    .ToListAsync(ct);
            })
            .RequireAuthorization(Policies.ITStaff).WithTags("Account")
            .WithSummary("IT: find an active employee by name or email (for logging a ticket on their behalf).");

        // Availability, technicians and skills.
        app.MapPut("/api/me/availability", async (AvailabilityRequest r, HelpDeskDbContext db, ClaimsPrincipal user, TimeProvider clock, CancellationToken ct) =>
            {
                var me = user.ToCaller().Id;
                var u = await db.Users.FirstAsync(x => x.Id == me, ct);
                u.Availability = r.Availability!.Value;
                u.AvailabilityUpdatedAt = clock.GetUtcNow();
                await db.SaveChangesAsync(ct);
                return Results.NoContent();
            })
            .Validate<AvailabilityRequest>().RequireAuthorization(Policies.ITStaff).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Account").WithSummary("IT: set your availability (Available, Busy, Away, Offline). Used for assignment suggestions.");

        app.MapGet("/api/technicians", async (HelpDeskDbContext db, IOptions<RoleMappingOptions> roles, TimeProvider clock, CancellationToken ct) =>
            {
                var now = clock.GetUtcNow();
                var open = TicketWorkflow.OpenStatuses.ToList();
                var techs = await UserProvisioning.WhereStaff(db.Users.AsNoTracking(), roles.Value).Where(u => u.IsActive)
                    .OrderBy(u => u.DisplayName)
                    .Select(u => new
                    {
                        u.Id, u.DisplayName, u.Availability, u.LocationId, Location = u.Location!.Name,
                        Skills = db.TechnicianSkills.Where(s => s.UserId == u.Id).Select(s => s.CategoryId).ToList(),
                        Open = db.Tickets.Count(t => t.AssigneeId == u.Id && open.Contains(t.Status)),
                        Critical = db.Tickets.Count(t => t.AssigneeId == u.Id && open.Contains(t.Status) && t.Priority == TicketPriority.P1Critical),
                        Overdue = db.Tickets.Count(t => t.AssigneeId == u.Id && open.Contains(t.Status) && t.SlaPausedAt == null && t.ResolutionDueAt < now),
                    }).ToListAsync(ct);
                return techs.Select(t => new TechnicianDto(t.Id, t.DisplayName, t.Availability, t.LocationId, t.Location, t.Skills, t.Open, t.Critical, t.Overdue)).ToList();
            })
            .RequireAuthorization(Policies.ITStaff).WithTags("Technicians").WithSummary("IT team with availability, skills and workload.");

        app.MapPut("/api/admin/users/{id:int}/skills", async (int id, SkillsRequest r, HelpDeskDbContext db, CancellationToken ct) =>
            {
                if (!await db.Users.AnyAsync(u => u.Id == id, ct)) throw AppProblemException.NotFound("User");
                var ids = r.CategoryIds.Distinct().ToList();
                if (await db.TicketCategories.CountAsync(c => ids.Contains(c.Id), ct) != ids.Count) throw AppProblemException.BadRequest("Unknown category.");
                db.TechnicianSkills.RemoveRange(await db.TechnicianSkills.Where(s => s.UserId == id).ToListAsync(ct));
                db.TechnicianSkills.AddRange(ids.Select(c => new TechnicianSkill { UserId = id, CategoryId = c }));
                await db.SaveChangesAsync(ct);
                return Results.NoContent();
            })
            .Validate<SkillsRequest>().RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Administration").WithSummary("Categories a technician is skilled in (used for assignment suggestions).");

        // Recently viewed (IT only; employees have just their own tickets).
        app.MapGet("/api/me/recent", async (HelpDeskDbContext db, ClaimsPrincipal user, TimeProvider clock, CancellationToken ct) =>
            {
                var caller = user.ToCaller();
                var now = clock.GetUtcNow();
                var rows = await TicketService.WithSummaryIncludes(db.Tickets.AsNoTracking())
                    .Join(db.RecentTickets.Where(r => r.UserId == caller.Id), t => t.Id, r => r.TicketId, (t, r) => new { t, r.ViewedAt })
                    .OrderByDescending(x => x.ViewedAt).Take(10).ToListAsync(ct);
                return rows.Select(x => new RecentTicketDto(TicketService.ToSummary(x.t, now, caller), x.ViewedAt)).ToList();
            })
            .RequireAuthorization(Policies.ITStaff).WithTags("Account");

        // Notification centre: everyone, only their own.
        var n = app.MapGroup("/api/notifications").WithTags("Notifications").RequireAuthorization(Policies.Requester);
        n.MapGet("", async (HelpDeskDbContext db, ClaimsPrincipal user, bool unreadOnly = false, CancellationToken ct = default) =>
        {
            var me = user.ToCaller().Id;
            var mine = db.UserNotifications.AsNoTracking().Where(x => x.UserId == me);
            var unread = await mine.CountAsync(x => x.ReadAt == null, ct);
            var items = await (unreadOnly ? mine.Where(x => x.ReadAt == null) : mine).OrderByDescending(x => x.Id).Take(50)
                .Select(x => new NotificationDto(x.Id, x.Kind, x.Title, x.Body, x.Link, x.CreatedAt, x.ReadAt != null)).ToListAsync(ct);
            return new NotificationPageDto(items, unread);
        });
        n.MapPost("/{id:long}/read", async (long id, HelpDeskDbContext db, ClaimsPrincipal user, TimeProvider clock, CancellationToken ct) =>
        {
            var me = user.ToCaller().Id;
            var now = clock.GetUtcNow();
            var count = await db.UserNotifications.Where(x => x.Id == id && x.UserId == me)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.ReadAt, x => x.ReadAt ?? now), ct);
            return count == 0 ? throw AppProblemException.NotFound("Notification") : Results.NoContent();
        });
        n.MapPost("/read-all", async (HelpDeskDbContext db, ClaimsPrincipal user, TimeProvider clock, CancellationToken ct) =>
        {
            var me = user.ToCaller().Id;
            var now = clock.GetUtcNow();
            await db.UserNotifications.Where(x => x.UserId == me && x.ReadAt == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.ReadAt, now), ct);
            return Results.NoContent();
        });

        // Application settings stored in the database (things administrators may change without a redeploy).
        app.MapGet("/api/admin/app-settings", async (HelpDeskDbContext db, CancellationToken ct) => new AppSettingsDto(await AutoAssignAsync(db, ct)))
            .RequireAuthorization(Policies.Administrator).WithTags("Administration");
        app.MapPut("/api/admin/app-settings", async (AppSettingsRequest r, HelpDeskDbContext db, CancellationToken ct) =>
            {
                if (r.AutoAssign is { } on)
                {
                    var s = await db.AppSettings.FirstOrDefaultAsync(x => x.Key == AppSettingKeys.AutoAssign, ct);
                    if (s is null) db.AppSettings.Add(new AppSetting { Key = AppSettingKeys.AutoAssign, Value = on ? "true" : "false" });
                    else s.Value = on ? "true" : "false";
                    await db.SaveChangesAsync(ct);
                }
                return new AppSettingsDto(await AutoAssignAsync(db, ct));
            })
            .Validate<AppSettingsRequest>().RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Administration").WithSummary("Automatic assignment is off unless an Administrator turns it on here.");
    }

    // ---------- SLA calendars, escalation rules and breach history ----------
    private static void MapSlaAdmin(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/admin").WithTags("SLA").RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes);

        g.MapGet("/schedules", async (HelpDeskDbContext db, CancellationToken ct) =>
            (await LoadSchedules(db).ToListAsync(ct)).Select(s => ToDto(s, db)).ToList());

        g.MapPost("/schedules", async (ScheduleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var s = new BusinessHoursSchedule { Name = "", TimeZone = "" };
            await ApplyAsync(s, r, db, ct);
            db.BusinessHoursSchedules.Add(s);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/schedules/{s.Id}", ToDto(await LoadSchedules(db).FirstAsync(x => x.Id == s.Id, ct), db));
        }).Validate<ScheduleRequest>();

        g.MapPut("/schedules/{id:int}", async (int id, ScheduleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var s = await db.BusinessHoursSchedules.Include(x => x.Days).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Schedule");
            if (s.IsDefault && !r.IsDefault) throw AppProblemException.BadRequest("Make another schedule the default instead.");
            await ApplyAsync(s, r, db, ct);
            await db.SaveChangesAsync(ct);
            return ToDto(await LoadSchedules(db).FirstAsync(x => x.Id == s.Id, ct), db);
        }).Validate<ScheduleRequest>().WithSummary("Working days and hours (local time of the schedule's time zone).");

        g.MapPost("/schedules/{id:int}/holidays", async (int id, HolidayRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            if (!await db.BusinessHoursSchedules.AnyAsync(x => x.Id == id, ct)) throw AppProblemException.NotFound("Schedule");
            if (await db.Holidays.AnyAsync(h => h.ScheduleId == id && h.Date == r.Date, ct)) throw AppProblemException.Conflict("That date is already a holiday.");
            var h = new Holiday { ScheduleId = id, Date = r.Date, Name = TextInput.Required(r.Name, 100, "Name") };
            db.Holidays.Add(h);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/holidays/{h.Id}", new HolidayDto(h.Id, h.Date, h.Name));
        }).Validate<HolidayRequest>();

        g.MapDelete("/holidays/{id:int}", async (int id, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var h = await db.Holidays.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Holiday");
            db.Holidays.Remove(h);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        g.MapPut("/locations/{id:int}/schedule", async (int id, LocationScheduleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var l = await db.Locations.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Location");
            if (r.ScheduleId is { } sid && !await db.BusinessHoursSchedules.AnyAsync(x => x.Id == sid, ct)) throw AppProblemException.BadRequest("Unknown schedule.");
            l.BusinessHoursScheduleId = r.ScheduleId;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).Validate<LocationScheduleRequest>().WithSummary("Which working-hours schedule a site uses (null: the default).");

        g.MapGet("/escalation-rules", async (HelpDeskDbContext db, CancellationToken ct) =>
            (await db.EscalationRules.AsNoTracking().OrderBy(r => r.Priority).ThenBy(r => r.Name).ToListAsync(ct)).Select(ToDto).ToList());
        g.MapPost("/escalation-rules", async (EscalationRuleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var x = new EscalationRule { Name = "" };
            Apply(x, r);
            db.EscalationRules.Add(x);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/escalation-rules/{x.Id}", ToDto(x));
        }).Validate<EscalationRuleRequest>();
        g.MapPut("/escalation-rules/{id:int}", async (int id, EscalationRuleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var x = await db.EscalationRules.FirstOrDefaultAsync(e => e.Id == id, ct) ?? throw AppProblemException.NotFound("Escalation rule");
            Apply(x, r);
            await db.SaveChangesAsync(ct);
            return ToDto(x);
        }).Validate<EscalationRuleRequest>().WithSummary("Deactivate (isActive false) instead of deleting, so history keeps its rule.");

        // Breach and escalation history: IT can read it.
        app.MapGet("/api/sla-events", async (HelpDeskDbContext db, string? kind, int? ticket, int page = 1, int pageSize = 50, CancellationToken ct = default) =>
            {
                var q = db.SlaEvents.AsNoTracking();
                if (!string.IsNullOrEmpty(kind))
                {
                    if (!Enum.TryParse<SlaEventKind>(kind, true, out var k) || !Enum.IsDefined(k)) throw AppProblemException.BadRequest("Unknown event kind.");
                    q = q.Where(e => e.Kind == k);
                }
                if (ticket is { } tn) q = q.Where(e => e.Ticket!.Number == tn);
                page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
                var total = await q.CountAsync(ct);
                var items = await q.OrderByDescending(e => e.Id).Skip((page - 1) * pageSize).Take(pageSize)
                    .Select(e => new SlaHistoryDto(e.Id, e.Ticket!.Number, e.Kind, e.Target, e.Detail, e.OccurredAt)).ToListAsync(ct);
                return new PagedResult<SlaHistoryDto>(items, page, pageSize, total);
            })
            .RequireAuthorization(Policies.ITStaff).WithTags("SLA").WithSummary("SLA warnings, breaches, pauses and escalations.");
    }

    // ---------- Helpers ----------
    private static async Task<bool> AutoAssignAsync(HelpDeskDbContext db, CancellationToken ct) =>
        await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.AutoAssign).Select(s => s.Value).FirstOrDefaultAsync(ct) == "true";

    private static async Task<ReplyTemplate> EditableReplyAsync(HelpDeskDbContext db, int id, Caller caller, CancellationToken ct)
    {
        var t = await db.ReplyTemplates.FirstOrDefaultAsync(r => r.Id == id, ct);
        // Someone else's private template looks like a missing one; shared ones are editable by Administrators only.
        if (t is null || (t.OwnerId is not null && t.OwnerId != caller.Id)) throw AppProblemException.NotFound("Reply template");
        if (t.OwnerId is null && caller.Role != AppRole.Administrator) throw AppProblemException.Forbidden("Only Administrators can change shared reply templates.");
        return t;
    }

    private static TicketTemplateDto ToDto(TicketTemplate t) =>
        new(t.Id, t.Name, t.Subject, t.Description, t.CategoryId, t.Category?.Name, t.BusinessImpact, t.Priority, t.Tags, t.IsActive);

    private static async Task ApplyAsync(TicketTemplate t, TicketTemplateRequest r, HelpDeskDbContext db, CancellationToken ct)
    {
        if (r.CategoryId is { } c && !await db.TicketCategories.AnyAsync(x => x.Id == c, ct)) throw AppProblemException.BadRequest("Unknown category.");
        t.Name = TextInput.Required(r.Name, 100, "Name");
        t.Subject = TextInput.Required(r.Subject, 200, "Subject");
        t.Description = TextInput.Required(r.Description, 8000, "Description");
        t.CategoryId = r.CategoryId;
        t.BusinessImpact = r.BusinessImpact;
        t.Priority = r.Priority;
        var tags = TicketService.SplitTags(r.Tags);
        t.Tags = tags.Count == 0 ? null : string.Join(",", tags);
        t.IsActive = r.IsActive;
    }

    private static IQueryable<BusinessHoursSchedule> LoadSchedules(HelpDeskDbContext db) =>
        db.BusinessHoursSchedules.AsNoTracking().Include(s => s.Days).Include(s => s.Holidays).OrderByDescending(s => s.IsDefault).ThenBy(s => s.Name);

    private static ScheduleDto ToDto(BusinessHoursSchedule s, HelpDeskDbContext db) => new(s.Id, s.Name, s.TimeZone, s.IsDefault,
        s.Days.OrderBy(d => ((int)d.DayOfWeek + 6) % 7).ThenBy(d => d.StartMinute).Select(d => new ScheduleDayDto(d.DayOfWeek, d.StartMinute, d.EndMinute)).ToList(),
        s.Holidays.OrderBy(h => h.Date).Select(h => new HolidayDto(h.Id, h.Date, h.Name)).ToList(),
        db.Locations.AsNoTracking().Where(l => l.BusinessHoursScheduleId == s.Id || (s.IsDefault && l.BusinessHoursScheduleId == null))
            .OrderBy(l => l.Name).Select(l => new LookupItem(l.Id, l.Name)).ToList());

    private static async Task ApplyAsync(BusinessHoursSchedule s, ScheduleRequest r, HelpDeskDbContext db, CancellationToken ct)
    {
        var zone = TextInput.Required(r.TimeZone, 64, "Time zone");
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(zone, out _)) throw AppProblemException.BadRequest($"Unknown time zone \"{zone}\". Use an IANA or Windows id, e.g. America/Chicago.");
        foreach (var d in r.Days)
        {
            if (!Enum.IsDefined(d.DayOfWeek) || d.StartMinute < 0 || d.EndMinute > 24 * 60 || d.StartMinute >= d.EndMinute)
                throw AppProblemException.BadRequest("Each working period needs a day, and a start before its end within the day.");
        }
        foreach (var day in r.Days.GroupBy(d => d.DayOfWeek))
        {
            var ordered = day.OrderBy(d => d.StartMinute).ToList();
            for (var i = 1; i < ordered.Count; i++)
                if (ordered[i].StartMinute < ordered[i - 1].EndMinute) throw AppProblemException.BadRequest($"Working periods on {day.Key} overlap.");
        }
        if (r.Days.Count == 0) throw AppProblemException.BadRequest("A schedule needs at least one working period. Use Continuous tracking on the SLA policy for round-the-clock targets.");
        s.Name = TextInput.Required(r.Name, 100, "Name");
        s.TimeZone = zone;
        if (r.IsDefault && !s.IsDefault)
        {
            await db.BusinessHoursSchedules.Where(x => x.IsDefault).ExecuteUpdateAsync(u => u.SetProperty(x => x.IsDefault, false), ct);
            s.IsDefault = true;
        }
        db.BusinessHoursDays.RemoveRange(s.Days);
        s.Days = r.Days.Select(d => new BusinessHoursDay { DayOfWeek = d.DayOfWeek, StartMinute = d.StartMinute, EndMinute = d.EndMinute }).ToList();
    }

    private static EscalationRuleDto ToDto(EscalationRule r) => new(r.Id, r.Name, r.Priority, r.Trigger, r.Threshold, r.NotifyContact, r.NotifyAssignee, r.IsActive);

    private static void Apply(EscalationRule x, EscalationRuleRequest r)
    {
        if (!Enum.IsDefined(r.Trigger)) throw AppProblemException.BadRequest("Choose what triggers the escalation.");
        if (r.Trigger != EscalationTrigger.UnassignedMinutes && r.Threshold is < 10 or > 200)
            throw AppProblemException.BadRequest("A percentage threshold must be between 10 and 200.");
        x.Name = TextInput.Required(r.Name, 100, "Name");
        x.Priority = r.Priority;
        x.Trigger = r.Trigger;
        x.Threshold = r.Threshold;
        x.NotifyContact = TextInput.Clean(r.NotifyContact, 256);
        x.NotifyAssignee = r.NotifyAssignee;
        x.IsActive = r.IsActive;
    }
}

public sealed record SlaHistoryDto(long Id, int TicketNumber, SlaEventKind Kind, SlaTarget? Target, string? Detail, DateTimeOffset OccurredAt)
{
    public string DisplayNumber => Ticket.FormatNumber(TicketNumber);
}
