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
    public AttachmentScannerOptions Scanner { get; set; } = new();
}

public enum AttachmentScannerMode
{
    /// <summary>No scanning by the app (development). Server antivirus may still scan the storage folder.</summary>
    None = 0,
    /// <summary>Run a command-line scanner on each upload before it is stored, e.g. Microsoft Defender's MpCmdRun.exe.</summary>
    Command = 1,
}

public sealed class AttachmentScannerOptions
{
    public AttachmentScannerMode Mode { get; set; } = AttachmentScannerMode.None;
    /// <summary>When true the app refuses to start unless a scanner is configured. Recommended for production.</summary>
    public bool Required { get; set; }
    /// <summary>Full path of the scanner, e.g. C:\Program Files\Windows Defender\MpCmdRun.exe.</summary>
    public string? Command { get; set; }
    /// <summary>Arguments, one per item; "{file}" is replaced with the uploaded file's path. Passed without a shell.</summary>
    public string[] Arguments { get; set; } = [];
    /// <summary>Exit codes that mean "no threat found". MpCmdRun: 0.</summary>
    public int[] CleanExitCodes { get; set; } = [0];
    /// <summary>Exit codes that mean "threat found". MpCmdRun: 2. Any other code is a scanner error and the upload is refused.</summary>
    public int[] InfectedExitCodes { get; set; } = [2];
    public int TimeoutSeconds { get; set; } = 60;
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
