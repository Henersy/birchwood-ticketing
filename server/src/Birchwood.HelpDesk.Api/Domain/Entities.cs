using System.ComponentModel.DataAnnotations;

namespace Birchwood.HelpDesk.Api.Domain;

/// <summary>Marker for entities whose changes are written to the audit log automatically.</summary>
public interface IAudited;

public class Role
{
    public int Id { get; set; }
    [MaxLength(50)] public required string Name { get; set; }
    [MaxLength(300)] public string? Description { get; set; }
}

public class User : IAudited
{
    public int Id { get; set; }
    /// <summary>Microsoft Entra ID object id ("oid" claim). Stable even if the email changes.</summary>
    public Guid? EntraObjectId { get; set; }
    [MaxLength(256)] public required string Email { get; set; }
    [MaxLength(150)] public required string DisplayName { get; set; }
    [MaxLength(150)] public string? JobTitle { get; set; }
    [MaxLength(50)] public string? Phone { get; set; }
    public int? DepartmentId { get; set; }
    public Department? Department { get; set; }
    public int? LocationId { get; set; }
    public Location? Location { get; set; }
    /// <summary>Role assigned in this application. The effective role may be higher if an Entra group or app role grants more.</summary>
    public int RoleId { get; set; } = (int)AppRole.Requester;
    public Role? Role { get; set; }
    /// <summary>
    /// Highest role granted by Microsoft Entra ID (security group or app role) at the person's most recent sign-in.
    /// Shown to administrators so they can see when a role is managed in Entra and must be revoked there.
    /// </summary>
    public AppRole? DirectoryRole { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastSignInAt { get; set; }
    /// <summary>Approves this person's service requests (manager approval stages). Set by Administrators.</summary>
    public int? ManagerId { get; set; }
    public User? Manager { get; set; }
    /// <summary>IT staff only: shown on the workload board and used by assignment suggestions.</summary>
    public TechnicianAvailability Availability { get; set; } = TechnicianAvailability.Available;
    public DateTimeOffset? AvailabilityUpdatedAt { get; set; }
}

public class Location : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    [MaxLength(20)] public string? Code { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    /// <summary>Working hours for business-hours SLA targets at this site. Null = the default schedule.</summary>
    public int? BusinessHoursScheduleId { get; set; }
    public BusinessHoursSchedule? BusinessHoursSchedule { get; set; }
}

public class Department : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
}

public class TicketCategory : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    /// <summary>Production-related categories are highlighted and reported separately.</summary>
    public bool IsProductionRelated { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
}

