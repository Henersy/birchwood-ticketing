namespace Birchwood.HelpDesk.Api.Domain;

/// <summary>Application roles. Numeric values are ordered so a higher value includes the permissions of a lower one.</summary>
public enum AppRole
{
    Requester = 1,
    ITStaff = 2,
    Administrator = 3,
}

public enum TicketStatus
{
    Open = 1,
    InProgress = 2,
    WaitingOnRequester = 3,
    Resolved = 4,
    Closed = 5,
}

/// <summary>P1 is the most severe. Numeric value doubles as sort order.</summary>
public enum TicketPriority
{
    P1Critical = 1,
    P2High = 2,
    P3Medium = 3,
    P4Low = 4,
}

/// <summary>What the requester tells us about impact. Used to suggest the initial priority; IT can override it.</summary>
public enum BusinessImpact
{
    ProductionOrShippingStopped = 1,
    SiteWideOutage = 2,
    MultipleEmployeesAffected = 3,
    SingleEmployeeAffected = 4,
    GeneralRequest = 5,
}

public enum ActivityType
{
    Created = 1,
    StatusChanged = 2,
    PriorityChanged = 3,
    Assigned = 4,
    Unassigned = 5,
    FieldChanged = 6,
    PublicReply = 7,
    InternalNote = 8,
    AttachmentAdded = 9,
    Reopened = 10,
    Resolved = 11,
    SlaWarning = 12,
}

public enum NotificationChannel
{
    Email = 1,
    Teams = 2,
}

public enum NotificationEvent
{
    TicketSubmitted = 1,
    TechnicianAssigned = 2,
    ReplyAdded = 3,
    StatusChanged = 4,
    TicketResolved = 5,
    CriticalIncident = 6,
    SlaDeadlineApproaching = 7,
    Escalated = 8,
}

public enum NotificationStatus
{
    /// <summary>Waiting to be sent by an enabled sender.</summary>
    Pending = 1,
    Sent = 2,
    Failed = 3,
    /// <summary>Recorded but not sent because notifications are disabled in configuration.</summary>
    Suppressed = 4,
}

public enum AssetStatus
{
    InStock = 1,
    Deployed = 2,
    InRepair = 3,
    Retired = 4,
    Lost = 5,
}

public enum AttachmentScanStatus
{
    /// <summary>No scanner is configured (development, or before IT chooses a product).</summary>
    NotScanned = 0,
    Clean = 1,
}

/// <summary>Where a person's role comes from. See RoleMappingOptions.RoleSource.</summary>
public enum RoleSource
{
    /// <summary>The higher of the role assigned in this app and the role granted by Entra ID.</summary>
    Combined = 0,
    /// <summary>Only Entra ID (security groups or app roles) grants IT Staff/Administrator. Roles set in the app are ignored.</summary>
    Directory = 1,
}
