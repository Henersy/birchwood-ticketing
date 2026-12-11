using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Endpoints;

public static class AccountEndpoints
{
    /// <summary>Informational list for the UI. The server enforces each of these with authorization policies, not with this list.</summary>
    public static string[] PermissionsFor(AppRole role)
    {
        var perms = new List<string> { "tickets.submit", "tickets.view.own", "tickets.reply", "attachments.upload", "tickets.reopen.own" };
        if (role >= AppRole.ITStaff) perms.AddRange(["tickets.view.all", "tickets.assign", "tickets.update", "tickets.internal-notes", "tickets.resolve", "assets.view", "assets.edit"]);
        if (role >= AppRole.Administrator) perms.AddRange(["users.manage", "roles.manage", "reference-data.manage", "sla.manage", "audit.view", "reports.view", "settings.manage"]);
        return [.. perms];
    }

    public static void MapAccountEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/me", async (ClaimsPrincipal principal, HelpDeskDbContext db, CancellationToken ct) =>
            {
                var caller = principal.ToCaller();
                var u = await db.Users.AsNoTracking().Include(x => x.Department).Include(x => x.Location).FirstAsync(x => x.Id == caller.Id, ct);
                var perms = PermissionsFor(caller.Role);
                return new MeDto(u.Id, u.Email, u.DisplayName, caller.Role.ToString(), TicketWorkflow.Label(caller.Role),
                    u.DepartmentId, u.Department?.Name, u.LocationId, u.Location?.Name, u.JobTitle, u.Phone,
                    principal.FindFirstValue(HelpDeskClaims.AuthMode) ?? AuthModes.EntraId, [.. perms], u.Availability,
                    await db.TicketApprovals.AnyAsync(a => a.ApproverId == caller.Id, ct));
            })
            .RequireAuthorization(Policies.Requester).WithTags("Account")
            .WithSummary("The signed-in user, their effective role and permissions. Used to pre-fill the ticket form.");

        app.MapGet("/api/lookups", async (HelpDeskDbContext db, CancellationToken ct) =>
            {
                var categories = await db.TicketCategories.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
                    .Select(c => new CategoryDto(c.Id, c.Name, c.IsProductionRelated)).ToListAsync(ct);
                var locations = await db.Locations.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
                    .Select(c => new LookupItem(c.Id, c.Name)).ToListAsync(ct);
                var departments = await db.Departments.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
                    .Select(c => new LookupItem(c.Id, c.Name)).ToListAsync(ct);
                var slas = await db.SlaPolicies.AsNoTracking().ToDictionaryAsync(p => p.Priority, p => p.Name, ct);

                var priorities = Enum.GetValues<TicketPriority>()
                    .Select(p => new OptionItem(p.ToString(), TicketWorkflow.Label(p), slas.GetValueOrDefault(p))).ToList();
                var statuses = Enum.GetValues<TicketStatus>().Select(s => new OptionItem(s.ToString(), TicketWorkflow.Label(s))).ToList();
                var impacts = (await db.ImpactPriorityRules.AsNoTracking().OrderBy(r => r.SortOrder).ToListAsync(ct))
                    .Select(r => new OptionItem(r.Impact.ToString(), r.Label, r.Priority.ToString())).ToList();
                return new LookupsDto(categories, locations, departments, priorities, statuses, impacts);
            })
            .RequireAuthorization(Policies.Requester).WithTags("Account");

        app.MapGet("/api/lookups/technicians", (HelpDeskDbContext db, Microsoft.Extensions.Options.IOptions<RoleMappingOptions> roles, CancellationToken ct) =>
                UserProvisioning.WhereStaff(db.Users.AsNoTracking(), roles.Value)
                    .Where(u => u.IsActive)
                    .OrderBy(u => u.DisplayName).Select(u => new PersonRef(u.Id, u.DisplayName)).ToListAsync(ct))
            .RequireAuthorization(Policies.ITStaff).WithTags("Account");
    }
}
