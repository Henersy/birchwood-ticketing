using System.Security.Claims;
using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Infrastructure;
using Birchwood.HelpDesk.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace Birchwood.HelpDesk.Api.Endpoints;

public static class RateLimitPolicies
{
    public const string Writes = "writes";
    public const string Uploads = "uploads";
}

internal static class CallerExtensions
{
    public static Caller ToCaller(this ClaimsPrincipal user) =>
        new(user.GetUserId() ?? throw new InvalidOperationException("Authenticated user has no help desk id."), user.GetRole());
}

public static class TicketEndpoints
{
    public static void MapTicketEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/tickets").WithTags("Tickets").RequireAuthorization(Policies.Requester);

        g.MapGet("", (TicketService svc, ClaimsPrincipal user, [AsParameters] TicketQuery q, CancellationToken ct) =>
                svc.ListAsync(q, user.ToCaller(), ct))
            .WithSummary("List tickets. Requesters only ever see their own; IT sees all and can use every filter.");

        g.MapGet("/{number:int}", (int number, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.GetAsync(number, user.ToCaller(), ct))
            .WithSummary("Ticket detail with timeline. Internal notes are removed for requesters.");

        g.MapPost("", async (CreateTicketRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var t = await svc.CreateAsync(r, user.ToCaller(), ct);
                return Results.Created($"/api/tickets/{t.Number}", t);
            })
            .Validate<CreateTicketRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Submit a ticket. Priority is suggested from business impact; IT can change it.");

        g.MapPatch("/{number:int}", (int number, UpdateTicketRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.UpdateAsync(number, r, user.ToCaller(), ct))
            .Validate<UpdateTicketRequest>().RequireAuthorization(Policies.ITStaff).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: change status, priority, category, location, department, asset or resolution notes. Requires rowVersion.");

        g.MapPost("/{number:int}/assign", (int number, AssignRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.AssignAsync(number, r, user.ToCaller(), ct))
            .Validate<AssignRequest>().RequireAuthorization(Policies.ITStaff).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: assign, reassign or unassign (assigneeId null).");

        g.MapPost("/{number:int}/assign-to-me", (int number, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var caller = user.ToCaller();
                return svc.AssignAsync(number, new AssignRequest { AssigneeId = caller.Id }, caller, ct);
            })
            .RequireAuthorization(Policies.ITStaff).RequireRateLimiting(RateLimitPolicies.Writes);

        g.MapPost("/bulk-assign", async (BulkAssignRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                Results.Ok(new { updated = await svc.BulkAssignAsync(r, user.ToCaller(), ct) }))
            .Validate<BulkAssignRequest>().RequireAuthorization(Policies.ITStaff).RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("IT: assign up to 100 tickets at once. All or nothing.");

        g.MapPost("/{number:int}/comments", (int number, AddCommentRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.AddCommentAsync(number, r, user.ToCaller(), ct))
            .Validate<AddCommentRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Public reply, or (IT only) an internal note with isInternal = true.");

        g.MapPost("/{number:int}/reopen", (int number, ReopenRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.ReopenAsync(number, r, user.ToCaller(), ct))
            .Validate<ReopenRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Requester: reopen your own resolved ticket within the reopen window.");

        g.MapPost("/{number:int}/close", (int number, CloseRequest r, TicketService svc, ClaimsPrincipal user, CancellationToken ct) =>
                svc.CloseAsRequesterAsync(number, r, user.ToCaller(), ct))
            .Validate<CloseRequest>().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithSummary("Requester: close your own ticket. IT closes tickets by changing the status.");

        g.MapPost("/{number:int}/attachments", async (int number, IFormFile file, [FromForm] bool? isInternal,
                AttachmentService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var a = await svc.UploadAsync(number, file, isInternal ?? false, user.ToCaller(), ct);
                return Results.Created($"/api/attachments/{a.Id}", a);
            })
            .DisableAntiforgery() // API uses bearer tokens, not cookies, so cross-site form posts cannot authenticate.
            .RequireRateLimiting(RateLimitPolicies.Uploads)
            .WithSummary("Upload a screenshot or document (multipart field 'file').");

        app.MapGet("/api/attachments/{id:guid}", async (Guid id, AttachmentService svc, ClaimsPrincipal user, CancellationToken ct) =>
            {
                var d = await svc.GetForDownloadAsync(id, user.ToCaller(), ct);
                // Always a download (never rendered inline), so an uploaded file can't run in the app's origin.
                return Results.File(d.Path, d.ContentType, d.FileName);
            })
            .RequireAuthorization(Policies.Requester).WithTags("Tickets");

        app.MapGet("/api/dashboard", (TicketService svc, ClaimsPrincipal user, CancellationToken ct) => svc.DashboardAsync(user.ToCaller(), ct))
            .RequireAuthorization(Policies.ITStaff).WithTags("Dashboard")
            .WithSummary("IT dashboard counts, critical incidents and workload by technician.");
    }
}
