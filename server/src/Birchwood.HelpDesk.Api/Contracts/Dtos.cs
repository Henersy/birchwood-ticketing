using System.ComponentModel.DataAnnotations;
using Birchwood.HelpDesk.Api.Domain;

namespace Birchwood.HelpDesk.Api.Contracts;

// ---------- Common ----------
public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
public sealed record LookupItem(int Id, string Name);
public sealed record OptionItem(string Value, string Label, string? Description = null);
public sealed record PersonRef(int Id, string Name);

// ---------- Me & lookups ----------
public sealed record MeDto(
    int Id, string Email, string DisplayName, string Role, string RoleLabel,
    int? DepartmentId, string? Department, int? LocationId, string? Location,
    string? JobTitle, string? Phone, string AuthMode, string[] Permissions,
    TechnicianAvailability Availability = TechnicianAvailability.Available, bool HasApprovals = false);

public sealed record CategoryDto(int Id, string Name, bool IsProductionRelated);

public sealed record LookupsDto(
    IReadOnlyList<CategoryDto> Categories, IReadOnlyList<LookupItem> Locations, IReadOnlyList<LookupItem> Departments,
    IReadOnlyList<OptionItem> Priorities, IReadOnlyList<OptionItem> Statuses, IReadOnlyList<OptionItem> BusinessImpacts);

// ---------- Tickets ----------
public sealed class CreateTicketRequest
{
    [Required, StringLength(200, MinimumLength = 3)] public string Subject { get; set; } = "";
    [Required, StringLength(8000, MinimumLength = 10)] public string Description { get; set; } = "";
    [Range(1, int.MaxValue, ErrorMessage = "Choose a category.")] public int CategoryId { get; set; }
    [Range(1, int.MaxValue, ErrorMessage = "Choose a location.")] public int LocationId { get; set; }
    [Range(1, int.MaxValue)] public int? DepartmentId { get; set; }
    [StringLength(100)] public string? ProductionLine { get; set; }
    [StringLength(100)] public string? ComputerNameOrAssetTag { get; set; }
    [StringLength(200)] public string? ContactInfo { get; set; }
    [Required, EnumDataType(typeof(BusinessImpact))] public BusinessImpact? BusinessImpact { get; set; }
}

