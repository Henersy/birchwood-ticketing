using System.Text.Json;
using Birchwood.HelpDesk.Api.Domain;

namespace Birchwood.HelpDesk.Api.Data;

public static class AppSettingKeys
{
    /// <summary>"true" = new tickets are assigned to the top assignment suggestion. Off unless an Administrator turns it on.</summary>
    public const string AutoAssign = "Assignment.AutoAssign";
}

/// <summary>One field on a catalog request form.</summary>
public sealed record CatalogField(string Key, string Label, string Type, bool Required = false, string[]? Options = null, string? Help = null);

/// <summary>
/// DEMONSTRATION DEFAULTS for the service catalog: request types, their form fields and approval stages.
/// They are examples for review, not confirmed Birchwood Foods policy; Administrators change them in the app.
/// No request type performs any action on company systems: IT fulfils every request by hand.
/// </summary>
public static class ServiceCatalogDefaults
{
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };

    public sealed record Stage(string Name, ApproverKind Kind);
    public sealed record TypeDef(string Key, string Name, string Description, string Icon, int CategoryId, BusinessImpact Impact,
        CatalogField[] Fields, Stage[] Stages, string Fulfilment);

    private static readonly Stage Manager = new("Manager approval", ApproverKind.Manager);
    private const string Manual = "IT completes this request by hand after any approvals. The help desk never changes accounts, permissions or devices on its own.";

    // Category ids from ReferenceData: 1 Computer/Laptop, 2 Printer, 5 Microsoft 365, 6 Account Access, 7 Network, 10 Mobile, 11 Hardware, 12 Software.
    public static readonly TypeDef[] Types =
    [
        new("password-reset", "Password reset help", "Locked out or forgot your password. IT will verify who you are before resetting it.", "key-round", 6, BusinessImpact.SingleEmployeeAffected,
            [new("account", "Which account?", "select", true, ["Windows / computer sign-in", "Microsoft 365 email", "ERP", "Other"]),
             new("callback", "Phone number IT can call you back on", "text", true, Help: "IT confirms your identity by phone. Never put a password in a ticket.")],
            [], "IT verifies your identity by phone before helping. Never send a password in a ticket."),
        new("new-employee", "New employee setup", "Accounts, computer and access for someone starting at Birchwood.", "user-plus", 6, BusinessImpact.GeneralRequest,
            [new("employeeName", "New employee's full name", "text", true), new("startDate", "Start date", "date", true),
             new("jobTitle", "Job title", "text", true), new("needsComputer", "Needs a computer", "checkbox"),
             new("needsEmail", "Needs a Microsoft 365 mailbox", "checkbox"), new("systems", "Systems and shared folders they need", "textarea")],
            [Manager, new("IT approval", ApproverKind.AnyAdministrator)], Manual),
        new("offboarding", "Employee offboarding", "Someone is leaving: plan account removal and equipment return.", "user-minus", 6, BusinessImpact.GeneralRequest,
            [new("employeeName", "Employee's full name", "text", true), new("lastDay", "Last working day", "date", true),
             new("mailbox", "What should happen to their email?", "select", true, ["Forward to their manager", "Keep for 30 days, then remove", "Ask HR"]),
             new("equipment", "Equipment to collect", "textarea")],
            [Manager, new("IT approval", ApproverKind.AnyAdministrator)],
            "IT disables accounts and collects equipment by hand on the agreed date. Nothing is changed automatically."),
        new("computer-replacement", "Computer replacement", "Your computer is old, broken or too slow for your work.", "monitor", 1, BusinessImpact.SingleEmployeeAffected,
            [new("assetTag", "Current computer name or asset tag", "text", true), new("reason", "Why does it need replacing?", "textarea", true)],
            [Manager], Manual),
        new("software-install", "Software installation", "Install an approved program on your computer.", "package", 12, BusinessImpact.GeneralRequest,
            [new("software", "Software name and version", "text", true), new("computer", "Computer name or asset tag", "text", true),
             new("reason", "What do you need it for?", "textarea", true)],
            [Manager], Manual),
        new("hardware-request", "Hardware request", "Monitor, keyboard, headset, label printer or other equipment.", "hard-drive", 11, BusinessImpact.GeneralRequest,
            [new("item", "What do you need?", "text", true), new("quantity", "How many?", "text"), new("reason", "Why?", "textarea", true)],
            [Manager], Manual),
        new("printer-setup", "Printer setup", "Connect your computer to an office or label printer.", "printer", 2, BusinessImpact.SingleEmployeeAffected,
            [new("printer", "Printer name or location", "text", true), new("computer", "Your computer name or asset tag", "text")],
            [], Manual),
        new("shared-folder", "Shared folder access", "Get access to a department's shared folder.", "folder-lock", 6, BusinessImpact.GeneralRequest,
            [new("folder", "Folder path or name", "text", true), new("access", "Access needed", "select", true, ["Read only", "Read and change"]),
             new("reason", "Why do you need it?", "textarea", true)],
            [Manager, new("Data owner / IT approval", ApproverKind.AnyAdministrator)], Manual),
        new("m365-access", "Microsoft 365 access", "Teams, SharePoint, a shared mailbox or another Microsoft 365 app.", "mail", 5, BusinessImpact.GeneralRequest,
            [new("service", "What do you need access to?", "text", true), new("reason", "Why?", "textarea", true)],
            [Manager], Manual),
        new("distribution-group", "Distribution list membership", "Join or leave an email distribution list.", "users", 5, BusinessImpact.GeneralRequest,
            [new("group", "Distribution list name", "text", true), new("action", "Join or leave?", "select", true, ["Join", "Leave"])],
            [Manager], Manual),
        new("network-access", "Network access", "Wi-Fi, VPN or a network port for a device.", "wifi", 7, BusinessImpact.GeneralRequest,
            [new("accessType", "Type of access", "select", true, ["Wi-Fi", "VPN (remote access)", "Network port for a device"]),
             new("device", "Device name or asset tag", "text"), new("reason", "Why do you need it?", "textarea", true)],
            [Manager, new("IT security approval", ApproverKind.AnyAdministrator)], Manual),
        new("mobile-device", "Mobile device setup", "Set up a company phone, tablet or handheld scanner.", "smartphone", 10, BusinessImpact.GeneralRequest,
            [new("device", "Device type", "select", true, ["Company phone", "Tablet", "Handheld scanner"]),
             new("apps", "Apps or email needed", "textarea")],
            [Manager], Manual),
    ];
}
