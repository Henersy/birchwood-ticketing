using Birchwood.HelpDesk.Api.Contracts;

namespace Birchwood.HelpDesk.Tests.Infrastructure;

/// <summary>Fictional seeded people (see DevelopmentSeed).</summary>
public static class People
{
    public const string Admin = "alex.morgan";
    public const string Jordan = "jordan.lee";     // IT Staff
    public const string Sam = "sam.patel";         // IT Staff
    public const string Dana = "dana.whitfield";   // Requester
    public const string Chris = "chris.romero";    // Requester
    public const string Taylor = "taylor.nguyen";  // Requester
}

public static class Tickets
{
    public static object NewTicket(string impact = "SingleEmployeeAffected", string subject = "Outlook keeps asking for my password",
        int categoryId = 5, int locationId = 1, string? asset = null) => new
    {
        subject,
        description = "It started this morning after the restart. Tried twice already.",
        categoryId,
        locationId,
        businessImpact = impact,
        computerNameOrAssetTag = asset,
        contactInfo = "ext 2214",
    };

    public static async Task<TicketDetailDto> CreateAsync(HttpClient client, string impact = "SingleEmployeeAffected", string? asset = null) =>
        await (await client.PostJsonAsync("/api/tickets", NewTicket(impact, asset: asset))).ReadAsync<TicketDetailDto>();

    public static async Task<TicketDetailDto> GetAsync(HttpClient client, int number) =>
        await (await client.GetAsync($"/api/tickets/{number}")).ReadAsync<TicketDetailDto>();
}