/// <summary>IT update. Only fields that are sent are changed. RowVersion prevents overwriting someone else's change.</summary>
public sealed class UpdateTicketRequest
{
    [Required] public string RowVersion { get; set; } = "";
    [EnumDataType(typeof(TicketStatus))] public TicketStatus? Status { get; set; }
    [EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [Range(1, int.MaxValue)] public int? CategoryId { get; set; }
    [Range(1, int.MaxValue)] public int? LocationId { get; set; }
    [Range(1, int.MaxValue)] public int? DepartmentId { get; set; }
    [StringLength(100)] public string? ProductionLine { get; set; }
    [Range(1, int.MaxValue)] public int? AssetId { get; set; }
    [StringLength(4000)] public string? ResolutionNotes { get; set; }
}

public sealed class AssignRequest
{
    /// <summary>Technician to assign, or null to unassign.</summary>
    [Range(1, int.MaxValue)] public int? AssigneeId { get; set; }
    /// <summary>Optional: when sent, the assignment fails with 409 if the ticket changed since it was loaded.</summary>
    public string? RowVersion { get; set; }
}

public sealed class BulkAssignRequest
{
    [Required, MinLength(1), MaxLength(100)] public List<int> TicketNumbers { get; set; } = [];
    [Range(1, int.MaxValue)] public int? AssigneeId { get; set; }
}

public sealed class AddCommentRequest
{
    [Required, StringLength(8000, MinimumLength = 1)] public string Body { get; set; } = "";
    /// <summary>Internal notes are visible to IT only. Requesters cannot create them.</summary>
    public bool IsInternal { get; set; }
}

public sealed class ReopenRequest
{
    [Required, StringLength(2000, MinimumLength = 3)] public string Reason { get; set; } = "";
}

public sealed class CloseRequest
{
    /// <summary>Optional: why the requester is closing it (for example "Fixed after a restart").</summary>
    [StringLength(2000)] public string? Reason { get; set; }
}

public sealed record TicketSummaryDto(
    int Number, string DisplayNumber, string Subject,
    TicketStatus Status, string StatusLabel, TicketPriority Priority, string PriorityLabel,
    string Category, bool IsProductionRelated, string Location, string? Department,
    PersonRef Requester, PersonRef? Assignee,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? ResolutionDueAt, bool IsOverdue,
    bool IsPaused = false, ApprovalState ApprovalState = ApprovalState.None, int? IncidentNumber = null, int EscalationLevel = 0,
    IReadOnlyList<string>? Tags = null, bool IsMerged = false);

public sealed record CommentDto(int Id, PersonRef Author, bool AuthorIsStaff, string Body, bool IsInternal, DateTimeOffset CreatedAt);
public sealed record ActivityDto(long Id, ActivityType Type, string Description, PersonRef? Actor, bool IsInternal, DateTimeOffset CreatedAt);
public sealed record AttachmentDto(Guid Id, string FileName, string ContentType, long SizeBytes, PersonRef UploadedBy, bool IsInternal,
    DateTimeOffset CreatedAt, AttachmentScanStatus ScanStatus);
public sealed record AssetRefDto(int Id, string ComputerName, string AssetTag, string? Model);

public sealed record TicketDetailDto(
    int Number, string DisplayNumber, string Subject, string Description,
    TicketStatus Status, string StatusLabel, TicketPriority Priority, string PriorityLabel,
    BusinessImpact BusinessImpact, int CategoryId, string Category, bool IsProductionRelated,
    int LocationId, string Location, int? DepartmentId, string? Department,
    string? ProductionLine, string? ComputerNameOrAssetTag, string? ContactInfo,
    PersonRef Requester, string RequesterEmail, string? RequesterPhone, string? RequesterJobTitle, PersonRef? Assignee, string? ResolutionNotes,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? FirstResponseAt, DateTimeOffset? ResolvedAt,
    DateTimeOffset? FirstResponseDueAt, DateTimeOffset? ResolutionDueAt, bool IsOverdue,
    bool CanReopen, string RowVersion, AssetRefDto? Asset,
    IReadOnlyList<CommentDto> Comments, IReadOnlyList<ActivityDto> Activity, IReadOnlyList<AttachmentDto> Attachments,
    TicketExtrasDto Extras);

public sealed class TicketQuery
{
    /// <summary>Preset view. Staff: mine, unassigned, open, critical, waiting, overdue, resolved-today, recent, all. Requesters: open, resolved, all.</summary>
    public string? View { get; set; }
    /// <summary>Comma-separated statuses, e.g. "Open,InProgress".</summary>
    public string? Status { get; set; }
    /// <summary>Comma-separated priorities, e.g. "P1Critical,P2High".</summary>
    public string? Priority { get; set; }
    /// <summary>Technician id, "me" or "none".</summary>
    public string? Assignee { get; set; }
    public int? CategoryId { get; set; }
    public int? LocationId { get; set; }
    public int? DepartmentId { get; set; }
    public DateTimeOffset? CreatedFrom { get; set; }
    public DateTimeOffset? CreatedTo { get; set; }
    public string? Q { get; set; }
    // ---- Advanced search (IT only unless noted) ----
    /// <summary>Tag name.</summary>
    public string? Tag { get; set; }
    /// <summary>Incident number (INC-1001 or 1001).</summary>
    public string? Incident { get; set; }
    public int? RequesterId { get; set; }
    public int? AssetId { get; set; }
    /// <summary>true = tickets I watch.</summary>
    public bool? Watching { get; set; }
    /// <summary>true = my favourite tickets.</summary>
    public bool? Favorites { get; set; }
    /// <summary>Pending, Approved, Rejected or None. Requesters may use this on their own tickets.</summary>
    public string? Approval { get; set; }
    /// <summary>paused, breached (resolution target passed), escalated.</summary>
    public string? Sla { get; set; }
    public DateTimeOffset? UpdatedFrom { get; set; }
    public DateTimeOffset? UpdatedTo { get; set; }
    public DateTimeOffset? ResolvedFrom { get; set; }
    public DateTimeOffset? ResolvedTo { get; set; }
    public string? ProductionLine { get; set; }
    public int? RequestTypeId { get; set; }
    /// <summary>Children of this ticket number.</summary>
    public int? Parent { get; set; }
    /// <summary>updated (default), created, priority, due, number, subject, requester, location, status, assignee.</summary>
    public string? Sort { get; set; }
    /// <summary>asc or desc. Each sort has a natural default (newest first, most urgent first, A-Z).</summary>
    public string? Dir { get; set; }
    /// <summary>1-based page number (default 1).</summary>
    public int? Page { get; set; }
    /// <summary>Items per page, 1-100 (default 25).</summary>
    public int? PageSize { get; set; }
}

public sealed record DashboardDto(
    int AssignedToMe, int Unassigned, int AllOpen, int Critical, int WaitingOnRequester,
    int Overdue, int ResolvedToday, int RecentlyUpdated,
    IReadOnlyList<TicketSummaryDto> CriticalTickets, IReadOnlyList<WorkloadDto> Workload, IReadOnlyList<RecentActivityDto> RecentActivity);

/// <summary>Latest activity across all tickets, for the IT overview. Staff only, so internal entries may appear.</summary>
public sealed record RecentActivityDto(long Id, int TicketNumber, string DisplayNumber, string Subject, ActivityType Type, string Description,
    PersonRef? Actor, bool IsInternal, DateTimeOffset CreatedAt);

public sealed record WorkloadDto(int TechnicianId, string Name, int Open, int Critical, int Overdue,
    TechnicianAvailability Availability = TechnicianAvailability.Available);

// ---------- Profile, client configuration, saved views ----------
public sealed class UpdateProfileRequest
{
    [StringLength(50)] public string? Phone { get; set; }
    [Range(0, int.MaxValue)] public int? DepartmentId { get; set; }
    [Range(0, int.MaxValue)] public int? LocationId { get; set; }
}

/// <summary>
/// Public, non-secret settings the browser needs before sign-in. The SPA client id and tenant id identify the app;
/// they are not credentials.
/// </summary>
public sealed record ClientConfigDto(string AuthMode, string Environment, EntraClientConfig? Entra);
public sealed record EntraClientConfig(string TenantId, string ClientId, string ApiScope, string Authority);
public sealed record DevAccountDto(string Email, string DisplayName, string Role, string RoleLabel, string? Department);

public sealed class SavedViewRequest
{
    [Required, StringLength(80, MinimumLength = 1)] public string Name { get; set; } = "";
    [Required, StringLength(1000)] public string Query { get; set; } = "";
    /// <summary>Share with all of IT as a team view.</summary>
    public bool IsShared { get; set; }
}

public sealed record SavedViewDto(int Id, string Name, string Query, DateTimeOffset CreatedAt);

// ---------- Admin ----------
/// <param name="Role">Role assigned in this app.</param>
/// <param name="DirectoryRole">Role Entra ID granted at the last sign-in (group or app role), if any. Must be revoked in Entra.</param>
/// <param name="EffectiveRole">What the person can actually do, given the configured role source.</param>
public sealed record UserDto(
    int Id, string Email, string DisplayName, string Role, string RoleLabel, bool IsActive,
    int? DepartmentId, string? Department, int? LocationId, string? Location,
    DateTimeOffset CreatedAt, DateTimeOffset? LastSignInAt, bool LinkedToEntra,
    string? DirectoryRole, string EffectiveRole, string EffectiveRoleLabel, string? Phone, string? JobTitle,
    PersonRef? Manager = null, TechnicianAvailability Availability = TechnicianAvailability.Available, string MaxLocalRole = "Administrator");

public sealed record RoleDto(string Value, string Label, string Description, int ActiveUsers, IReadOnlyList<string> Permissions);

public sealed record AdminSettingsDto(string RoleSource, bool RolesEditableInApp, string AuthMode, int ReopenWindowDays, string TimeZone,
    long MaxAttachmentBytes, int MaxFilesPerTicket, string AttachmentScanning, bool NotificationsEnabled, bool SlaMonitorEnabled);

public sealed class ImpactRuleRequest
{
    [Required, StringLength(150, MinimumLength = 3)] public string Label { get; set; } = "";
    [Required, EnumDataType(typeof(TicketPriority))] public TicketPriority? Priority { get; set; }
    [Range(0, 100000)] public int SortOrder { get; set; }
}

public sealed record ImpactRuleDto(BusinessImpact Impact, string Label, TicketPriority Priority, string PriorityLabel, int SortOrder);

public sealed class CreateUserRequest
{
    [Required, EmailAddress, StringLength(256)] public string Email { get; set; } = "";
    [Required, StringLength(150, MinimumLength = 2)] public string DisplayName { get; set; } = "";
    [EnumDataType(typeof(AppRole))] public AppRole Role { get; set; } = AppRole.Requester;
    [Range(1, int.MaxValue)] public int? DepartmentId { get; set; }
    [Range(1, int.MaxValue)] public int? LocationId { get; set; }
}

public sealed class UpdateUserRequest
{
    [EnumDataType(typeof(AppRole))] public AppRole? Role { get; set; }
    public bool? IsActive { get; set; }
    [Range(0, int.MaxValue)] public int? DepartmentId { get; set; }
    [Range(0, int.MaxValue)] public int? LocationId { get; set; }
    /// <summary>Manager who approves this person's requests. 0 clears it.</summary>
    [Range(0, int.MaxValue)] public int? ManagerId { get; set; }
}

public sealed class ReferenceItemRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [StringLength(20)] public string? Code { get; set; }
    public bool IsActive { get; set; } = true;
    [Range(0, 100000)] public int SortOrder { get; set; }
    public bool IsProductionRelated { get; set; }
}

