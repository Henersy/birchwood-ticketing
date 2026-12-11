using System.Security.Claims;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Identity.Web;

namespace Birchwood.HelpDesk.Api.Auth;

public static class Policies
{
    public const string Requester = "Requester";
    public const string ITStaff = "ITStaff";
    public const string Administrator = "Administrator";
}

public static class HelpDeskClaims
{
    /// <summary>Our database user id, added after the user is provisioned.</summary>
    public const string UserId = "bw_uid";
    /// <summary>Effective application role(s). A separate claim type so token roles can never be confused with ours.</summary>
    public const string Role = "bw_role";
    public const string Inactive = "bw_inactive";
    public const string AuthMode = "bw_auth_mode";
}

public static class AuthModes
{
    public const string EntraId = "EntraId";
    public const string Development = "Development";
}

public static class AuthSetup
{
    /// <summary>
    /// Chooses the authentication mode. Production must use Entra ID: development sign-in throws at startup
    /// unless the environment is Development/Testing AND it is explicitly enabled.
    /// </summary>
    public static string AddHelpDeskAuthentication(this WebApplicationBuilder builder)
    {
        var config = builder.Configuration;
        var env = builder.Environment;
        var mode = config["Authentication:Mode"] ?? AuthModes.EntraId;

        if (mode == AuthModes.Development)
        {
            if (!(env.IsDevelopment() || env.IsEnvironment("Testing")))
                throw new InvalidOperationException(
                    $"Development sign-in is not allowed in the '{env.EnvironmentName}' environment. Set Authentication:Mode to EntraId.");
            if (!config.GetValue<bool>("Authentication:Development:Enabled"))
                throw new InvalidOperationException("Authentication:Mode is Development but Authentication:Development:Enabled is not true.");

            builder.Services.AddAuthentication(DevAuthHandler.SchemeName)
                .AddScheme<AuthenticationSchemeOptions, DevAuthHandler>(DevAuthHandler.SchemeName, _ => { });
        }
        else if (mode == AuthModes.EntraId)
        {
            var azure = config.GetSection("AzureAd");
            if (string.IsNullOrWhiteSpace(azure["TenantId"]) || string.IsNullOrWhiteSpace(azure["ClientId"]))
                throw new InvalidOperationException(
                    "Entra ID sign-in is selected but AzureAd:TenantId / AzureAd:ClientId are not configured. See docs/deployment/entra-id-app-registration.md.");
            // "common", "organizations" or "consumers" would accept accounts from ANY Microsoft tenant. Only the company's own tenant id is allowed.
            if (!Guid.TryParse(azure["TenantId"], out var tenantId))
                throw new InvalidOperationException(
                    "AzureAd:TenantId must be the company's Directory (tenant) ID, a GUID. Multi-tenant values such as 'common' or 'organizations' are not allowed.");
            if (!Guid.TryParse(azure["ClientId"], out _))
                throw new InvalidOperationException("AzureAd:ClientId must be the API app registration's Application (client) ID, a GUID.");
            builder.Services.PostConfigure<RoleMappingOptions>(o => o.RequiredTenantId = tenantId);
            builder.Services.AddAuthentication(Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerDefaults.AuthenticationScheme)
                .AddMicrosoftIdentityWebApi(azure);
            // Browsers can't set headers on a WebSocket, so the real-time hub (and only the hub) accepts the token in the query string.
            builder.Services.PostConfigure<Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerOptions>(
                Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerDefaults.AuthenticationScheme, o =>
                {
                    var previous = o.Events.OnMessageReceived;
                    o.Events.OnMessageReceived = async ctx =>
                    {
                        if (previous is not null) await previous(ctx);
                        if (string.IsNullOrEmpty(ctx.Token) && ctx.HttpContext.Request.Path.StartsWithSegments(Services.HelpDeskHub.Path, StringComparison.OrdinalIgnoreCase)
                            && ctx.Request.Query["access_token"] is { Count: 1 } token)
                            ctx.Token = token[0];
                    };
                });
        }
        else
        {
            throw new InvalidOperationException($"Unknown Authentication:Mode '{mode}'. Use EntraId or Development.");
        }

        builder.Services.AddScoped<IClaimsTransformation, UserProvisioning>();
        builder.Services.AddAuthorizationBuilder()
            // Everything requires a signed-in, active user unless an endpoint explicitly allows anonymous access.
            .SetFallbackPolicy(ActiveUser(AppRole.Requester))
            .AddPolicy(Policies.Requester, ActiveUser(AppRole.Requester))
            .AddPolicy(Policies.ITStaff, ActiveUser(AppRole.ITStaff))
            .AddPolicy(Policies.Administrator, ActiveUser(AppRole.Administrator));
        return mode;
    }

    private static AuthorizationPolicy ActiveUser(AppRole minimum) => new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .RequireAssertion(ctx => !ctx.User.HasClaim(c => c.Type == HelpDeskClaims.Inactive)
                                 && ctx.User.HasClaim(HelpDeskClaims.Role, minimum.ToString()))
        .Build();

    public static int? GetUserId(this ClaimsPrincipal p) =>
        int.TryParse(p.FindFirstValue(HelpDeskClaims.UserId), out var id) ? id : null;

    public static AppRole GetRole(this ClaimsPrincipal p) =>
        p.FindAll(HelpDeskClaims.Role).Select(c => Enum.Parse<AppRole>(c.Value)).Aggregate((AppRole)0, (a, b) => b > a ? b : a);
}
