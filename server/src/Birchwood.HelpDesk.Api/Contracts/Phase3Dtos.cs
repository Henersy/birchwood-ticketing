using System.ComponentModel.DataAnnotations;
using Birchwood.HelpDesk.Api.Domain;

namespace Birchwood.HelpDesk.Api.Contracts;

// ---------- Ticket detail extras ----------
public sealed record TicketRefDto(int Number, string DisplayNumber, string Subject, TicketStatus Status, string StatusLabel);

/// <summary>
/// Extra ticket information. For requesters every staff-only part is empty: tags, watchers, related/parent/child tickets,
/// SLA history, escalation level and assignment history are never sent to them.
/// </summary>
public sealed record TicketExtrasDto(
    PersonRef? CreatedBy,
    IReadOnlyList<string> Tags,
    bool IsWatching, bool IsFavorite, IReadOnlyList<PersonRef> Watchers,
    IReadOnlyList<TicketRefDto> Related, TicketRefDto? Parent, IReadOnlyList<TicketRefDto> Children,
    bool IsMerged, TicketRefDto? MergedInto, IReadOnlyList<TicketRefDto> MergedFrom,
    IncidentBriefDto? Incident,
    ServiceRequestInfoDto? Request,
    SlaInfoDto Sla,
    IReadOnlyList<AssignmentHistoryDto> AssignmentHistory);

public sealed record AssignmentHistoryDto(DateTimeOffset At, string? From, string? To, PersonRef? By);

public sealed record SlaInfoDto(SlaCalendarMode CalendarMode, bool IsPaused, DateTimeOffset? PausedAt, int EscalationLevel,
    bool FirstResponseBreached, bool ResolutionBreached, IReadOnlyList<SlaEventDto> Events);

public sealed record SlaEventDto(long Id, int TicketNumber, string DisplayNumber, SlaEventKind Kind, SlaTarget? Target, string? Detail, DateTimeOffset OccurredAt);

// ---------- Advanced ticket management ----------
public sealed class LinkTicketRequest
{
    [Range(1, int.MaxValue)] public int RelatedNumber { get; set; }
}

public sealed class SetParentRequest
{
    /// <summary>Parent ticket number, or null to detach.</summary>
    [Range(1, int.MaxValue)] public int? ParentNumber { get; set; }
}

public sealed class MergeRequest
{
    [Range(1, int.MaxValue)] public int TargetNumber { get; set; }
    /// <summary>Must be true to merge tickets from different requesters (each keeps their own ticket; only IT sees the link).</summary>
    public bool ConfirmDifferentRequesters { get; set; }
    [StringLength(2000)] public string? Note { get; set; }
}

public sealed class TagsRequest
{
    [Required, MaxLength(20)] public List<string> Tags { get; set; } = [];
}

public sealed class EscalateRequest
{
    [Required, StringLength(1000, MinimumLength = 3)] public string Reason { get; set; } = "";
    /// <summary>Optionally raise the priority at the same time.</summary>
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
}

public sealed class BulkUpdateRequest
{
    [Required, MinLength(1), MaxLength(100)] public List<int> TicketNumbers { get; set; } = [];
    [EnumDataType(typeof(TicketStatus))] public TicketStatus? Status { get; set; }
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [Range(1, int.MaxValue)] public int? CategoryId { get; set; }
    [StringLength(4000)] public string? ResolutionNotes { get; set; }
}

public sealed class DuplicateCheckRequest
{
    [StringLength(200)] public string? Subject { get; set; }
    [StringLength(8000)] public string? Description { get; set; }
    [Range(1, int.MaxValue)] public int? CategoryId { get; set; }
    [Range(1, int.MaxValue)] public int? LocationId { get; set; }
    [StringLength(100)] public string? ComputerNameOrAssetTag { get; set; }
    /// <summary>Staff: ignore this ticket (checking an existing ticket for duplicates).</summary>
    [Range(1, int.MaxValue)] public int? ExcludeNumber { get; set; }
}

