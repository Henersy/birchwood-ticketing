using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Data;

/// <summary>
/// FICTIONAL people, sites and assets for local development and tests only.
/// Uses the reserved ".test" domain so no address can belong to a real person.
/// Never runs outside Development/Testing (see Program.cs).
/// </summary>
public static class DevelopmentSeed
{
    public const string Domain = "birchwood-demo.test";
    public static string Email(string local) => $"{local}@{Domain}";

    public static readonly (string Local, string Name, AppRole Role, string Dept, string Loc)[] People =
    [
        ("alex.morgan", "Alex Morgan", AppRole.Administrator, "Information Technology", "Columbus"),
        ("jordan.lee", "Jordan Lee", AppRole.ITStaff, "Information Technology", "Columbus"),
        ("sam.patel", "Sam Patel", AppRole.ITStaff, "Information Technology", "Norcross"),
        ("dana.whitfield", "Dana Whitfield", AppRole.Requester, "Production", "Columbus"),
        ("chris.romero", "Chris Romero", AppRole.Requester, "Shipping & Receiving", "Kenosha"),
        ("taylor.nguyen", "Taylor Nguyen", AppRole.Requester, "Quality Assurance", "Norcross"),
        // Fictional managers who approve their team's service requests (they are ordinary employees in the app).
        ("morgan.blake", "Morgan Blake", AppRole.Requester, "Production", "Columbus"),
        ("riley.chen", "Riley Chen", AppRole.Requester, "Shipping & Receiving", "Kenosha"),
        ("pat.lindqvist", "Pat Lindqvist", AppRole.Requester, "Quality Assurance", "Norcross"),
    ];

    /// <summary>Employee → manager (fictional), used by "Manager approval" stages.</summary>
    public static readonly (string Employee, string Manager)[] Managers =
    [
        ("dana.whitfield", "morgan.blake"), ("chris.romero", "riley.chen"), ("taylor.nguyen", "pat.lindqvist"),
        ("jordan.lee", "alex.morgan"), ("sam.patel", "alex.morgan"),
    ];

    public static async Task SeedAsync(HelpDeskDbContext db, TimeProvider clock, CancellationToken ct = default)
    {
        if (await db.Users.AnyAsync(ct)) return;
        var now = clock.GetUtcNow();

        (string Name, string Code)[] locations = [("Columbus", "COL"), ("Norcross", "NOR"), ("Kenosha", "KEN")];
        db.Locations.AddRange(locations.Select((l, i) => new Location { Name = l.Name, Code = l.Code, SortOrder = (i + 1) * 10 }));

        string[] departments =
        [
            "Production", "Shipping & Receiving", "Quality Assurance", "Maintenance", "Sanitation",
            "Warehouse", "Office / Administration", "Sales", "Human Resources", "Information Technology",
        ];
        db.Departments.AddRange(departments.Select((n, i) => new Department { Name = n, SortOrder = (i + 1) * 10 }));
        await db.SaveChangesAsync(ct);

        var locs = await db.Locations.ToDictionaryAsync(l => l.Name, ct);
        var depts = await db.Departments.ToDictionaryAsync(d => d.Name, ct);

        foreach (var p in People)
        {
            db.Users.Add(new User
            {
                Email = Email(p.Local), DisplayName = p.Name, RoleId = (int)p.Role,
                DepartmentId = depts[p.Dept].Id, LocationId = locs[p.Loc].Id, CreatedAt = now,
            });
        }
        await db.SaveChangesAsync(ct);
        var users = await db.Users.ToDictionaryAsync(u => u.Email, ct);
        foreach (var (employee, manager) in Managers) users[Email(employee)].ManagerId = users[Email(manager)].Id;
        // Technician skills (categories they usually handle), used only for assignment suggestions.
        var cats = await db.TicketCategories.ToDictionaryAsync(c => c.Name, c => c.Id, ct);
        void Skill(string who, params string[] names)
        {
            foreach (var n in names.Where(cats.ContainsKey)) db.TechnicianSkills.Add(new TechnicianSkill { UserId = users[Email(who)].Id, CategoryId = cats[n] });
        }
        Skill("jordan.lee", "Printer / Label Printer", "Barcode Scanner", "Production Systems", "Network / Wi-Fi");
        Skill("sam.patel", "Microsoft 365", "Active Directory / Account Access", "Computer / Laptop", "ERP Systems");
        await db.SaveChangesAsync(ct);

        db.Assets.AddRange(
            new Asset { ComputerName = "BW-COL-LBL-02", AssetTag = "BW-000231", SerialNumber = "DEMO-ZB-1182", Manufacturer = "Zebra", Model = "ZT411",
                LocationId = locs["Columbus"].Id, DepartmentId = depts["Production"].Id, Status = AssetStatus.Deployed,
                DeployedOn = new DateOnly(2021, 3, 15), WarrantyExpiresOn = new DateOnly(2024, 3, 15), CreatedAt = now, UpdatedAt = now },
            new Asset { ComputerName = "BW-COL-WS-114", AssetTag = "BW-000114", SerialNumber = "DEMO-DL-5521", Manufacturer = "Dell", Model = "OptiPlex 7010",
                AssignedUserId = users[Email("dana.whitfield")].Id, LocationId = locs["Columbus"].Id, DepartmentId = depts["Production"].Id,
                OperatingSystem = "Windows 11 Enterprise", Status = AssetStatus.Deployed,
                DeployedOn = new DateOnly(2023, 6, 1), WarrantyExpiresOn = new DateOnly(2026, 6, 1), CreatedAt = now, UpdatedAt = now },
            new Asset { ComputerName = "BW-KEN-HH-07", AssetTag = "BW-000507", SerialNumber = "DEMO-HH-0007", Manufacturer = "Honeywell", Model = "CT45",
                AssignedUserId = users[Email("chris.romero")].Id, LocationId = locs["Kenosha"].Id, DepartmentId = depts["Shipping & Receiving"].Id,
                OperatingSystem = "Android 13", Status = AssetStatus.Deployed,
                DeployedOn = new DateOnly(2024, 1, 10), WarrantyExpiresOn = new DateOnly(2027, 1, 10), CreatedAt = now, UpdatedAt = now });
        await db.SaveChangesAsync(ct);
    }
}
