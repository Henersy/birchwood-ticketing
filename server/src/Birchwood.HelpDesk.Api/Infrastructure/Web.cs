using System.ComponentModel.DataAnnotations;
using System.Text;
using Birchwood.HelpDesk.Api.Data;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Infrastructure;

/// <summary>An expected business error that becomes a ProblemDetails response (400/403/404/409).</summary>
public sealed class AppProblemException(int status, string title, string? detail = null) : Exception(title)
{
    public int Status { get; } = status;
    public string Title { get; } = title;
    public string? Detail { get; } = detail;

    public static AppProblemException NotFound(string what) => new(StatusCodes.Status404NotFound, $"{what} not found.");
    public static AppProblemException Forbidden(string detail) => new(StatusCodes.Status403Forbidden, "Not allowed.", detail);
    public static AppProblemException BadRequest(string detail) => new(StatusCodes.Status400BadRequest, "Invalid request.", detail);
    public static AppProblemException Conflict(string detail) => new(StatusCodes.Status409Conflict, "Conflict.", detail);
}

public static class TextInput
{
    /// <summary>
    /// Normalizes user text: trims, unifies line endings and removes control/format characters (except newline and tab)
    /// that can hide content or break logs/CSV. Text is always stored as plain text and HTML-encoded when displayed.
    /// </summary>
    public static string? Clean(string? value, int maxLength)
    {
        if (value is null) return null;
        var sb = new StringBuilder(value.Length);
        foreach (var ch in value.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n'))
        {
            if (ch is '\n' or '\t') { sb.Append(ch); continue; }
            var cat = char.GetUnicodeCategory(ch);
            if (char.IsControl(ch) || cat == System.Globalization.UnicodeCategory.Format) continue;
            sb.Append(ch);
        }
        var s = sb.ToString().Trim();
        if (s.Length > maxLength) s = s[..maxLength];
        return s.Length == 0 ? null : s;
    }

    public static string Required(string? value, int maxLength, string field) =>
        Clean(value, maxLength) ?? throw AppProblemException.BadRequest($"{field} is required.");
}

/// <summary>Validates [DataAnnotations] on a request body before the endpoint runs.</summary>
public sealed class ValidationFilter<T> : IEndpointFilter where T : class
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var body = context.Arguments.OfType<T>().FirstOrDefault();
        if (body is null) return Results.Problem(statusCode: 400, title: "Request body is required.");
        var results = new List<ValidationResult>();
        if (!Validator.TryValidateObject(body, new ValidationContext(body), results, validateAllProperties: true))
        {
            var errors = results
                .SelectMany(r => (r.MemberNames.Any() ? r.MemberNames : [""]).Select(m => (m, r.ErrorMessage ?? "Invalid value.")))
                .GroupBy(x => x.m).ToDictionary(g => g.Key, g => g.Select(x => x.Item2).ToArray());
            return Results.ValidationProblem(errors);
        }
        return await next(context);
    }
}

public static class ValidationExtensions
{
    public static RouteHandlerBuilder Validate<T>(this RouteHandlerBuilder b) where T : class =>
        b.AddEndpointFilter<ValidationFilter<T>>().ProducesValidationProblem();
}

public static class WebSetup
{
    /// <summary>Turns known exceptions into ProblemDetails. Unexpected errors never expose stack traces outside Development.</summary>
    public static void UseHelpDeskErrorHandling(this WebApplication app)
    {
        app.UseExceptionHandler(errorApp => errorApp.Run(async ctx =>
        {
            var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
            var problem = ex switch
            {
                AppProblemException p => new ProblemDetails { Status = p.Status, Title = p.Title, Detail = p.Detail },
                DbUpdateConcurrencyException => new ProblemDetails
                {
                    Status = 409, Title = "This ticket was changed by someone else.",
                    Detail = "Reload the ticket to see the latest changes, then try again.",
                },
                BadHttpRequestException b => new ProblemDetails { Status = b.StatusCode, Title = "Invalid request." },
                _ => new ProblemDetails
                {
                    Status = 500, Title = "Something went wrong.",
                    Detail = app.Environment.IsDevelopment() ? ex?.ToString() : "The error was logged. Reference: " + ctx.TraceIdentifier,
                },
            };
            problem.Extensions["traceId"] = ctx.TraceIdentifier;
            ctx.Response.StatusCode = problem.Status ?? 500;
            await ctx.Response.WriteAsJsonAsync(problem, (System.Text.Json.JsonSerializerOptions?)null, "application/problem+json");
        }));
    }

    /// <summary>The page Microsoft sign-in returns to inside a hidden frame when renewing tokens. It must be frameable by this site only.</summary>
    public const string AuthRedirectPage = "/auth-redirect.html";

    /// <summary>
    /// Security headers for every response. API responses (JSON or downloads) get a CSP that allows nothing.
    /// The web app's pages get a CSP that allows only this site's own scripts and styles, plus Microsoft sign-in.
    /// </summary>
    public static void UseSecurityHeaders(this WebApplication app, string? signInOrigin) => app.Use(async (ctx, next) =>
    {
        var h = ctx.Response.Headers;
        var path = ctx.Request.Path;
        h.XContentTypeOptions = "nosniff";
        h["Referrer-Policy"] = "no-referrer";
        h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
        var isAuthFrame = path.Equals(AuthRedirectPage, StringComparison.OrdinalIgnoreCase);
        h.XFrameOptions = isAuthFrame ? "SAMEORIGIN" : "DENY";
        // MSAL's redirect sign-in works with same-origin COOP; popups are not used.
        h["Cross-Origin-Opener-Policy"] = "same-origin";

        if (path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase) || path.StartsWithSegments("/health", StringComparison.OrdinalIgnoreCase)
            || path.StartsWithSegments("/openapi", StringComparison.OrdinalIgnoreCase))
        {
            h.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
            h.CacheControl = "no-store";
        }
        else if (!path.StartsWithSegments("/swagger", StringComparison.OrdinalIgnoreCase))
        {
            var login = signInOrigin is null ? "" : " " + signInOrigin;
            // Real-time updates use a WebSocket to this same site. Older Safari doesn't treat 'self' as covering wss://, so name it.
            var socket = ctx.Request.Host.HasValue ? $" {(ctx.Request.IsHttps ? "wss" : "ws")}://{ctx.Request.Host.Value}" : "";
            h.ContentSecurityPolicy =
                "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; " +
                $"connect-src 'self'{socket}{login}; frame-src 'self'{login}; object-src 'none'; base-uri 'self'; form-action 'self'{login}; " +
                $"frame-ancestors {(isAuthFrame ? "'self'" : "'none'")}";
        }
        await next();
    });

    /// <summary>Records the caller's IP and a correlation id so audit entries can be traced back to a request.</summary>
    public static void UseAuditContext(this WebApplication app) => app.Use(async (ctx, next) =>
    {
        var audit = ctx.RequestServices.GetRequiredService<AuditContext>();
        audit.IpAddress = ctx.Connection.RemoteIpAddress?.ToString();
        audit.CorrelationId = ctx.TraceIdentifier;
        await next();
    });
}