/// <summary>
/// A possible duplicate. For requesters only their OWN tickets are listed, and known incidents only by title and status,
/// so nothing about other employees is revealed.
/// </summary>
public sealed record DuplicateCandidateDto(string Kind, int Number, string DisplayNumber, string Title, string StatusLabel, double Score, string Reason,
    DateTimeOffset? CreatedAt, string? Requester);

public sealed record AssignmentSuggestionDto(PersonRef Technician, TechnicianAvailability Availability, int OpenTickets, int CriticalTickets,
    bool SameLocation, bool HasSkill, double Score, IReadOnlyList<string> Reasons);

public sealed class OnBehalfRequest
{
    [Range(1, int.MaxValue)] public int RequesterId { get; set; }
    [Range(1, int.MaxValue)] public int? TemplateId { get; set; }
    [Required] public CreateTicketRequest Ticket { get; set; } = new();
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    public bool AssignToMe { get; set; }
}

// ---------- Templates ----------
public sealed class TicketTemplateRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [Required, StringLength(200, MinimumLength = 3)] public string Subject { get; set; } = "";
    [Required, StringLength(8000, MinimumLength = 3)] public string Description { get; set; } = "";
    [Range(1, int.MaxValue)] public int? CategoryId { get; set; }
    [EnumDataType(typeof(BusinessImpact))] public BusinessImpact? BusinessImpact { get; set; }
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [StringLength(300)] public string? Tags { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed record TicketTemplateDto(int Id, string Name, string Subject, string Description, int? CategoryId, string? Category,
    BusinessImpact? BusinessImpact, TicketPriority? Priority, string? Tags, bool IsActive);

public sealed class ReplyTemplateRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [Required, StringLength(4000, MinimumLength = 2)] public string Body { get; set; } = "";
    public bool IsInternal { get; set; }
    /// <summary>Administrators only: share with all of IT.</summary>
    public bool Shared { get; set; }
}

public sealed record ReplyTemplateDto(int Id, string Name, string Body, bool IsInternal, bool IsShared, bool IsMine, int UseCount);

