using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Decides who should hear about a ticket event and writes rows to the Notifications outbox in the
/// same transaction as the change. Sending (Microsoft Graph email / Teams) is a separate step that stays
/// off until it is approved; until then rows are stored with status Suppressed.
/// </summary>
public sealed class NotificationService(HelpDeskDbContext db, IOptions<NotificationOptions> options, TimeProvider clock, RealtimeNotifier realtime)
{
    private NotificationOptions Opts => options.Value;

    /// <param name="notifyImmediately">From the ticket's SLA policy ("notify immediately"), e.g. P1 production stoppages.</param>
    public void TicketSubmitted(Ticket t, User requester, bool notifyImmediately)
    {
        Email(NotificationEvent.TicketSubmitted, t, requester, $"We received your ticket {t.DisplayNumber}",
            $"Your ticket \"{t.Subject}\" was submitted with priority {TicketWorkflow.Label(t.Priority)}. IT will follow up.");
        EmailAddress(NotificationEvent.TicketSubmitted, t, Opts.ITTeamAddress, $"New ticket {t.DisplayNumber}: {t.Subject}",
            $"{requester.DisplayName} submitted a {TicketWorkflow.Label(t.Priority)} ticket.");
        if (notifyImmediately) CriticalIncident(t, requester.DisplayName);
    }

    public void CriticalIncident(Ticket t, string reportedBy)
    {
        var subject = $"{TicketWorkflow.Label(t.Priority).ToUpperInvariant()} {t.DisplayNumber}: {t.Subject}";
        var body = $"{TicketWorkflow.Label(t.Priority)} incident reported by {reportedBy} at {t.Location?.Name ?? "a Birchwood site"}. Respond immediately.";
        Add(NotificationEvent.CriticalIncident, NotificationChannel.Teams, t, null, Opts.CriticalIncidentTeamsChannel, subject, body);
        EmailAddress(NotificationEvent.CriticalIncident, t, Opts.ITTeamAddress, subject, body);
    }

    public void TechnicianAssigned(Ticket t, User technician, User requester, int assignedBy = 0)
    {
        Email(NotificationEvent.TechnicianAssigned, t, technician, $"{t.DisplayNumber} was assigned to you", t.Subject);
        Email(NotificationEvent.TechnicianAssigned, t, requester, $"{technician.DisplayName} is working on {t.DisplayNumber}", t.Subject);
        if (assignedBy != technician.Id) InApp(technician.Id, InAppKind.TicketAssigned, $"{t.DisplayNumber} was assigned to you", t.Subject, t, staff: true);
        InApp(requester.Id, InAppKind.TicketAssigned, $"{technician.DisplayName} is working on {t.DisplayNumber}", t.Subject, t, staff: false);
    }

    public void ReplyAdded(Ticket t, User author, bool authorIsStaff, User requester, User? assignee)
    {
        var subject = $"New reply on {t.DisplayNumber}: {t.Subject}";
        if (authorIsStaff)
        {
            Email(NotificationEvent.ReplyAdded, t, requester, subject, $"{author.DisplayName} replied to your ticket.");
            InApp(requester.Id, InAppKind.TicketReply, $"New reply on {t.DisplayNumber}", $"{author.DisplayName} replied to your ticket.", t, staff: false);
        }
        else if (assignee is not null)
        {
            Email(NotificationEvent.ReplyAdded, t, assignee, subject, $"{author.DisplayName} replied.");
            InApp(assignee.Id, InAppKind.TicketReply, $"{author.DisplayName} replied on {t.DisplayNumber}", t.Subject, t, staff: true);
        }
        else EmailAddress(NotificationEvent.ReplyAdded, t, Opts.ITTeamAddress, subject, $"{author.DisplayName} replied (ticket is unassigned).");
    }

