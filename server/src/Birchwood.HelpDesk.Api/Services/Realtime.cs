using Birchwood.HelpDesk.Api.Auth;
using Birchwood.HelpDesk.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Real-time change signals. Messages carry only a ticket or incident number, never ticket content:
/// the browser then reloads through the normal REST API, which applies every permission check.
/// Groups: "staff" (IT), "user:{id}" (one person), "ticket:{number}" (people allowed to see that ticket's public changes).
/// </summary>
[Authorize(Policy = Policies.Requester)]
public sealed class HelpDeskHub(HelpDeskDbContext db) : Hub
{
    public const string Path = "/hubs/helpdesk";

    public override async Task OnConnectedAsync()
    {
        var user = Context.User!;
        if (user.GetUserId() is { } id) await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(id));
        if (user.GetRole() >= Domain.AppRole.ITStaff) await Groups.AddToGroupAsync(Context.ConnectionId, StaffGroup);
        await base.OnConnectedAsync();
    }

    /// <summary>Subscribe to one ticket's public changes. Only its requester or IT may; anyone else gets false (no hint whether it exists).</summary>
    public async Task<bool> WatchTicket(int number)
    {
        var user = Context.User!;
        var id = user.GetUserId();
        var allowed = user.GetRole() >= Domain.AppRole.ITStaff
            ? await db.Tickets.AnyAsync(t => t.Number == number)
            : await db.Tickets.AnyAsync(t => t.Number == number && t.RequesterId == id);
        if (allowed) await Groups.AddToGroupAsync(Context.ConnectionId, TicketGroup(number));
        return allowed;
    }

    public Task UnwatchTicket(int number) => Groups.RemoveFromGroupAsync(Context.ConnectionId, TicketGroup(number));

    public const string StaffGroup = "staff";
    public static string UserGroup(int id) => $"user:{id}";
    public static string TicketGroup(int number) => $"ticket:{number}";
}

/// <summary>
/// Collects change signals during a request and sends them only after the request succeeded (so nobody is told about
/// a change that was rolled back). Background jobs call <see cref="FlushAsync"/> themselves.
/// </summary>
public sealed class RealtimeNotifier(IHubContext<HelpDeskHub> hub)
{
    private readonly List<(string Group, string Method, object Payload)> _pending = [];

    /// <summary>A ticket changed. Internal changes go to IT only; public ones also to the requester and the ticket's subscribers.</summary>
    public void TicketChanged(int number, int requesterId, bool isPublic)
    {
        Queue(HelpDeskHub.StaffGroup, "ticketChanged", new { number });
        if (!isPublic) return;
        Queue(HelpDeskHub.TicketGroup(number), "ticketChanged", new { number });
        Queue(HelpDeskHub.UserGroup(requesterId), "myTicketChanged", new { number });
    }

    public void IncidentChanged(int number) => Queue(HelpDeskHub.StaffGroup, "incidentChanged", new { number });

    public void NotificationFor(int userId) => Queue(HelpDeskHub.UserGroup(userId), "notification", new { });

    public void ApprovalsChanged(int userId) => Queue(HelpDeskHub.UserGroup(userId), "approvalsChanged", new { });

    private void Queue(string group, string method, object payload)
    {
        if (!_pending.Any(p => p.Group == group && p.Method == method && Equals(p.Payload.ToString(), payload.ToString())))
            _pending.Add((group, method, payload));
    }

    public async Task FlushAsync()
    {
        var items = _pending.ToList();
        _pending.Clear();
        foreach (var (group, method, payload) in items)
        {
            try { await hub.Clients.Group(group).SendAsync(method, payload); }
            catch (Exception) { /* real-time is best effort: browsers also poll */ }
        }
    }

    public void Discard() => _pending.Clear();
}

public static class RealtimeSetup
{
    /// <summary>Sends queued change signals once the request has completed successfully.</summary>
    public static void UseRealtimeFlush(this WebApplication app) => app.Use(async (ctx, next) =>
    {
        await next();
        var notifier = ctx.RequestServices.GetService<RealtimeNotifier>();
        if (notifier is null) return;
        if (ctx.Response.StatusCode < 400) await notifier.FlushAsync();
        else notifier.Discard();
    });
}
