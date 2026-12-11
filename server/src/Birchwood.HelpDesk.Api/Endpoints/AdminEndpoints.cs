using System.Globalization;
using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Birchwood.HelpDesk.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Endpoints;

/// <summary>Administrator-only endpoints: people and roles, reference data, SLA policies and the audit log.</summary>
public static class AdminEndpoints
{
    public static void MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/admin").WithTags("Administration")
            .RequireAuthorization(Policies.Administrator).RequireRateLimiting(RateLimitPolicies.Writes);

        // ---------- Users & roles ----------
        g.MapGet("/users", async (HelpDeskDbContext db, IOptions<RoleMappingOptions> roles, string? q, string? role, bool? active, int page = 1, int pageSize = 50, CancellationToken ct = default) =>
        {
            var users = db.Users.AsNoTracking();
            var search = TextInput.Clean(q, 100);
            if (search is not null) users = users.Where(u => u.DisplayName.Contains(search) || u.Email.Contains(search));
            if (!string.IsNullOrEmpty(role))
            {
                if (!Enum.TryParse<AppRole>(role, true, out var r)) throw AppProblemException.BadRequest("Unknown role.");
                users = users.Where(u => u.RoleId == (int)r);
            }
            if (active is { } a) users = users.Where(u => u.IsActive == a);
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
            var total = await users.CountAsync(ct);
            var items = await users.Include(u => u.Department).Include(u => u.Location).Include(u => u.Manager)
                .OrderBy(u => u.DisplayName).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
            return new PagedResult<UserDto>(items.Select(u => ToDto(u, roles.Value)).ToList(), page, pageSize, total);
        });

        g.MapPost("/users", async (CreateUserRequest r, HelpDeskDbContext db, IOptions<RoleMappingOptions> roles, TimeProvider clock, CancellationToken ct) =>
        {
            if (roles.Value.RoleSource == RoleSource.Directory && r.Role != AppRole.Requester)
                throw AppProblemException.Conflict("Roles are managed in Microsoft Entra ID. Add the person to the IT Staff or Administrator group there.");
            if (r.Role > roles.Value.MaxLocalRole)
                throw AppProblemException.Conflict($"The highest role that can be given in the app is {TicketWorkflow.Label(roles.Value.MaxLocalRole)}.");
            var email = r.Email.Trim().ToLowerInvariant();
            if (await db.Users.AnyAsync(u => u.Email == email, ct)) throw AppProblemException.Conflict("Someone with that email already exists.");
            await CheckRefs(db, r.DepartmentId, r.LocationId, ct);
            var u = new User
            {
                Email = email, DisplayName = TextInput.Required(r.DisplayName, 150, "Name"), RoleId = (int)r.Role,
                DepartmentId = r.DepartmentId, LocationId = r.LocationId, CreatedAt = clock.GetUtcNow(),
            };
            db.Users.Add(u);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/users/{u.Id}", ToDto(await Reload(db, u.Id, ct), roles.Value));
        }).Validate<CreateUserRequest>()
          .WithSummary("Pre-create a person by email (e.g. to make them IT Staff before their first sign-in). Linked to Entra ID on first sign-in.");

