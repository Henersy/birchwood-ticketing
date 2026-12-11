using System.ComponentModel.DataAnnotations;

namespace Birchwood.HelpDesk.Api.Domain;

// ---------- Ticket relationships ----------

/// <summary>"Related to" link between two tickets. Stored once, with the lower id first. Staff only.</summary>
public class TicketLink : IAudited
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int RelatedTicketId { get; set; }
    public Ticket? RelatedTicket { get; set; }
    public int CreatedById { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>IT staff who follow a ticket and get in-app notifications about it.</summary>
public class TicketWatcher : IAudited
{
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public int AddedById { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Internal label for triage and reporting (e.g. "line-2", "zebra"). Never shown to requesters.</summary>
public class Tag : IAudited
{
    public int Id { get; set; }
    [MaxLength(40)] public required string Name { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class TicketTag : IAudited
{
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int TagId { get; set; }
    public Tag? Tag { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Pre-filled ticket for common issues; used when IT creates a ticket on someone's behalf.</summary>
public class TicketTemplate : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    [MaxLength(200)] public required string Subject { get; set; }
    [MaxLength(8000)] public required string Description { get; set; }
    public int? CategoryId { get; set; }
    public TicketCategory? Category { get; set; }
    public BusinessImpact? BusinessImpact { get; set; }
    public TicketPriority? Priority { get; set; }
    /// <summary>Comma-separated tag names applied to tickets created from the template.</summary>
    [MaxLength(300)] public string? Tags { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Canned reply. OwnerId null = shared with all of IT (managed by Administrators).</summary>
public class ReplyTemplate : IAudited
{
    public int Id { get; set; }
    public int? OwnerId { get; set; }
    public User? Owner { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    [MaxLength(4000)] public required string Body { get; set; }
    public bool IsInternal { get; set; }
    public int UseCount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

// ---------- Incidents ----------

/// <summary>An outage or disruption that may affect many people. Employee tickets about it are linked to it.</summary>
public class Incident : IAudited
{
    public int Id { get; set; }
    /// <summary>Shown as INC-1001.</summary>
    public int Number { get; set; }
    [MaxLength(200)] public required string Title { get; set; }
    [MaxLength(8000)] public required string Description { get; set; }
    public IncidentStatus Status { get; set; } = IncidentStatus.Investigating;
    public bool IsMajor { get; set; }
    public TicketPriority Priority { get; set; } = TicketPriority.P2High;
    public int? CategoryId { get; set; }
    public TicketCategory? Category { get; set; }
    public int? OwnerId { get; set; }
    public User? Owner { get; set; }
    [MaxLength(2000)] public string? BusinessImpact { get; set; }
    /// <summary>Comma-separated production lines, e.g. "Line 2, Line 4".</summary>
    [MaxLength(500)] public string? AffectedProductionLines { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? EstimatedRestorationAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
    [MaxLength(4000)] public string? RootCause { get; set; }
    [MaxLength(4000)] public string? ResolutionSummary { get; set; }
    [MaxLength(8000)] public string? PostIncidentReview { get; set; }
    public DateTimeOffset? ReviewCompletedAt { get; set; }
    public int CreatedById { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    [Timestamp] public byte[] RowVersion { get; set; } = [];

    public List<IncidentLocation> Locations { get; set; } = [];
    public string DisplayNumber => FormatNumber(Number);
    public static string FormatNumber(int n) => $"INC-{n}";
}

public class IncidentLocation
{
    public int IncidentId { get; set; }
    public Incident? Incident { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
}

/// <summary>Incident timeline entry. Public entries are shown to employees whose tickets are linked; nothing else is.</summary>
public class IncidentUpdate : IAudited
{
    public long Id { get; set; }
    public int IncidentId { get; set; }
    public Incident? Incident { get; set; }
    public int? AuthorId { get; set; }
    public User? Author { get; set; }
    public IncidentUpdateKind Kind { get; set; }
    [MaxLength(4000)] public required string Body { get; set; }
    public bool IsPublic { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

// ---------- Service catalog and approvals ----------

/// <summary>An orderable request in the employee service catalog. Field and approval definitions are data (demonstration defaults).</summary>
public class ServiceRequestType : IAudited
{
    public int Id { get; set; }
    [MaxLength(50)] public required string Key { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    [MaxLength(500)] public required string Description { get; set; }
    [MaxLength(40)] public string? Icon { get; set; }
    public int CategoryId { get; set; }
    public TicketCategory? Category { get; set; }
    public BusinessImpact DefaultImpact { get; set; } = BusinessImpact.GeneralRequest;
    /// <summary>JSON array of form fields: [{ key, label, type: text|textarea|select|date|checkbox, required, options[], help }].</summary>
    [MaxLength(8000)] public required string FieldsJson { get; set; }
    /// <summary>Shown to the employee and IT: what IT will do by hand. The app never changes company systems itself.</summary>
    [MaxLength(1000)] public string? FulfilmentNote { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    public List<ApprovalStageDefinition> Stages { get; set; } = [];
}

public class ApprovalStageDefinition : IAudited
{
    public int Id { get; set; }
    public int RequestTypeId { get; set; }
    public ServiceRequestType? RequestType { get; set; }
    public int StageOrder { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    public ApproverKind ApproverKind { get; set; }
    public int? ApproverUserId { get; set; }
    public User? ApproverUser { get; set; }
}

/// <summary>One approver's decision on one stage of one request. A stage with several rows (any Administrator) needs one approval.</summary>
public class TicketApproval : IAudited
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public int StageOrder { get; set; }
    [MaxLength(100)] public required string StageName { get; set; }
    public int ApproverId { get; set; }
    public User? Approver { get; set; }
    public ApprovalDecision Decision { get; set; }
    [MaxLength(2000)] public string? Comment { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    [Timestamp] public byte[] RowVersion { get; set; } = [];
}

// ---------- SLA calendars ----------

/// <summary>Working hours used for SLA targets in BusinessHours mode. Locations can have their own.</summary>
public class BusinessHoursSchedule : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    /// <summary>Windows or IANA time zone id.</summary>
    [MaxLength(64)] public required string TimeZone { get; set; }
    public bool IsDefault { get; set; }
    public List<BusinessHoursDay> Days { get; set; } = [];
    public List<Holiday> Holidays { get; set; } = [];
}

/// <summary>Working window on one weekday, in minutes after local midnight (e.g. 420-1020 = 07:00-17:00).</summary>
public class BusinessHoursDay : IAudited
{
    public int Id { get; set; }
    public int ScheduleId { get; set; }
    public BusinessHoursSchedule? Schedule { get; set; }
    public DayOfWeek DayOfWeek { get; set; }
    public int StartMinute { get; set; }
    public int EndMinute { get; set; }
}

public class Holiday : IAudited
{
    public int Id { get; set; }
    public int ScheduleId { get; set; }
    public BusinessHoursSchedule? Schedule { get; set; }
    public DateOnly Date { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
}

/// <summary>Extra escalation thresholds beyond the policy's "unassigned for" rule. Each fires once per ticket.</summary>
public class EscalationRule : IAudited
{
    public int Id { get; set; }
    [MaxLength(100)] public required string Name { get; set; }
    /// <summary>Null = every priority.</summary>
    public TicketPriority? Priority { get; set; }
    public EscalationTrigger Trigger { get; set; }
    public int Threshold { get; set; }
    [MaxLength(256)] public string? NotifyContact { get; set; }
    public bool NotifyAssignee { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>SLA history: warnings, breaches, escalations, pauses. Staff only.</summary>
public class SlaEvent
{
    public long Id { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public SlaEventKind Kind { get; set; }
    public SlaTarget? Target { get; set; }
    public int? EscalationRuleId { get; set; }
    [MaxLength(300)] public string? Detail { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
}

// ---------- Technician workspace ----------

/// <summary>Categories a technician is good at; used for assignment suggestions.</summary>
public class TechnicianSkill : IAudited
{
    public int UserId { get; set; }
    public User? User { get; set; }
    public int CategoryId { get; set; }
    public TicketCategory? Category { get; set; }
}

public class FavoriteTicket
{
    public int UserId { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class RecentTicket
{
    public int UserId { get; set; }
    public int TicketId { get; set; }
    public Ticket? Ticket { get; set; }
    public DateTimeOffset ViewedAt { get; set; }
}

/// <summary>The in-app notification centre. Separate from the email/Teams outbox, which stays disabled.</summary>
public class UserNotification
{
    public long Id { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public InAppKind Kind { get; set; }
    [MaxLength(200)] public required string Title { get; set; }
    [MaxLength(500)] public string? Body { get; set; }
    /// <summary>App-relative link, e.g. /desk/tickets/10001 or /tickets/10001.</summary>
    [MaxLength(200)] public string? Link { get; set; }
    public int? TicketId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ReadAt { get; set; }
}

/// <summary>Application settings Administrators change in the app (not secrets). Key/value, audited.</summary>
public class AppSetting : IAudited
{
    [MaxLength(100)] public required string Key { get; set; }
    [MaxLength(1000)] public required string Value { get; set; }
}