/// <summary>Response and resolution targets per priority. Minutes count around the clock (Continuous) or only in business hours.</summary>
public class SlaPolicy : IAudited
{
    public int Id { get; set; }
    public TicketPriority Priority { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    public int FirstResponseMinutes { get; set; }
    public int ResolutionMinutes { get; set; }
    /// <summary>Send an "SLA approaching" warning once this percentage of the resolution time has elapsed.</summary>
    public int WarningAtPercent { get; set; } = 80;
    /// <summary>Escalate (notify the escalation contact) if still unassigned after this many minutes. Null = no escalation.</summary>
    public int? EscalateIfUnassignedMinutes { get; set; }
    /// <summary>Who to notify on escalation, e.g. an IT distribution list or Teams channel name. Configuration only, not a secret.</summary>
    [MaxLength(256)] public string? EscalationContact { get; set; }
    public bool NotifyImmediately { get; set; }
    /// <summary>Continuous (24/7, for production-critical work) or the location's business hours.</summary>
    public SlaCalendarMode CalendarMode { get; set; } = SlaCalendarMode.Continuous;
    /// <summary>Stop the SLA clock while the ticket is waiting on the requester.</summary>
    public bool PauseWhileWaitingOnRequester { get; set; }
    /// <summary>Stop the SLA clock while a service request waits for approval.</summary>
    public bool PauseWhilePendingApproval { get; set; } = true;
}

public class Ticket : IAudited
{
    public int Id { get; set; }
    /// <summary>Human-facing number (shown as BW-10001). Generated from a database sequence.</summary>
    public int Number { get; set; }
    [MaxLength(200)] public required string Subject { get; set; }
    [MaxLength(8000)] public required string Description { get; set; }
    public int CategoryId { get; set; }
    public TicketCategory? Category { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public int? DepartmentId { get; set; }
    public Department? Department { get; set; }
    [MaxLength(100)] public string? ProductionLine { get; set; }
    /// <summary>Free text the requester typed (computer name or asset tag).</summary>
    [MaxLength(100)] public string? ComputerNameOrAssetTag { get; set; }
    /// <summary>Linked asset, if IT matched one.</summary>
    public int? AssetId { get; set; }
    public Asset? Asset { get; set; }
    [MaxLength(200)] public string? ContactInfo { get; set; }
    public BusinessImpact BusinessImpact { get; set; }
    public TicketPriority Priority { get; set; }
    public TicketStatus Status { get; set; } = TicketStatus.Open;
    public int RequesterId { get; set; }
    public User? Requester { get; set; }
    public int? AssigneeId { get; set; }
    public User? Assignee { get; set; }
    [MaxLength(4000)] public string? ResolutionNotes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Last change of any kind, including internal notes. IT only.</summary>
    public DateTimeOffset UpdatedAt { get; set; }
    /// <summary>Last change the requester can see. Requesters are only ever shown this, so internal work leaves no trace.</summary>
    public DateTimeOffset PublicUpdatedAt { get; set; }
    /// <summary>Who typed the ticket in, when IT created it on the requester's behalf.</summary>
    public int? CreatedById { get; set; }
    public int? ParentTicketId { get; set; }
    public Ticket? ParentTicket { get; set; }
    /// <summary>Set when this ticket was merged into another and closed.</summary>
    public int? MergedIntoTicketId { get; set; }
    public Ticket? MergedIntoTicket { get; set; }
    public int? IncidentId { get; set; }
    public Incident? Incident { get; set; }
    /// <summary>Service catalog request type, if the ticket came from the catalog.</summary>
    public int? RequestTypeId { get; set; }
    public ServiceRequestType? RequestType { get; set; }
    /// <summary>JSON object of the catalog form's answers (field key to value).</summary>
    public string? RequestDataJson { get; set; }
    public ApprovalState ApprovalState { get; set; } = ApprovalState.None;
    /// <summary>When the SLA clock was paused (waiting on requester or approval). Null = running.</summary>
    public DateTimeOffset? SlaPausedAt { get; set; }
    public int EscalationLevel { get; set; }
    public DateTimeOffset? FirstResponseAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public DateTimeOffset? FirstResponseDueAt { get; set; }
    public DateTimeOffset? ResolutionDueAt { get; set; }
    public DateTimeOffset? SlaWarningSentAt { get; set; }
    public DateTimeOffset? EscalatedAt { get; set; }
    /// <summary>Optimistic concurrency token so two technicians cannot silently overwrite each other.</summary>
    [Timestamp] public byte[] RowVersion { get; set; } = [];

    public List<TicketComment> Comments { get; set; } = [];
    public List<TicketActivity> Activities { get; set; } = [];
    public List<Attachment> Attachments { get; set; } = [];

    public string DisplayNumber => FormatNumber(Number);
    public static string FormatNumber(int number) => $"BW-{number}";
}

/// <summary>
/// A reply on a ticket. Internal notes are comments with <see cref="IsInternal"/> = true;
/// they live in the same table so the timeline stays in order, and every query for requesters filters them out.
/// </summary>
public class TicketComment : IAudited
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int AuthorId { get; set; }
    public User? Author { get; set; }
    [MaxLength(8000)] public required string Body { get; set; }
    public bool IsInternal { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class Attachment : IAudited
{
    public Guid Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int UploadedById { get; set; }
    public User? UploadedBy { get; set; }
    [MaxLength(255)] public required string OriginalFileName { get; set; }
    /// <summary>Random name on disk. Never derived from user input.</summary>
    [MaxLength(64)] public required string StoredFileName { get; set; }
    /// <summary>Content type decided by the server after checking the file's signature, not the browser's claim.</summary>
    [MaxLength(100)] public required string ContentType { get; set; }
    public long SizeBytes { get; set; }
    [MaxLength(64)] public required string Sha256 { get; set; }
    public bool IsInternal { get; set; }
    /// <summary>Result of the malware scan done before the file was stored. Files a scanner rejects are never stored.</summary>
    public AttachmentScanStatus ScanStatus { get; set; } = AttachmentScanStatus.NotScanned;
    public DateTimeOffset? ScannedAt { get; set; }
    [MaxLength(200)] public string? ScanDetail { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class TicketActivity
{
    public long Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int? ActorId { get; set; }
    public User? Actor { get; set; }
    public ActivityType Type { get; set; }
    [MaxLength(500)] public required string Description { get; set; }
    [MaxLength(200)] public string? OldValue { get; set; }
    [MaxLength(200)] public string? NewValue { get; set; }
    /// <summary>Hidden from requesters (e.g. "internal note added").</summary>
    public bool IsInternal { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Outbox of notifications. Rows are always written so behaviour can be verified;
/// they are only sent when an approved sender (Microsoft Graph) is configured and enabled.
/// </summary>
public class Notification
{
    public long Id { get; set; }
    public NotificationEvent Event { get; set; }
    public NotificationChannel Channel { get; set; }
    public int? RecipientUserId { get; set; }
    public User? RecipientUser { get; set; }
    /// <summary>Email address or Teams channel name. Filled from configuration or the user record.</summary>
    [MaxLength(256)] public string? RecipientAddress { get; set; }
    public int? TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    [MaxLength(300)] public required string Subject { get; set; }
    [MaxLength(4000)] public required string Body { get; set; }
    public NotificationStatus Status { get; set; }
    public int Attempts { get; set; }
    [MaxLength(1000)] public string? LastError { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
}

public class Asset : IAudited
{
    public int Id { get; set; }
    [MaxLength(64)] public required string ComputerName { get; set; }
    [MaxLength(50)] public required string AssetTag { get; set; }
    [MaxLength(100)] public string? SerialNumber { get; set; }
    [MaxLength(100)] public string? Manufacturer { get; set; }
    [MaxLength(100)] public string? Model { get; set; }
    public int? AssignedUserId { get; set; }
    public User? AssignedUser { get; set; }
    public int? LocationId { get; set; }
    public Location? Location { get; set; }
    public int? DepartmentId { get; set; }
    public Department? Department { get; set; }
    [MaxLength(100)] public string? OperatingSystem { get; set; }
    public DateOnly? WarrantyExpiresOn { get; set; }
    public DateOnly? DeployedOn { get; set; }
    public AssetStatus Status { get; set; } = AssetStatus.Deployed;
    [MaxLength(2000)] public string? Notes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>
/// Maps what the requester says about business impact to the starting priority. Editable by Administrators,
/// so the company's own policy decides what "P1" means rather than the code.
/// </summary>
public class ImpactPriorityRule : IAudited
{
    public BusinessImpact Impact { get; set; }
    /// <summary>Wording the employee sees on the ticket form.</summary>
    [MaxLength(150)] public required string Label { get; set; }
    public TicketPriority Priority { get; set; }
    public int SortOrder { get; set; }
}

/// <summary>A technician's saved ticket-queue filter. Private to its owner.</summary>
public class SavedView
{
    public int Id { get; set; }
    public int OwnerId { get; set; }
    public User? Owner { get; set; }
    [MaxLength(80)] public required string Name { get; set; }
    /// <summary>The queue's query string, e.g. "view=open&amp;priority=P1Critical". Validated against an allow-list of keys.</summary>
    [MaxLength(1000)] public required string Query { get; set; }
    /// <summary>Shared team view: every technician sees it; only its owner or an Administrator changes it.</summary>
    public bool IsShared { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Append-only record of every change and security event. Update/delete is blocked by a database trigger.</summary>
public class AuditLog
{
    public long Id { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    public int? ActorUserId { get; set; }
    [MaxLength(256)] public string? ActorName { get; set; }
    [MaxLength(50)] public required string Action { get; set; }
    [MaxLength(100)] public required string EntityType { get; set; }
    [MaxLength(64)] public string? EntityId { get; set; }
    /// <summary>JSON describing what changed (old and new values), or event details.</summary>
    public string? Details { get; set; }
    [MaxLength(64)] public string? IpAddress { get; set; }
    [MaxLength(64)] public string? CorrelationId { get; set; }
}
