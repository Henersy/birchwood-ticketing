namespace Birchwood.HelpDesk.Api.Domain;

/// <summary>Business rules for ticket status and priority. Kept free of EF/HTTP so they are easy to test and change.</summary>
public static class TicketWorkflow
{
    public static readonly IReadOnlySet<TicketStatus> OpenStatuses =
        new HashSet<TicketStatus> { TicketStatus.Open, TicketStatus.InProgress, TicketStatus.WaitingOnRequester };

    private static readonly Dictionary<TicketStatus, TicketStatus[]> StaffTransitions = new()
    {
        [TicketStatus.Open] = [TicketStatus.InProgress, TicketStatus.WaitingOnRequester, TicketStatus.Resolved, TicketStatus.Closed],
        [TicketStatus.InProgress] = [TicketStatus.Open, TicketStatus.WaitingOnRequester, TicketStatus.Resolved, TicketStatus.Closed],
        [TicketStatus.WaitingOnRequester] = [TicketStatus.Open, TicketStatus.InProgress, TicketStatus.Resolved, TicketStatus.Closed],
        [TicketStatus.Resolved] = [TicketStatus.Open, TicketStatus.InProgress, TicketStatus.Closed],
        // Closed is final for IT Staff. Administrators may reopen (see CanTransition).
        [TicketStatus.Closed] = [],
    };

    public static bool IsOpen(TicketStatus s) => OpenStatuses.Contains(s);

    public static bool CanTransition(TicketStatus from, TicketStatus to, AppRole role)
    {
        if (from == to) return false;
        if (role < AppRole.ITStaff) return false; // requesters use Reopen / reply instead
        if (from == TicketStatus.Closed) return role == AppRole.Administrator && to == TicketStatus.Open;
        return StaffTransitions[from].Contains(to);
    }

    /// <summary>A requester may reopen their own resolved (not closed) ticket within the reopen window.</summary>
    public static bool CanRequesterReopen(Ticket t, DateTimeOffset now, int reopenWindowDays) =>
        t.Status == TicketStatus.Resolved && t.ResolvedAt is { } r && now - r <= TimeSpan.FromDays(reopenWindowDays);

    public static TicketPriority SuggestedPriority(BusinessImpact impact) => impact switch
    {
        BusinessImpact.ProductionOrShippingStopped => TicketPriority.P1Critical,
        BusinessImpact.SiteWideOutage => TicketPriority.P1Critical,
        BusinessImpact.MultipleEmployeesAffected => TicketPriority.P2High,
        BusinessImpact.SingleEmployeeAffected => TicketPriority.P3Medium,
        _ => TicketPriority.P4Low,
    };

    public static string Label(TicketStatus s) => s switch
    {
        TicketStatus.InProgress => "In Progress",
        TicketStatus.WaitingOnRequester => "Waiting on Requester",
        _ => s.ToString(),
    };

    public static string Label(TicketPriority p) => p switch
    {
        TicketPriority.P1Critical => "P1 Critical",
        TicketPriority.P2High => "P2 High",
        TicketPriority.P3Medium => "P3 Medium",
        _ => "P4 Low",
    };

    public static string Label(AppRole r) => r switch
    {
        AppRole.ITStaff => "IT Staff",
        _ => r.ToString(),
    };
}
