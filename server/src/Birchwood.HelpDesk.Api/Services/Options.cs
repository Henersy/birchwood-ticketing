namespace Birchwood.HelpDesk.Api.Services;

public sealed class HelpDeskOptions
{
    /// <summary>How long after resolution a requester may reopen their ticket.</summary>
    public int ReopenWindowDays { get; set; } = 14;
    /// <summary>Computers deployed longer than this are flagged as eligible for refresh.</summary>
    public int AssetRefreshYears { get; set; } = 5;
    /// <summary>Time zone used for "resolved today" and reports (IANA or Windows id).</summary>
    public string TimeZone { get; set; } = "America/Chicago";
}

public sealed class AttachmentOptions
{
    /// <summary>Folder for uploaded files. Must be OUTSIDE the web root. Relative paths are under the app's content root.</summary>
    public string StoragePath { get; set; } = "App_Data/attachments";
    public long MaxFileBytes { get; set; } = 10 * 1024 * 1024;
    public int MaxFilesPerTicket { get; set; } = 20;
}

public sealed class NotificationOptions
{
    /// <summary>
    /// Master switch. While false, notifications are recorded as "Suppressed" and nothing is sent.
    /// Must stay false until Microsoft Graph permissions are approved and configured.
    /// </summary>
    public bool Enabled { get; set; }
    /// <summary>IT team mailbox or distribution list that receives new-ticket notices.</summary>
    public string? ITTeamAddress { get; set; }
    /// <summary>Teams channel for P1 critical incidents (a name/identifier from configuration).</summary>
    public string? CriticalIncidentTeamsChannel { get; set; }
}

public sealed class SlaMonitorOptions
{
    public bool Enabled { get; set; } = true;
    public int CheckIntervalSeconds { get; set; } = 60;
}

public sealed class RateLimitOptions
{
    public int RequestsPerMinute { get; set; } = 300;
    public int WritesPerMinute { get; set; } = 30;
    public int UploadsPerMinute { get; set; } = 10;
}
