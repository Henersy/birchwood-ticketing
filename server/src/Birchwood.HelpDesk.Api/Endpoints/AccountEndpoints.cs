using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Endpoints;

public static class AccountEndpoints
{
    public static void MapAccountEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/me", async (ClaimsPrincipal principal, HelpDeskDbContext db, CancellationToken ct) =>
            {
                var caller = principal.ToCaller();
                var u = await db.Users.AsNoTracking().Include(x => x.Department).Include(x => x.Location).FirstAsync(x => x.Id == caller.Id, ct);
                var perms = new List<string> { "tickets.submit", "tickets.view.own", "tickets.reply", "attachments.upload" };
                if (caller.IsStaff) perms.AddRange(["tickets.view.all", "tickets.assign", "tickets.update", "tickets.internal-notes", "assets.view", "assets.edit"]);
                if (caller.IsAdmin) perms.AddRange(["users.manage", "reference-data.manage", "sla.manage", "audit.view", "reports.view", "settings.manage"]);
                return new MeDto(u.Id, u.Email, u.DisplayName, caller.Role.ToString(), TicketWorkflow.Label(caller.Role),
                    u.DepartmentId, u.Department?.Name, u.LocationId, u.Location?.Name, u.JobTitle, u.Phone,
                    principal.FindFirstValue(HelpDeskClaims.AuthMode) ?? AuthModes.EntraId, [.. perms]);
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
                var impacts = new List<OptionItem>
                {
                    new(nameof(BusinessImpact.ProductionOrShippingStopped), "Production or shipping is stopped", "P1Critical"),
                    new(nameof(BusinessImpact.SiteWideOutage), "Major outage affecting a whole site", "P1Critical"),
                    new(nameof(BusinessImpact.MultipleEmployeesAffected), "Several people or a whole area can't work normally", "P2High"),
                    new(nameof(BusinessImpact.SingleEmployeeAffected), "Only me (or one person) is affected", "P3Medium"),
                    new(nameof(BusinessImpact.GeneralRequest), "General request or question, not urgent", "P4Low"),
                };
                return new LookupsDto(categories, locations, departments, priorities, statuses, impacts);
            })
            .RequireAuthorization(Policies.Requester).WithTags("Account");

        app.MapGet("/api/lookups/technicians", (HelpDeskDbContext db, CancellationToken ct) =>
                db.Users.AsNoTracking()
                    .Where(u => u.IsActive && u.RoleId >= (int)AppRole.ITStaff)
                    .OrderBy(u => u.DisplayName).Select(u => new PersonRef(u.Id, u.DisplayName)).ToListAsync(ct))
            .RequireAuthorization(Policies.ITStaff).WithTags("Account");
    }
}