        g.MapPut("/users/{id:int}", async (int id, UpdateUserRequest r, ClaimsPrincipal principal, HelpDeskDbContext db,
            IOptions<RoleMappingOptions> roles, TimeProvider clock, CancellationToken ct) =>
        {
            var me = principal.ToCaller();
            var opts = roles.Value;
            var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("User");
            // Counts people who are effectively Administrators, whichever way the role is granted.
            var admin = AppRole.Administrator;
            var activeAdmins = await UserProvisioning.WhereStaff(db.Users, opts, admin).CountAsync(x => x.IsActive, ct);
            var isLastAdmin = u.IsActive && UserProvisioning.EffectiveRole(u, u.DirectoryRole, opts) == admin && activeAdmins <= 1;

            if (r.Role is { } role && (int)role != u.RoleId)
            {
                if (opts.RoleSource == RoleSource.Directory)
                    throw AppProblemException.Conflict("Roles are managed in Microsoft Entra ID. Change the person's group membership there.");
                if (role > opts.MaxLocalRole)
                    throw AppProblemException.Conflict($"The highest role that can be given in the app is {TicketWorkflow.Label(opts.MaxLocalRole)}. Administrator rights come from Microsoft Entra ID.");
                if (u.Id == me.Id && role < AppRole.Administrator)
                    throw AppProblemException.BadRequest("You can't remove your own Administrator role. Ask another Administrator.");
                if (isLastAdmin && role != AppRole.Administrator) throw AppProblemException.BadRequest("There must be at least one active Administrator.");
                var wasStaff = UserProvisioning.EffectiveRole(u, u.DirectoryRole, opts) >= AppRole.ITStaff;
                u.RoleId = (int)role;
                db.AddAuditEvent("RoleChanged", nameof(User), u.Id.ToString(CultureInfo.InvariantCulture), new { u.Email, NewRole = role.ToString() });
                if (wasStaff && UserProvisioning.EffectiveRole(u, u.DirectoryRole, opts) < AppRole.ITStaff) await UnassignOpenTicketsAsync(db, u, me.Id, $"{u.DisplayName} is no longer IT staff", clock.GetUtcNow(), ct);
            }
            if (r.IsActive is { } active && active != u.IsActive)
            {
                if (!active && u.Id == me.Id) throw AppProblemException.BadRequest("You can't deactivate your own account.");
                if (!active && isLastAdmin) throw AppProblemException.BadRequest("There must be at least one active Administrator.");
                u.IsActive = active;
                db.AddAuditEvent(active ? "UserActivated" : "UserDeactivated", nameof(User), u.Id.ToString(CultureInfo.InvariantCulture), new { u.Email });
                if (!active) await UnassignOpenTicketsAsync(db, u, me.Id, $"{u.DisplayName} was deactivated", clock.GetUtcNow(), ct);
            }
            // 0 clears the value.
            if (r.DepartmentId is { } d) { await CheckRefs(db, d == 0 ? null : d, null, ct); u.DepartmentId = d == 0 ? null : d; }
            if (r.LocationId is { } l) { await CheckRefs(db, null, l == 0 ? null : l, ct); u.LocationId = l == 0 ? null : l; }
            if (r.ManagerId is { } m)
            {
                if (m == u.Id) throw AppProblemException.BadRequest("A person can't be their own manager.");
                if (m != 0 && !await db.Users.AnyAsync(x => x.Id == m && x.IsActive, ct)) throw AppProblemException.BadRequest("Manager is not an active person.");
                u.ManagerId = m == 0 ? null : m;
            }

            await db.SaveChangesAsync(ct);
            return ToDto(await Reload(db, u.Id, ct), opts);
        }).Validate<UpdateUserRequest>()
          .WithSummary("Change a person's role, active state, department or location. Roles granted by Entra groups apply on top of this.");

        g.MapGet("/roles", async (HelpDeskDbContext db, IOptions<RoleMappingOptions> roles, CancellationToken ct) =>
        {
            var users = await db.Users.AsNoTracking().Where(u => u.IsActive).ToListAsync(ct);
            var counts = users.GroupBy(u => UserProvisioning.EffectiveRole(u, u.DirectoryRole, roles.Value)).ToDictionary(x => x.Key, x => x.Count());
            var descriptions = await db.Roles.AsNoTracking().ToDictionaryAsync(r => r.Id, r => r.Description ?? "", ct);
            return Enum.GetValues<AppRole>().Select(r => new RoleDto(r.ToString(), TicketWorkflow.Label(r), descriptions.GetValueOrDefault((int)r, ""),
                counts.GetValueOrDefault(r), AccountEndpoints.PermissionsFor(r))).ToList();
        }).WithSummary("The three roles, what each can do, and how many active people effectively hold each.");

        g.MapGet("/settings", (IOptions<RoleMappingOptions> roles, IOptions<HelpDeskOptions> helpDesk, IOptions<AttachmentOptions> attachments,
            IOptions<NotificationOptions> notifications, IOptions<SlaMonitorOptions> sla, IConfiguration config) =>
        {
            var a = attachments.Value;
            return new AdminSettingsDto(roles.Value.RoleSource.ToString(), roles.Value.RoleSource == RoleSource.Combined,
                config["Authentication:Mode"] ?? AuthModes.EntraId, helpDesk.Value.ReopenWindowDays, helpDesk.Value.TimeZone,
                a.MaxFileBytes, a.MaxFilesPerTicket, a.Scanner.Mode.ToString(), notifications.Value.Enabled, sla.Value.Enabled);
        }).WithSummary("Read-only view of server configuration that affects behaviour. Changed in server configuration, not in the app.");

