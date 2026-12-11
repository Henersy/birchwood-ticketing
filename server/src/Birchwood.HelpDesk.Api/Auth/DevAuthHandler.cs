using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Auth;

/// <summary>
/// DEVELOPMENT ONLY. Signs a request in as the fictional user named in the X-Dev-User header (an email address).
/// AuthSetup refuses to register this handler outside the Development/Testing environments.
/// It produces the same claims shape as Entra ID so the rest of the app behaves identically.
/// </summary>
public sealed class DevAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "DevAuth";
    public const string UserHeader = "X-Dev-User";
    public const string NameHeader = "X-Dev-Name";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var email = Request.Headers[UserHeader].ToString().Trim().ToLowerInvariant();
        // Browsers can't add custom headers to real-time connections, so the SignalR client passes the development user
        // the same way it passes an Entra ID token: "Authorization: Bearer" on negotiate, access_token on the WebSocket.
        // Only for the hub path.
        if (string.IsNullOrEmpty(email) && Request.Path.StartsWithSegments(Services.HelpDeskHub.Path))
        {
            var auth = Request.Headers.Authorization.ToString();
            email = (auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ? auth["Bearer ".Length..] : Request.Query["access_token"].ToString())
                .Trim().ToLowerInvariant();
        }
        if (string.IsNullOrEmpty(email)) return Task.FromResult(AuthenticateResult.NoResult());
        if (email.Length > 256 || !email.Contains('@', StringComparison.Ordinal))
            return Task.FromResult(AuthenticateResult.Fail("Invalid development user."));

        var name = Request.Headers[NameHeader].ToString().Trim();

        var identity = new ClaimsIdentity(
        [
            new Claim(UserProvisioning.ObjectIdClaim, DeterministicGuid(email).ToString()),
            new Claim("preferred_username", email),
            new Claim(HelpDeskClaims.AuthMode, AuthModes.Development),
        ], SchemeName);
        // Optional: lets a developer simulate a brand-new person's display name. Otherwise the stored name is kept.
        if (name.Length is > 0 and <= 150) identity.AddClaim(new Claim("name", name));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }

    private static Guid DeterministicGuid(string s) => new(SHA256.HashData(Encoding.UTF8.GetBytes("bw-dev:" + s)).AsSpan(0, 16));
}