// ---------- Incidents ----------
public sealed class IncidentRequest
{
    [Required, StringLength(200, MinimumLength = 3)] public string Title { get; set; } = "";
    [Required, StringLength(8000, MinimumLength = 3)] public string Description { get; set; } = "";
    public bool IsMajor { get; set; }
    [EnumDataType(typeof(TicketPriority))] public TicketPriority Priority { get; set; } = TicketPriority.P2High;
    [Range(1, int.MaxValue)] public int? CategoryId { get; set; }
    [Range(1, int.MaxValue)] public int? OwnerId { get; set; }
    [StringLength(2000)] public string? BusinessImpact { get; set; }
    [MaxLength(20)] public List<int> LocationIds { get; set; } = [];
    [StringLength(500)] public string? AffectedProductionLines { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? EstimatedRestorationAt { get; set; }
    /// <summary>Optional: link these tickets straight away (e.g. creating an incident from a ticket).</summary>
    [MaxLength(100)] public List<int> TicketNumbers { get; set; } = [];
}

public sealed class IncidentUpdateRequest
{
    [Required] public string RowVersion { get; set; } = "";
    [StringLength(200, MinimumLength = 3)] public string? Title { get; set; }
    [StringLength(8000)] public string? Description { get; set; }
    [EnumDataType(typeof(IncidentStatus))] public IncidentStatus? Status { get; set; }
    public bool? IsMajor { get; set; }
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [Range(0, int.MaxValue)] public int? OwnerId { get; set; }
    [StringLength(2000)] public string? BusinessImpact { get; set; }
    [MaxLength(20)] public List<int>? LocationIds { get; set; }
    [StringLength(500)] public string? AffectedProductionLines { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? EstimatedRestorationAt { get; set; }
    public bool ClearEstimatedRestoration { get; set; }
    [StringLength(4000)] public string? RootCause { get; set; }
    [StringLength(4000)] public string? ResolutionSummary { get; set; }
    [StringLength(8000)] public string? PostIncidentReview { get; set; }
    public bool? ReviewCompleted { get; set; }
}

public sealed class IncidentNoteRequest
{
    [Required, StringLength(4000, MinimumLength = 2)] public string Body { get; set; } = "";
    /// <summary>Public updates are shown to employees whose tickets are linked. Internal ones only to IT.</summary>
    public bool IsPublic { get; set; }
}

public sealed class IncidentTicketsRequest
{
    [Required, MinLength(1), MaxLength(100)] public List<int> TicketNumbers { get; set; } = [];
}

public sealed record IncidentSummaryDto(int Number, string DisplayNumber, string Title, IncidentStatus Status, string StatusLabel, bool IsMajor,
    TicketPriority Priority, string PriorityLabel, PersonRef? Owner, IReadOnlyList<string> Locations, string? AffectedProductionLines,
    DateTimeOffset StartedAt, DateTimeOffset? EstimatedRestorationAt, DateTimeOffset? ResolvedAt, int LinkedTickets, DateTimeOffset UpdatedAt);

public sealed record IncidentDetailDto(IncidentSummaryDto Summary, string Description, int? CategoryId, string? Category, string? BusinessImpact,
    IReadOnlyList<int> LocationIds, string? RootCause, string? ResolutionSummary, string? PostIncidentReview, DateTimeOffset? ReviewCompletedAt,
    string RowVersion, IReadOnlyList<IncidentUpdateDto> Timeline, IReadOnlyList<TicketSummaryDto> Tickets);

public sealed record IncidentUpdateDto(long Id, IncidentUpdateKind Kind, string Body, bool IsPublic, PersonRef? Author, DateTimeOffset CreatedAt);

/// <summary>What an employee sees about an incident their ticket is linked to: no other tickets, people or internal notes.</summary>
public sealed record IncidentBriefDto(int Number, string DisplayNumber, string Title, IncidentStatus Status, string StatusLabel, bool IsMajor,
    DateTimeOffset StartedAt, DateTimeOffset? EstimatedRestorationAt, IReadOnlyList<IncidentPublicUpdateDto> PublicUpdates);

public sealed record IncidentPublicUpdateDto(string Body, DateTimeOffset CreatedAt);

// ---------- Service catalog and approvals ----------
public sealed record CatalogFieldDto(string Key, string Label, string Type, bool Required, IReadOnlyList<string>? Options, string? Help);

public sealed record CatalogItemDto(int Id, string Key, string Name, string Description, string? Icon, int CategoryId, string Category,
    IReadOnlyList<CatalogFieldDto> Fields, IReadOnlyList<string> ApprovalStages, string? FulfilmentNote, bool IsActive);

public sealed class CatalogRequest
{
    [Range(1, int.MaxValue)] public int RequestTypeId { get; set; }
    [Range(1, int.MaxValue)] public int LocationId { get; set; }
    [Range(1, int.MaxValue)] public int? DepartmentId { get; set; }
    [StringLength(200)] public string? ContactInfo { get; set; }
    [StringLength(4000)] public string? Details { get; set; }
    /// <summary>Answers to the request type's fields, by field key.</summary>
    [Required] public Dictionary<string, string?> Answers { get; set; } = [];
}

public sealed record RequestAnswerDto(string Key, string Label, string? Value);

public sealed record ServiceRequestInfoDto(int TypeId, string TypeName, string? FulfilmentNote, IReadOnlyList<RequestAnswerDto> Answers,
    ApprovalState ApprovalState, IReadOnlyList<ApprovalDto> Approvals);

public sealed record ApprovalDto(int Id, int StageOrder, string StageName, PersonRef Approver, ApprovalDecision Decision, string? Comment,
    DateTimeOffset? DecidedAt, bool CanDecide);

public sealed class ApprovalDecisionRequest
{
    [Required] public bool? Approve { get; set; }
    [StringLength(2000)] public string? Comment { get; set; }
}

/// <summary>An approval waiting for (or decided by) the signed-in person, with just enough of the request to decide.</summary>
public sealed record MyApprovalDto(int ApprovalId, int TicketNumber, string DisplayNumber, string Subject, string RequestType, PersonRef Requester,
    string? RequesterDepartment, string StageName, ApprovalDecision Decision, string? Comment, DateTimeOffset CreatedAt, DateTimeOffset? DecidedAt,
    IReadOnlyList<RequestAnswerDto> Answers, string Description);

public sealed class RequestTypeUpdateRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [Required, StringLength(500, MinimumLength = 2)] public string Description { get; set; } = "";
    [Range(1, int.MaxValue)] public int CategoryId { get; set; }
    public bool IsActive { get; set; } = true;
    [StringLength(1000)] public string? FulfilmentNote { get; set; }
    [Required, MaxLength(30)] public List<CatalogFieldDto> Fields { get; set; } = [];
    [Required, MaxLength(5)] public List<StageRequest> Stages { get; set; } = [];
}

public sealed class StageRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [EnumDataType(typeof(ApproverKind))] public ApproverKind ApproverKind { get; set; }
    [Range(1, int.MaxValue)] public int? ApproverUserId { get; set; }
}

