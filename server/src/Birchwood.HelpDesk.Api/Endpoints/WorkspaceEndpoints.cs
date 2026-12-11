using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Endpoints;

/// <summary>Endpoints the web front end needs: sign-in configuration, the user's profile and technicians' saved views.</summary>
public static class WorkspaceEndpoints
{
    /// <summary>Query keys a saved view may contain. Anything else is refused, so a saved view can't smuggle other parameters.</summary>
    private static readonly HashSet<string> SavedViewKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "view", "status", "priority", "assignee", "categoryId", "locationId", "departmentId", "createdFrom", "createdTo", "q", "sort", "dir", "pageSize",
        "tag", "incident", "requesterId", "assetId", "watching", "favorites", "approval", "sla", "updatedFrom", "updatedTo", "resolvedFrom",
        "resolvedTo", "productionLine", "requestTypeId", "parent",
    };
    private const int MaxSavedViewsPerUser = 25;

    public static void MapWorkspaceEndpoints(this IEndpointRouteBuilder app, string authMode, IWebHostEnvironment env, IConfiguration config)
    {
        // Needed before sign-in, so anonymous. Contains identifiers only (no secrets).
        app.MapGet("/api/client-config", () =>
        {
            EntraClientConfig? entra = null;
            if (authMode == AuthModes.EntraId)
            {
                var tenant = config["AzureAd:TenantId"]!;
                var instance = (config["AzureAd:Instance"] ?? "https://login.microsoftonline.com/").TrimEnd('/');
                var spaClientId = config["Spa:ClientId"];
                var scope = config["Spa:ApiScope"];
                if (!string.IsNullOrWhiteSpace(spaClientId) && !string.IsNullOrWhiteSpace(scope))
                    entra = new EntraClientConfig(tenant, spaClientId, scope, $"{instance}/{tenant}");
            }
            return new ClientConfigDto(authMode, env.EnvironmentName, entra);
        }).AllowAnonymous().WithTags("Account").WithSummary("Sign-in settings for the web app (no secrets).");

        if (authMode == AuthModes.Development)
        {
            // Only exists when development sign-in is on, which AuthSetup refuses outside Development/Testing.
            app.MapGet("/api/dev/accounts", async (HelpDeskDbContext db, CancellationToken ct) =>
                    (await db.Users.AsNoTracking().Include(u => u.Department).Where(u => u.IsActive)
                        .OrderByDescending(u => u.RoleId).ThenBy(u => u.DisplayName).ToListAsync(ct))
                    .Select(u => new DevAccountDto(u.Email, u.DisplayName, ((AppRole)u.RoleId).ToString(), TicketWorkflow.Label((AppRole)u.RoleId), u.Department?.Name))
                    .ToList())
                .AllowAnonymous().WithTags("Development")
                .WithSummary("DEVELOPMENT ONLY: fictional accounts for the sign-in picker.");
        }

        app.MapPut("/api/me", async (UpdateProfileRequest r, ClaimsPrincipal principal, HelpDeskDbContext db, CancellationToken ct) =>
            {
                var id = principal.ToCaller().Id;
                var u = await db.Users.FirstAsync(x => x.Id == id, ct);
                if (r.Phone is not null) u.Phone = TextInput.Clean(r.Phone, 50);
                if (r.DepartmentId is { } d)
                {
                    if (d != 0 && !await db.Departments.AnyAsync(x => x.Id == d && x.IsActive, ct)) throw AppProblemException.BadRequest("Department is not valid.");
                    u.DepartmentId = d == 0 ? null : d;
                }
                if (r.LocationId is { } l)
                {
                    if (l != 0 && !await db.Locations.AnyAsync(x => x.Id == l && x.IsActive, ct)) throw AppProblemException.BadRequest("Location is not valid.");
                    u.LocationId = l == 0 ? null : l;
                }
                await db.SaveChangesAsync(ct);
                return Results.NoContent();
            })
            .Validate<UpdateProfileRequest>().RequireAuthorization(Policies.Requester).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithTags("Account").WithSummary("Update your own phone number, usual location and department (used to pre-fill tickets).");

        var views = app.MapGroup("/api/saved-views").WithTags("Saved views").RequireAuthorization(Policies.ITStaff);

        views.MapGet("", async (ClaimsPrincipal principal, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var id = principal.ToCaller().Id;
            // Your own views plus the team views anyone in IT has shared.
            return await db.SavedViews.AsNoTracking().Where(v => v.OwnerId == id || v.IsShared)
                .OrderBy(v => v.IsShared).ThenBy(v => v.Name)
                .Select(v => new SavedViewV2Dto(v.Id, v.Name, v.Query, v.IsShared, v.OwnerId == id, v.Owner!.DisplayName, v.CreatedAt)).ToListAsync(ct);
        });

        views.MapPost("", async (SavedViewRequest r, ClaimsPrincipal principal, HelpDeskDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var id = principal.ToCaller().Id;
            var name = TextInput.Required(r.Name, 80, "Name");
            var query = NormalizeQuery(r.Query);
            if (await db.SavedViews.CountAsync(v => v.OwnerId == id, ct) >= MaxSavedViewsPerUser)
                throw AppProblemException.BadRequest($"You can keep up to {MaxSavedViewsPerUser} saved views. Delete one first.");
            if (await db.SavedViews.AnyAsync(v => v.OwnerId == id && v.Name == name, ct))
                throw AppProblemException.Conflict($"You already have a view called \"{name}\".");
            var v = new SavedView { OwnerId = id, Name = name, Query = query, IsShared = r.IsShared, CreatedAt = clock.GetUtcNow() };
            db.SavedViews.Add(v);
            await db.SaveChangesAsync(ct);
            var owner = await db.Users.Where(u => u.Id == id).Select(u => u.DisplayName).FirstAsync(ct);
            return Results.Created($"/api/saved-views/{v.Id}", new SavedViewV2Dto(v.Id, v.Name, v.Query, v.IsShared, true, owner, v.CreatedAt));
        }).Validate<SavedViewRequest>().RequireRateLimiting(RateLimitPolicies.Writes);

        views.MapDelete("/{id:int}", async (int id, ClaimsPrincipal principal, HelpDeskDbContext db, CancellationToken ct) =>
        {
            var caller = principal.ToCaller();
            var me = caller.Id;
            // Your own views; Administrators can also remove a shared team view. Anything else looks exactly like a missing view.
            var isAdmin = caller.Role == AppRole.Administrator;
            var deleted = await db.SavedViews.Where(v => v.Id == id && (v.OwnerId == me || (isAdmin && v.IsShared))).ExecuteDeleteAsync(ct);
            return deleted == 0 ? throw AppProblemException.NotFound("Saved view") : Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicies.Writes);
    }

    /// <summary>Re-encodes the query from parsed values, keeping only allowed keys (and refusing anything else).</summary>
    internal static string NormalizeQuery(string raw)
    {
        var parsed = QueryHelpers.ParseQuery(raw.TrimStart('?'));
        var bad = parsed.Keys.Where(k => !SavedViewKeys.Contains(k)).ToList();
        if (bad.Count > 0) throw AppProblemException.BadRequest("A saved view can't contain: " + string.Join(", ", bad));
        var parts = parsed.OrderBy(p => p.Key, StringComparer.Ordinal)
            .SelectMany(p => p.Value.Select(v => Uri.EscapeDataString(p.Key) + "=" + Uri.EscapeDataString(TextInput.Clean(v, 200) ?? "")));
        var query = string.Join("&", parts);
        if (query.Length > 1000) throw AppProblemException.BadRequest("That view has too many filters to save.");
        return query;
    }
}
