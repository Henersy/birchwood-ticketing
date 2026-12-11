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
    /// <summary>
    /// Combined (default): the higher of the role set in the app and the role Entra grants.
    /// Directory: only Entra groups/app roles grant IT Staff or Administrator, so removing someone from the group revokes access
    /// and the app's own role setting is ignored.
    /// </summary>
    public RoleSource RoleSource { get; set; } = RoleSource.Combined;
    /// <summary>
    /// Highest role an Administrator may grant inside the app (Combined mode). Set to ITStaff once Entra groups are in use,
    /// so Administrator rights can only come from the directory and a local change can never go beyond what Entra allows.
    /// </summary>
    public AppRole MaxLocalRole { get; set; } = AppRole.Administrator;
    /// <summary>Set from AzureAd:TenantId in Entra ID mode. Tokens from any other tenant are refused.</summary>
    internal Guid? RequiredTenantId { get; set; }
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
        var opts = roleOptions.Value;
        if (opts.RequiredTenantId is { } tenant)
        {
            var tidText = principal.FindFirstValue(TenantIdClaim) ?? principal.FindFirstValue("tid");
            if (!Guid.TryParse(tidText, out var tid) || tid != tenant)
            {
                LogWrongTenant(log);
                return principal;
            }
        }
        // A guest (B2B) account's email is chosen outside our tenant, so it must never be matched to a pre-created person by email.
        var isGuest = principal.HasClaim(c => c.Type is "idp" or IdentityProviderClaim);

        var directoryRole = DirectoryRole(principal, opts);
        var user = await FindOrCreateUserAsync(oid, email, name is { Length: > 150 } ? name[..150] : name, directoryRole, allowEmailLink: !isGuest);
        if (user is null) return principal; // denied: see FindOrCreateUserAsync
        var effective = EffectiveRole(user, directoryRole, opts);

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

    private async Task<User?> FindOrCreateUserAsync(Guid oid, string email, string? name, AppRole? directoryRole, bool allowEmailLink)
    {
        var now = clock.GetUtcNow();
        var bootstrapAdmin = roleOptions.Value.BootstrapAdminObjectIds.Any(id => Guid.TryParse(id, out var g) && g == oid);

        var user = await db.Users.FirstOrDefaultAsync(u => u.EntraObjectId == oid);
        // An admin may have pre-created the person by email before their first sign-in: link the account once (members only).
        if (user is null && allowEmailLink)
            user = await db.Users.FirstOrDefaultAsync(u => u.Email == email && u.EntraObjectId == null);

        audit.UserName = name ?? user?.DisplayName ?? email;
        // A parallel first request may have just linked this same person: look again by object id before calling it a conflict.
        if (user is null && await db.Users.AnyAsync(u => u.Email == email))
            user = await db.Users.FirstOrDefaultAsync(u => u.EntraObjectId == oid);
        if (user is null && await db.Users.AnyAsync(u => u.Email == email))
        {
            // The email belongs to a different account (another Entra object, or a guest using a member's address).
            // Never merge identities automatically: deny, and leave a record for an Administrator to resolve.
            db.AddAuditEvent("SignInDenied", nameof(User), null, new { Email = email, Reason = "Email already belongs to a different account" });
            await db.SaveChangesAsync();
            LogEmailConflict(log);
            return null;
        }
        if (user is null)
        {
            user = new User
            {
                EntraObjectId = oid, Email = email, DisplayName = name ?? email.Split('@')[0], CreatedAt = now, LastSignInAt = now,
                RoleId = (int)(bootstrapAdmin ? AppRole.Administrator : AppRole.Requester), DirectoryRole = directoryRole,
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
                user = await db.Users.FirstOrDefaultAsync(u => u.EntraObjectId == oid); // null (deny) if the clash was on email instead
            }
            return user;
        }

        var changed = false;
        if (user.EntraObjectId is null)
        {
            user.EntraObjectId = oid;
            changed = true;
            // Bootstrap applies once, when the account is first linked. After that an Administrator can demote them and it sticks.
            if (bootstrapAdmin && user.RoleId < (int)AppRole.Administrator) user.RoleId = (int)AppRole.Administrator;
        }
        if (user.DirectoryRole != directoryRole) { user.DirectoryRole = directoryRole; changed = true; }
        if (!string.IsNullOrWhiteSpace(name) && user.DisplayName != name) { user.DisplayName = name; changed = true; }
        if (user.LastSignInAt is null || now - user.LastSignInAt > SignInWriteInterval) { user.LastSignInAt = now; changed = true; }
        if (changed)
        {
            audit.UserId = user.Id;
            await db.SaveChangesAsync();
        }
        return user;
    }

    /// <summary>The highest role Entra ID grants through a mapped security group or app role, or null if none.</summary>
    internal static AppRole? DirectoryRole(ClaimsPrincipal principal, RoleMappingOptions opts)
    {
        var groups = principal.FindAll("groups").Select(c => c.Value).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var appRoles = principal.FindAll("roles").Concat(principal.FindAll(ClaimTypes.Role)).Select(c => c.Value)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        AppRole? role = null;
        foreach (var r in new[] { AppRole.ITStaff, AppRole.Administrator })
        {
            var byGroup = opts.GroupRoles.TryGetValue(r.ToString(), out var gids) && gids.Any(g => !string.IsNullOrWhiteSpace(g) && groups.Contains(g));
            var byAppRole = opts.AppRoles.TryGetValue(r.ToString(), out var values) && values.Any(v => !string.IsNullOrWhiteSpace(v) && appRoles.Contains(v));
            if (byGroup || byAppRole) role = r;
        }
        return role;
    }

    internal static AppRole EffectiveRole(User user, ClaimsPrincipal principal, RoleMappingOptions opts) =>
        EffectiveRole(user, DirectoryRole(principal, opts), opts);

    /// <summary>Effective role: see <see cref="RoleMappingOptions.RoleSource"/>. Never lower than Requester.</summary>
    internal static AppRole EffectiveRole(User user, AppRole? directoryRole, RoleMappingOptions opts)
    {
        var app = opts.RoleSource == RoleSource.Directory ? AppRole.Requester : LocalRole(user, opts);
        return directoryRole is { } d && d > app ? d : app;
    }

    /// <summary>The in-app role, capped at <see cref="RoleMappingOptions.MaxLocalRole"/>.</summary>
    internal static AppRole LocalRole(User user, RoleMappingOptions opts) =>
        (AppRole)Math.Min(user.RoleId, (int)opts.MaxLocalRole);

    /// <summary>
    /// People who are effectively IT Staff or Administrators, as a database query. Uses exactly the same rules as
    /// <see cref="EffectiveRole(User, AppRole?, RoleMappingOptions)"/> (the directory role is the one seen at the last sign-in),
    /// so a role set in the app can't make someone assignable when Entra manages roles.
    /// </summary>
    public static IQueryable<User> WhereStaff(IQueryable<User> users, RoleMappingOptions opts, AppRole minimum = AppRole.ITStaff)
    {
        var localCountsFrom = opts.RoleSource == RoleSource.Directory || opts.MaxLocalRole < minimum ? int.MaxValue : (int)minimum;
        return users.Where(u => u.RoleId >= localCountsFrom || u.DirectoryRole >= minimum);
    }

    public const string TenantIdClaim = "http://schemas.microsoft.com/identity/claims/tenantid";
    public const string IdentityProviderClaim = "http://schemas.microsoft.com/identity/claims/identityprovider";

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sign-in denied: the email address belongs to a different account.")]
    private static partial void LogEmailConflict(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Signed-in token is from a tenant other than the configured one; access denied.")]
    private static partial void LogWrongTenant(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Signed-in token is missing an object id or email claim; access denied.")]
    private static partial void LogMissingClaims(ILogger logger);
}
