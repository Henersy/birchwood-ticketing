using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Birchwood.HelpDesk.Api.Data;

/// <summary>Used only by "dotnet ef" to create migrations. Adding a migration does not connect to a database.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<HelpDeskDbContext>
{
    public HelpDeskDbContext CreateDbContext(string[] args)
    {
        var cs = Environment.GetEnvironmentVariable("ConnectionStrings__HelpDesk")
                 ?? "Server=localhost;Database=BirchwoodHelpDesk_Design;Integrated Security=true;TrustServerCertificate=true";
        var options = new DbContextOptionsBuilder<HelpDeskDbContext>().UseSqlServer(cs).Options;
        return new HelpDeskDbContext(options, new AuditContext(), TimeProvider.System);
    }
}