    public void StatusChanged(Ticket t, User requester, TicketStatus from)
    {
        if (t.Status == TicketStatus.Resolved)
        {
            Email(NotificationEvent.TicketResolved, t, requester, $"{t.DisplayNumber} was resolved",
                $"Resolution: {t.ResolutionNotes}\nIf this didn't fix it, you can reopen the ticket from the Help Desk.");
            InApp(requester.Id, InAppKind.TicketResolved, $"{t.DisplayNumber} was resolved", t.Subject, t, staff: false);
        }
        else
        {
            Email(NotificationEvent.StatusChanged, t, requester, $"{t.DisplayNumber} is now {TicketWorkflow.Label(t.Status)}",
                $"Status changed from {TicketWorkflow.Label(from)} to {TicketWorkflow.Label(t.Status)}.");
            InApp(requester.Id, InAppKind.StatusChanged, $"{t.DisplayNumber} is now {TicketWorkflow.Label(t.Status)}", t.Subject, t, staff: false);
        }
    }

    public void SlaApproaching(Ticket t, User? assignee)
    {
        var subject = $"SLA warning: {t.DisplayNumber} is due {t.ResolutionDueAt:u}";
        if (assignee is not null) Email(NotificationEvent.SlaDeadlineApproaching, t, assignee, subject, t.Subject);
        else EmailAddress(NotificationEvent.SlaDeadlineApproaching, t, Opts.ITTeamAddress, subject, $"Unassigned: {t.Subject}");
    }

    public void Escalated(Ticket t, string? contact)
    {
        var subject = $"Escalation: {t.DisplayNumber} ({TicketWorkflow.Label(t.Priority)}) is still unassigned";
        EmailAddress(NotificationEvent.Escalated, t, contact ?? Opts.ITTeamAddress, subject, t.Subject);
    }

    /// <summary>
    /// Adds an entry to a person's in-app notification centre (not email or Teams). The title and body must only ever
    /// contain information that person may see: callers never pass internal-note text to a requester.
    /// </summary>
    public void InApp(int userId, InAppKind kind, string title, string? body, Ticket? t, bool staff)
    {
        db.UserNotifications.Add(new UserNotification
        {
            UserId = userId, Kind = kind, Title = title.Length > 200 ? title[..200] : title,
            Body = body is { Length: > 500 } ? body[..500] : body,
            Link = t is null ? null : staff ? $"/desk/tickets/{t.Number}" : $"/tickets/{t.Number}",
            TicketId = t?.Id is > 0 ? t.Id : null, CreatedAt = clock.GetUtcNow(),
        });
        realtime.NotificationFor(userId);
    }

    public void InAppLink(int userId, InAppKind kind, string title, string? body, string link)
    {
        db.UserNotifications.Add(new UserNotification
        {
            UserId = userId, Kind = kind, Title = title.Length > 200 ? title[..200] : title,
            Body = body is { Length: > 500 } ? body[..500] : body, Link = link, CreatedAt = clock.GetUtcNow(),
        });
        realtime.NotificationFor(userId);
    }

    public void ManualEscalation(Ticket t, string? contact, string reason) =>
        EmailAddress(NotificationEvent.Escalated, t, contact ?? Opts.ITTeamAddress,
            $"Escalated: {t.DisplayNumber} ({TicketWorkflow.Label(t.Priority)})", $"{t.Subject}\nReason: {reason}");

    private void Email(NotificationEvent ev, Ticket t, User to, string subject, string body) =>
        Add(ev, NotificationChannel.Email, t, to, to.Email, subject, body);

    private void EmailAddress(NotificationEvent ev, Ticket t, string? address, string subject, string body) =>
        Add(ev, NotificationChannel.Email, t, null, address, subject, body);

    private void Add(NotificationEvent ev, NotificationChannel channel, Ticket t, User? user, string? address, string subject, string body)
    {
        // A recipient that isn't configured is still recorded (as Suppressed) so admins can see what would have been sent.
        var status = Opts.Enabled && !string.IsNullOrWhiteSpace(address) ? NotificationStatus.Pending : NotificationStatus.Suppressed;
        db.Notifications.Add(new Notification
        {
            Event = ev, Channel = channel, Ticket = t, RecipientUser = user, RecipientAddress = address,
            Subject = subject.Length > 300 ? subject[..300] : subject,
            Body = body.Length > 4000 ? body[..4000] : body,
            Status = status, CreatedAt = clock.GetUtcNow(),
        });
    }
}