public sealed record RequestTypeAdminDto(CatalogItemDto Item, IReadOnlyList<StageAdminDto> Stages);
public sealed record StageAdminDto(int StageOrder, string Name, ApproverKind ApproverKind, PersonRef? ApproverUser);

// ---------- Technician productivity ----------
public sealed class AvailabilityRequest
{
    [Required, EnumDataType(typeof(TechnicianAvailability))] public TechnicianAvailability? Availability { get; set; }
}

public sealed record TechnicianDto(int Id, string Name, TechnicianAvailability Availability, int? LocationId, string? Location,
    IReadOnlyList<int> SkillCategoryIds, int OpenTickets, int CriticalTickets, int OverdueTickets);

public sealed class SkillsRequest
{
    [Required, MaxLength(20)] public List<int> CategoryIds { get; set; } = [];
}

public sealed record PersonSearchDto(int Id, string Name, string Email, string? Department, string? Location, int? LocationId, int? DepartmentId);

public sealed record RecentTicketDto(TicketSummaryDto Ticket, DateTimeOffset ViewedAt);

public sealed record NotificationDto(long Id, InAppKind Kind, string Title, string? Body, string? Link, DateTimeOffset CreatedAt, bool IsRead);
public sealed record NotificationPageDto(IReadOnlyList<NotificationDto> Items, int Unread);

public sealed record SavedViewV2Dto(int Id, string Name, string Query, bool IsShared, bool IsMine, string Owner, DateTimeOffset CreatedAt);

public sealed class AppSettingsRequest
{
    public bool? AutoAssign { get; set; }
}

public sealed record AppSettingsDto(bool AutoAssign);

// ---------- SLA administration ----------
public sealed record ScheduleDto(int Id, string Name, string TimeZone, bool IsDefault, IReadOnlyList<ScheduleDayDto> Days,
    IReadOnlyList<HolidayDto> Holidays, IReadOnlyList<LookupItem> Locations);
public sealed record ScheduleDayDto(DayOfWeek DayOfWeek, int StartMinute, int EndMinute);
public sealed record HolidayDto(int Id, DateOnly Date, string Name);

public sealed class ScheduleRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [Required, StringLength(64, MinimumLength = 2)] public string TimeZone { get; set; } = "";
    public bool IsDefault { get; set; }
    [Required, MaxLength(14)] public List<ScheduleDayDto> Days { get; set; } = [];
}

public sealed class HolidayRequest
{
    public DateOnly Date { get; set; }
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
}

public sealed class LocationScheduleRequest
{
    /// <summary>Schedule id, or null for the default schedule.</summary>
    [Range(1, int.MaxValue)] public int? ScheduleId { get; set; }
}

public sealed class EscalationRuleRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [EnumDataType(typeof(EscalationTrigger))] public EscalationTrigger Trigger { get; set; }
    [Range(1, 60 * 24 * 30)] public int Threshold { get; set; }
    [StringLength(256)] public string? NotifyContact { get; set; }
    public bool NotifyAssignee { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed record EscalationRuleDto(int Id, string Name, TicketPriority? Priority, EscalationTrigger Trigger, int Threshold, string? NotifyContact,
    bool NotifyAssignee, bool IsActive);
