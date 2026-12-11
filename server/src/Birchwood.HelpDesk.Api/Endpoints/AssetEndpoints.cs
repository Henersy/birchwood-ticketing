using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Birchwood.HelpDesk.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Endpoints;

/// <summary>IT asset register. Records only: nothing here changes devices or directory accounts.</summary>
public static class AssetEndpoints
{
    public static void MapAssetEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/assets").WithTags("Assets").RequireAuthorization(Policies.ITStaff);

        g.MapGet("", async (HelpDeskDbContext db, TimeProvider clock, IOptions<HelpDeskOptions> opts,
            string? q, int? locationId, AssetStatus? status, int page = 1, int pageSize = 50, CancellationToken ct = default) =>
        {
            var assets = db.Assets.AsNoTracking();
            var search = TextInput.Clean(q, 100);
            if (search is not null)
                assets = assets.Where(a => a.ComputerName.Contains(search) || a.AssetTag.Contains(search)
                                           || (a.SerialNumber != null && a.SerialNumber.Contains(search))
                                           || (a.AssignedUser != null && a.AssignedUser.DisplayName.Contains(search)));
            if (locationId is { } l) assets = assets.Where(a => a.LocationId == l);
            if (status is { } s) assets = assets.Where(a => a.Status == s);
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
            var total = await assets.CountAsync(ct);
            var items = await Includes(assets).OrderBy(a => a.ComputerName).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
            var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
            return new PagedResult<AssetDto>(items.Select(a => ToDto(a, today, opts.Value.AssetRefreshYears)).ToList(), page, pageSize, total);
        });

        g.MapGet("/{id:int}", async (int id, HelpDeskDbContext db, TimeProvider clock, IOptions<HelpDeskOptions> opts, CancellationToken ct) =>
        {
            var a = await Includes(db.Assets.AsNoTracking()).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Asset");
            var now = clock.GetUtcNow();
            var tickets = await db.Tickets.AsNoTracking()
                .Include(t => t.Category).Include(t => t.Location).Include(t => t.Department).Include(t => t.Requester).Include(t => t.Assignee)
                .Where(t => t.AssetId == a.Id || t.ComputerNameOrAssetTag == a.AssetTag || t.ComputerNameOrAssetTag == a.ComputerName)
                .OrderByDescending(t => t.CreatedAt).Take(50).ToListAsync(ct);
            return new AssetDetailDto(ToDto(a, DateOnly.FromDateTime(now.UtcDateTime), opts.Value.AssetRefreshYears),
                tickets.Select(t => TicketService.ToSummary(t, now, new Caller(0, AppRole.ITStaff))).ToList());
        }).WithSummary("Asset with its associated tickets.");

        g.MapPost("", async (AssetRequest r, HelpDeskDbContext db, TimeProvider clock, IOptions<HelpDeskOptions> opts, CancellationToken ct) =>
        {
            var a = new Asset { ComputerName = "", AssetTag = "" };
            await ApplyAsync(db, a, r, ct);
            a.CreatedAt = a.UpdatedAt = clock.GetUtcNow();
            db.Assets.Add(a);
            await db.SaveChangesAsync(ct);
            var saved = await Includes(db.Assets.AsNoTracking()).FirstAsync(x => x.Id == a.Id, ct);
            return Results.Created($"/api/assets/{a.Id}", ToDto(saved, DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime), opts.Value.AssetRefreshYears));
        }).Validate<AssetRequest>().RequireRateLimiting(RateLimitPolicies.Writes);

        g.MapPut("/{id:int}", async (int id, AssetRequest r, HelpDeskDbContext db, TimeProvider clock, IOptions<HelpDeskOptions> opts, CancellationToken ct) =>
        {
            var a = await db.Assets.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw AppProblemException.NotFound("Asset");
            await ApplyAsync(db, a, r, ct);
            a.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
            var saved = await Includes(db.Assets.AsNoTracking()).FirstAsync(x => x.Id == a.Id, ct);
            return ToDto(saved, DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime), opts.Value.AssetRefreshYears);
        }).Validate<AssetRequest>().RequireRateLimiting(RateLimitPolicies.Writes);
    }

    private static async Task ApplyAsync(HelpDeskDbContext db, Asset a, AssetRequest r, CancellationToken ct)
    {
        var tag = TextInput.Required(r.AssetTag, 50, "Asset tag");
        if (await db.Assets.AnyAsync(x => x.AssetTag == tag && x.Id != a.Id, ct)) throw AppProblemException.Conflict($"Asset tag {tag} is already used.");
        if (r.AssignedUserId is { } u && !await db.Users.AnyAsync(x => x.Id == u, ct)) throw AppProblemException.BadRequest("Assigned user is not valid.");
        if (r.LocationId is { } l && !await db.Locations.AnyAsync(x => x.Id == l, ct)) throw AppProblemException.BadRequest("Location is not valid.");
        if (r.DepartmentId is { } d && !await db.Departments.AnyAsync(x => x.Id == d, ct)) throw AppProblemException.BadRequest("Department is not valid.");
        a.AssetTag = tag;
        a.ComputerName = TextInput.Required(r.ComputerName, 64, "Computer name");
        a.SerialNumber = TextInput.Clean(r.SerialNumber, 100);
        a.Manufacturer = TextInput.Clean(r.Manufacturer, 100);
        a.Model = TextInput.Clean(r.Model, 100);
        a.AssignedUserId = r.AssignedUserId;
        a.LocationId = r.LocationId;
        a.DepartmentId = r.DepartmentId;
        a.OperatingSystem = TextInput.Clean(r.OperatingSystem, 100);
        a.WarrantyExpiresOn = r.WarrantyExpiresOn;
        a.DeployedOn = r.DeployedOn;
        a.Status = r.Status;
        a.Notes = TextInput.Clean(r.Notes, 2000);
    }

    private static IQueryable<Asset> Includes(IQueryable<Asset> q) =>
        q.Include(a => a.AssignedUser).Include(a => a.Location).Include(a => a.Department);

    private static AssetDto ToDto(Asset a, DateOnly today, int refreshYears) => new(
        a.Id, a.ComputerName, a.AssetTag, a.SerialNumber, a.Manufacturer, a.Model,
        a.AssignedUser is null ? null : new PersonRef(a.AssignedUser.Id, a.AssignedUser.DisplayName),
        a.LocationId, a.Location?.Name, a.DepartmentId, a.Department?.Name, a.OperatingSystem,
        a.WarrantyExpiresOn, a.WarrantyExpiresOn is { } w && w < today, a.DeployedOn,
        a.DeployedOn is { } d && d.AddYears(refreshYears) <= today, a.Status, a.Notes, a.UpdatedAt);
}
