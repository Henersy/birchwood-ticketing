using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Data;

/// <summary>
/// Reference data needed in every environment, applied through migrations.
/// Locations and departments are company-specific, so they are NOT seeded here: Administrators add them
/// (the development seed adds fictional ones).
/// </summary>
internal static class ReferenceData
{
    public static void Seed(ModelBuilder b)
    {
        b.Entity<Role>().HasData(
            new Role { Id = (int)AppRole.Requester, Name = "Requester", Description = "Submit tickets, view own tickets, upload screenshots, reply to IT." },
            new Role { Id = (int)AppRole.ITStaff, Name = "IT Staff", Description = "View and work all tickets, assign, internal notes, resolve, view assets." },
            new Role { Id = (int)AppRole.Administrator, Name = "Administrator", Description = "All IT Staff permissions plus users, roles, reference data, SLA, audit and reports." });

        string[] production = ["Printer / Label Printer", "Barcode Scanner", "Production Systems"];
        string[] categories =
        [
            "Computer / Laptop", "Printer / Label Printer", "Barcode Scanner", "Production Systems", "Microsoft 365",
            "Active Directory / Account Access", "Network / Wi-Fi", "Security Cameras", "ERP Systems", "Mobile Devices",
            "Hardware Requests", "Software Requests", "Other",
        ];
        b.Entity<TicketCategory>().HasData(categories.Select((name, i) => new TicketCategory
        {
            Id = i + 1, Name = name, SortOrder = (i + 1) * 10, IsActive = true, IsProductionRelated = production.Contains(name),
        }));

        // Starting suggestions only: Administrators change them under Administration > Priority rules.
        b.Entity<ImpactPriorityRule>().HasData(
            new ImpactPriorityRule { Impact = BusinessImpact.ProductionOrShippingStopped, Label = "Production or shipping is stopped", Priority = TicketPriority.P1Critical, SortOrder = 10 },
            new ImpactPriorityRule { Impact = BusinessImpact.SiteWideOutage, Label = "Major outage affecting a whole site", Priority = TicketPriority.P1Critical, SortOrder = 20 },
            new ImpactPriorityRule { Impact = BusinessImpact.MultipleEmployeesAffected, Label = "Several people or a whole area can't work normally", Priority = TicketPriority.P2High, SortOrder = 30 },
            new ImpactPriorityRule { Impact = BusinessImpact.SingleEmployeeAffected, Label = "Only me (or one person) is affected", Priority = TicketPriority.P3Medium, SortOrder = 40 },
            new ImpactPriorityRule { Impact = BusinessImpact.GeneralRequest, Label = "General request or question, not urgent", Priority = TicketPriority.P4Low, SortOrder = 50 });

        // Starting targets (placeholders until IT management confirms them); Administrators change them in the app.
        b.Entity<SlaPolicy>().HasData(
            new SlaPolicy { Id = 1, Priority = TicketPriority.P1Critical, Name = "P1 Critical: production/shipping stopped or site-wide outage",
                FirstResponseMinutes = 15, ResolutionMinutes = 4 * 60, WarningAtPercent = 50, EscalateIfUnassignedMinutes = 10, NotifyImmediately = true },
            new SlaPolicy { Id = 2, Priority = TicketPriority.P2High, Name = "P2 High: significant disruption or multiple employees",
                FirstResponseMinutes = 60, ResolutionMinutes = 8 * 60, WarningAtPercent = 75, EscalateIfUnassignedMinutes = 60 },
            new SlaPolicy { Id = 3, Priority = TicketPriority.P3Medium, Name = "P3 Medium: individual employee issue",
                FirstResponseMinutes = 4 * 60, ResolutionMinutes = 3 * 24 * 60, WarningAtPercent = 80 },
            new SlaPolicy { Id = 4, Priority = TicketPriority.P4Low, Name = "P4 Low: general or non-urgent request",
                FirstResponseMinutes = 24 * 60, ResolutionMinutes = 10 * 24 * 60, WarningAtPercent = 80 });
    }
}