public sealed record ReferenceItemDto(int Id, string Name, string? Code, bool IsActive, int SortOrder, bool IsProductionRelated);

public sealed class SlaPolicyRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; set; } = "";
    [Range(1, 60 * 24 * 30)] public int FirstResponseMinutes { get; set; }
    [Range(1, 60 * 24 * 90)] public int ResolutionMinutes { get; set; }
    [Range(10, 99)] public int WarningAtPercent { get; set; } = 80;
    [Range(1, 60 * 24 * 30)] public int? EscalateIfUnassignedMinutes { get; set; }
    [StringLength(256)] public string? EscalationContact { get; set; }
    public bool NotifyImmediately { get; set; }
    [EnumDataType(typeof(SlaCalendarMode))] public SlaCalendarMode? CalendarMode { get; set; }
    public bool? PauseWhileWaitingOnRequester { get; set; }
    public bool? PauseWhilePendingApproval { get; set; }
}

public sealed record SlaPolicyDto(TicketPriority Priority, string PriorityLabel, string Name, int FirstResponseMinutes, int ResolutionMinutes,
    int WarningAtPercent, int? EscalateIfUnassignedMinutes, string? EscalationContact, bool NotifyImmediately,
    SlaCalendarMode CalendarMode = SlaCalendarMode.Continuous, bool PauseWhileWaitingOnRequester = false, bool PauseWhilePendingApproval = true);

