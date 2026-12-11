using System.Security.Claims;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Auth;

public sealed class RoleMappingOptions
{
    /// <summary>Entra security group object ids that grant a role, e.g. { "ITStaff": ["guid"], "Administrator": ["guid"] }.</summary>
    public Dictionary<string, string[]> GroupRoles { get; set; } = [];
    /// <summary>Entra app role values (the "roles" claim) that grant a role.</summary>
    public Dictionary<string, string[]> AppRoles { get; set; } = new()
    {
        [nameof(AppRole.ITStaff)] = ["HelpDesk.ITStaff"],
        [nameof(AppRole.Administrator)] = ["HelpDesk.Administrator"],
    };
    /// <summary>
    /// Entra object ids that are made Administrator when first seen. This replaces "first user becomes admin":
    /// the initial admin is chosen in configuration, not by whoever signs in first.
    /// </summary>
    public string[] BootstrapAdminObjectIds { get; set; } = [];
}

/// <summary>
/// Runs after authentication on every request: finds (or creates) the user's record, works out the effective role,
/// and adds our own claims. Also fills the audit context so every database change records who made it.
/// </summary>
public sealed partial class UserProvisioning(
    HelpDeskDbContext db, AuditContext audit, IOptions<RoleMappingOptions> roleOptions,
    TimeProvider clock, ILogger<UserProvisioning> log) : IClaimsTransformation
{
    public const string ObjectIdClaim = "http://schemas.microsoft.com/identity/claims/objectidentifier";
    private static readonly TimeSpan SignInWriteInterval = TimeSpan.FromMinutes(15);

    public async Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        if (principal.Identity?.IsAuthenticated != true || principal.HasClaim(c => c.Type == HelpDeskClaims.UserId))
            return principal;

        var oidText = principal.FindFirstValue(ObjectIdClaim) ?? principal.FindFirstValue("oid");
        var email = (principal.FindFirstValue("preferred_username") ?? principal.FindFirstValue(ClaimTypes.Email)
                     ?? principal.FindFirstValue("email") ?? principal.FindFirstValue(ClaimTypes.Upn) ?? "").Trim().ToLowerInvariant();
        var name = principal.FindFirstValue("name") ?? principal.FindFirstValue(ClaimTypes.Name);
        if (!Guid.TryParse(oidText, out var oid) || string.IsNullOrEmpty(email))
        {
            LogMissingClaims(log);
            return principal; // no bw_role claim => every policy denies
        }

        var user = await FindOrCreateUserAsync(oid, email, name is { Length: > 150 } ? name[..150] : name);
        var effective = EffectiveRole(user, principal, roleOptions.Value);

        audit.UserId = user.Id;
        audit.UserName = user.DisplayName;

        var identity = new ClaimsIdentity();
        identity.AddClaim(new Claim(HelpDeskClaims.UserId, user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        if (!user.IsActive) identity.AddClaim(new Claim(HelpDeskClaims.Inactive, "true"));
        foreach (var r in Enum.GetValues<AppRole>().Where(r => r <= effective))
            identity.AddClaim(new Claim(HelpDeskClaims.Role, r.ToString()));

        var result = principal.Clone();
        result.AddIdentity(identity);
        return result;
    }

    private async Task<User> FindOrCreateUserAsync(Guid oid, string email, string? name)
    {
        var now = clock.GetUtcNow();
        var bootstrapAdmin = roleOptions.Value.BootstrapAdminObjectIds.Any(id => Guid.TryParse(id, out var g) && g == oid);

        var user = await db.Users.FirstOrDefaultAsync(u => u.EntraObjectId == oid)
                   // An admin may have pre-created the person by email before their first sign-in: link the account once.
                   ?? await db.Users.FirstOrDefaultAsync(u => u.Email == email && u.EntraObjectId == null);

        audit.UserName = name ?? user?.DisplayName ?? email;
        if (user is null)
        {
            user = new User
            {
                EntraObjectId = oid, Email = email, DisplayName = name ?? email.Split('@')[0], CreatedAt = now, LastSignInAt = now,
                RoleId = (int)(bootstrapAdmin ? AppRole.Administrator : AppRole.Requester),
            };
            db.Users.Add(user);
            try
            {
                await db.SaveChangesAsync();
                db.AddAuditEvent("UserProvisioned", nameof(User), user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    new { user.Email, Role = ((AppRole)user.RoleId).ToString(), BootstrapAdmin = bootstrapAdmin });
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // Two first requests raced; the other one created the row.
                db.ChangeTracker.Clear();
                user = await db.Users.FirstAsync(u => u.EntraObjectId == oid);
            }
            return user;
        }

        var changed = false;
        if (user.EntraObjectId is null) { user.EntraObjectId = oid; changed = true; }
        if (bootstrapAdmin && user.RoleId < (int)AppRole.Administrator) { user.RoleId = (int)AppRole.Administrator; changed = true; }
        if (!string.IsNullOrWhiteSpace(name) && user.DisplayName != name) { user.DisplayName = name; changed = true; }
        if (user.LastSignInAt is null || now - user.LastSignInAt > SignInWriteInterval) { user.LastSignInAt = now; changed = true; }
        if (changed)
        {
            audit.UserId = user.Id;
            await db.SaveChangesAsync();
        }
        return user;
    }

    internal static AppRole EffectiveRole(User user, ClaimsPrincipal principal, RoleMappingOptions opts)
    {
        var role = (AppRole)user.RoleId;
        var groups = principal.FindAll("groups").Select(c => c.Value).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var appRoles = principal.FindAll("roles").Concat(principal.FindAll(ClaimTypes.Role)).Select(c => c.Value)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        foreach (var r in new[] { AppRole.ITStaff, AppRole.Administrator })
        {
            if (opts.GroupRoles.TryGetValue(r.ToString(), out var gids) && gids.Any(groups.Contains)) role = r > role ? r : role;
            if (opts.AppRoles.TryGetValue(r.ToString(), out var values) && values.Any(appRoles.Contains)) role = r > role ? r : role;
        }
        return role;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Signed-in token is missing an object id or email claim; access denied.")]
    private static partial void LogMissingClaims(ILogger logger);
}