        // ---------- Priority rules (business impact -> starting priority) ----------
        g.MapGet("/impact-rules", async (HelpDeskDbContext db, CancellationToken ct) =>
            (await db.ImpactPriorityRules.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct)).Select(ToDto).ToList());

        g.MapPut("/impact-rules/{impact}", async (string impact, ImpactRuleRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            if (!Enum.TryParse<BusinessImpact>(impact, true, out var i) || !Enum.IsDefined(i)) throw AppProblemException.NotFound("Rule");
            var x = await db.ImpactPriorityRules.FirstAsync(e => e.Impact == i, ct);
            x.Label = TextInput.Required(r.Label, 150, "Label");
            x.Priority = r.Priority!.Value;
            x.SortOrder = r.SortOrder;
            await db.SaveChangesAsync(ct);
            return ToDto(x);
        }).Validate<ImpactRuleRequest>()
          .WithSummary("Change the wording employees see for a business-impact choice and the priority it starts the ticket at.");

        // ---------- Reference data (deactivate instead of delete so history stays intact) ----------
        MapReference(g, "categories", db => db.TicketCategories,
            x => new ReferenceItemDto(x.Id, x.Name, null, x.IsActive, x.SortOrder, x.IsProductionRelated),
            r => new TicketCategory { Name = r.Name },
            (x, r) => { x.Name = r.Name; x.IsActive = r.IsActive; x.SortOrder = r.SortOrder; x.IsProductionRelated = r.IsProductionRelated; });
        MapReference(g, "locations", db => db.Locations,
            x => new ReferenceItemDto(x.Id, x.Name, x.Code, x.IsActive, x.SortOrder, false),
            r => new Location { Name = r.Name },
            (x, r) => { x.Name = r.Name; x.Code = TextInput.Clean(r.Code, 20); x.IsActive = r.IsActive; x.SortOrder = r.SortOrder; });
        MapReference(g, "departments", db => db.Departments,
            x => new ReferenceItemDto(x.Id, x.Name, null, x.IsActive, x.SortOrder, false),
            r => new Department { Name = r.Name },
            (x, r) => { x.Name = r.Name; x.IsActive = r.IsActive; x.SortOrder = r.SortOrder; });

        // ---------- SLA policies ----------
        g.MapGet("/sla-policies", async (HelpDeskDbContext db, CancellationToken ct) =>
            (await db.SlaPolicies.AsNoTracking().OrderBy(p => p.Priority).ToListAsync(ct)).Select(ToDto).ToList());

        g.MapPut("/sla-policies/{priority}", async (string priority, SlaPolicyRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            if (!Enum.TryParse<TicketPriority>(priority, true, out var p) || !Enum.IsDefined(p)) throw AppProblemException.NotFound("SLA policy");
            if (r.ResolutionMinutes < r.FirstResponseMinutes) throw AppProblemException.BadRequest("Resolution time must be at least the first-response time.");
            var x = await db.SlaPolicies.FirstAsync(s => s.Priority == p, ct);
            x.Name = TextInput.Required(r.Name, 100, "Name");
            x.FirstResponseMinutes = r.FirstResponseMinutes; x.ResolutionMinutes = r.ResolutionMinutes; x.WarningAtPercent = r.WarningAtPercent;
            x.EscalateIfUnassignedMinutes = r.EscalateIfUnassignedMinutes; x.EscalationContact = TextInput.Clean(r.EscalationContact, 256);
            x.NotifyImmediately = r.NotifyImmediately;
            if (r.CalendarMode is { } mode) x.CalendarMode = mode;
            if (r.PauseWhileWaitingOnRequester is { } pw) x.PauseWhileWaitingOnRequester = pw;
            if (r.PauseWhilePendingApproval is { } pa) x.PauseWhilePendingApproval = pa;
            await db.SaveChangesAsync(ct);
            return ToDto(x);
        }).Validate<SlaPolicyRequest>()
          .WithSummary("Change SLA targets and escalation for a priority. Applies to new tickets and priority changes.");

        // ---------- Audit log (read-only) ----------
        g.MapGet("/audit", async (HelpDeskDbContext db, string? entityType, string? entityId, int? actorUserId, string? action,
            DateTimeOffset? from, DateTimeOffset? to, int page = 1, int pageSize = 50, CancellationToken ct = default) =>
        {
            var q = db.AuditLogs.AsNoTracking();
            if (!string.IsNullOrEmpty(entityType)) q = q.Where(a => a.EntityType == entityType);
            if (!string.IsNullOrEmpty(entityId)) q = q.Where(a => a.EntityId == entityId);
            if (actorUserId is { } uid) q = q.Where(a => a.ActorUserId == uid);
            if (!string.IsNullOrEmpty(action)) q = q.Where(a => a.Action == action);
            if (from is { } f) q = q.Where(a => a.OccurredAt >= f);
            if (to is { } t) q = q.Where(a => a.OccurredAt <= t);
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
            var total = await q.CountAsync(ct);
            var items = await q.OrderByDescending(a => a.Id).Skip((page - 1) * pageSize).Take(pageSize)
                .Select(a => new AuditLogDto(a.Id, a.OccurredAt, a.ActorUserId, a.ActorName, a.Action, a.EntityType, a.EntityId, a.Details, a.IpAddress))
                .ToListAsync(ct);
            return new PagedResult<AuditLogDto>(items, page, pageSize, total);
        }).WithSummary("Search the audit trail. Entries cannot be edited or deleted.");
    }

    private static void MapReference<T>(RouteGroupBuilder g, string name, Func<HelpDeskDbContext, DbSet<T>> set,
        Func<T, ReferenceItemDto> toDto, Func<ReferenceItemRequest, T> create, Action<T, ReferenceItemRequest> apply) where T : class
    {
        g.MapGet($"/{name}", async (HelpDeskDbContext db, CancellationToken ct) => (await set(db).AsNoTracking().ToListAsync(ct))
            .Select(toDto).OrderBy(x => x.SortOrder).ThenBy(x => x.Name).ToList());

        g.MapPost($"/{name}", async (ReferenceItemRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            r.Name = TextInput.Required(r.Name, 100, "Name");
            if (await set(db).AnyAsync(e => EF.Property<string>(e, "Name") == r.Name, ct)) throw AppProblemException.Conflict($"\"{r.Name}\" already exists.");
            var item = create(r);
            apply(item, r);
            set(db).Add(item);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/{name}", toDto(item));
        }).Validate<ReferenceItemRequest>();

        g.MapPut($"/{name}/{{id:int}}", async (int id, ReferenceItemRequest r, HelpDeskDbContext db, CancellationToken ct) =>
        {
            r.Name = TextInput.Required(r.Name, 100, "Name");
            var item = await set(db).FindAsync([id], ct) ?? throw AppProblemException.NotFound("Item");
            if (await set(db).AnyAsync(e => EF.Property<string>(e, "Name") == r.Name && EF.Property<int>(e, "Id") != id, ct))
                throw AppProblemException.Conflict($"\"{r.Name}\" already exists.");
            apply(item, r);
            await db.SaveChangesAsync(ct);
            return toDto(item);
        }).Validate<ReferenceItemRequest>();
    }

    private static async Task UnassignOpenTicketsAsync(HelpDeskDbContext db, User u, int actorId, string why, DateTimeOffset now, CancellationToken ct)
    {
        var open = TicketWorkflow.OpenStatuses.ToList();
        var tickets = await db.Tickets.Where(t => t.AssigneeId == u.Id && open.Contains(t.Status)).ToListAsync(ct);
        foreach (var t in tickets)
        {
            t.AssigneeId = null;
            t.UpdatedAt = now;
            db.TicketActivities.Add(new TicketActivity
            {
                TicketId = t.Id, ActorId = actorId, Type = ActivityType.Unassigned, CreatedAt = now,
                Description = $"Unassigned from {u.DisplayName} ({why})", OldValue = u.DisplayName,
            });
        }
    }

    private static async Task CheckRefs(HelpDeskDbContext db, int? departmentId, int? locationId, CancellationToken ct)
    {
        if (departmentId is { } d && !await db.Departments.AnyAsync(x => x.Id == d, ct)) throw AppProblemException.BadRequest("Department is not valid.");
        if (locationId is { } l && !await db.Locations.AnyAsync(x => x.Id == l, ct)) throw AppProblemException.BadRequest("Location is not valid.");
    }

    private static Task<User> Reload(HelpDeskDbContext db, int id, CancellationToken ct) =>
        db.Users.AsNoTracking().Include(u => u.Department).Include(u => u.Location).Include(u => u.Manager).FirstAsync(u => u.Id == id, ct);

    private static UserDto ToDto(User u, RoleMappingOptions opts)
    {
        var effective = UserProvisioning.EffectiveRole(u, u.DirectoryRole, opts);
        return new(u.Id, u.Email, u.DisplayName, ((AppRole)u.RoleId).ToString(), TicketWorkflow.Label((AppRole)u.RoleId),
            u.IsActive, u.DepartmentId, u.Department?.Name, u.LocationId, u.Location?.Name, u.CreatedAt, u.LastSignInAt, u.EntraObjectId is not null,
            u.DirectoryRole?.ToString(), effective.ToString(), TicketWorkflow.Label(effective), u.Phone, u.JobTitle,
            u.Manager is null ? null : new PersonRef(u.Manager.Id, u.Manager.DisplayName), u.Availability, opts.MaxLocalRole.ToString());
    }

    private static ImpactRuleDto ToDto(ImpactPriorityRule r) => new(r.Impact, r.Label, r.Priority, TicketWorkflow.Label(r.Priority), r.SortOrder);

    private static SlaPolicyDto ToDto(SlaPolicy p) => new(p.Priority, TicketWorkflow.Label(p.Priority), p.Name, p.FirstResponseMinutes,
        p.ResolutionMinutes, p.WarningAtPercent, p.EscalateIfUnassignedMinutes, p.EscalationContact, p.NotifyImmediately,
        p.CalendarMode, p.PauseWhileWaitingOnRequester, p.PauseWhilePendingApproval);
}