public sealed record AuditLogDto(long Id, DateTimeOffset OccurredAt, int? ActorUserId, string? ActorName, string Action,
    string EntityType, string? EntityId, string? Details, string? IpAddress);

// ---------- Assets ----------
public sealed class AssetRequest
{
    [Required, StringLength(64, MinimumLength = 2)] public string ComputerName { get; set; } = "";
    [Required, StringLength(50, MinimumLength = 2)] public string AssetTag { get; set; } = "";
    [StringLength(100)] public string? SerialNumber { get; set; }
    [StringLength(100)] public string? Manufacturer { get; set; }
    [StringLength(100)] public string? Model { get; set; }
    [Range(1, int.MaxValue)] public int? AssignedUserId { get; set; }
    [Range(1, int.MaxValue)] public int? LocationId { get; set; }
    [Range(1, int.MaxValue)] public int? DepartmentId { get; set; }
    [StringLength(100)] public string? OperatingSystem { get; set; }
    public DateOnly? WarrantyExpiresOn { get; set; }
    public DateOnly? DeployedOn { get; set; }
    [EnumDataType(typeof(AssetStatus))] public AssetStatus Status { get; set; } = AssetStatus.Deployed;
    [StringLength(2000)] public string? Notes { get; set; }
}

public sealed record AssetDto(
    int Id, string ComputerName, string AssetTag, string? SerialNumber, string? Manufacturer, string? Model,
    PersonRef? AssignedUser, int? LocationId, string? Location, int? DepartmentId, string? Department,
    string? OperatingSystem, DateOnly? WarrantyExpiresOn, bool WarrantyExpired, DateOnly? DeployedOn, bool RefreshEligible,
    AssetStatus Status, string? Notes, DateTimeOffset UpdatedAt);

public sealed record AssetDetailDto(AssetDto Asset, IReadOnlyList<TicketSummaryDto> Tickets);
