using System.Text.Json;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Birchwood.HelpDesk.Api.Data;

/// <summary>Who is making the current change. Filled per request (or "system" for background jobs).</summary>
public sealed class AuditContext
{
    public int? UserId { get; set; }
    public string? UserName { get; set; }
    public string? IpAddress { get; set; }
    public string? CorrelationId { get; set; }
}

public class HelpDeskDbContext(DbContextOptions<HelpDeskDbContext> options, AuditContext audit, TimeProvider clock) : DbContext(options)
{
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Location> Locations => Set<Location>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<TicketCategory> TicketCategories => Set<TicketCategory>();
    public DbSet<SlaPolicy> SlaPolicies => Set<SlaPolicy>();
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<TicketComment> TicketComments => Set<TicketComment>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<TicketActivity> TicketActivities => Set<TicketActivity>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ImpactPriorityRule> ImpactPriorityRules => Set<ImpactPriorityRule>();
    public DbSet<SavedView> SavedViews => Set<SavedView>();
    public DbSet<TicketLink> TicketLinks => Set<TicketLink>();
    public DbSet<TicketWatcher> TicketWatchers => Set<TicketWatcher>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<TicketTag> TicketTags => Set<TicketTag>();
    public DbSet<TicketTemplate> TicketTemplates => Set<TicketTemplate>();
    public DbSet<ReplyTemplate> ReplyTemplates => Set<ReplyTemplate>();
    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<IncidentLocation> IncidentLocations => Set<IncidentLocation>();
    public DbSet<IncidentUpdate> IncidentUpdates => Set<IncidentUpdate>();
    public DbSet<ServiceRequestType> ServiceRequestTypes => Set<ServiceRequestType>();
    public DbSet<ApprovalStageDefinition> ApprovalStageDefinitions => Set<ApprovalStageDefinition>();
    public DbSet<TicketApproval> TicketApprovals => Set<TicketApproval>();
    public DbSet<BusinessHoursSchedule> BusinessHoursSchedules => Set<BusinessHoursSchedule>();
    public DbSet<BusinessHoursDay> BusinessHoursDays => Set<BusinessHoursDay>();
    public DbSet<Holiday> Holidays => Set<Holiday>();
    public DbSet<EscalationRule> EscalationRules => Set<EscalationRule>();
    public DbSet<SlaEvent> SlaEvents => Set<SlaEvent>();
    public DbSet<TechnicianSkill> TechnicianSkills => Set<TechnicianSkill>();
    public DbSet<FavoriteTicket> FavoriteTickets => Set<FavoriteTicket>();
    public DbSet<RecentTicket> RecentTickets => Set<RecentTicket>();
    public DbSet<UserNotification> UserNotifications => Set<UserNotification>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

    internal const string TicketNumberSequence = "TicketNumbers";
    internal const string IncidentNumberSequence = "IncidentNumbers";

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var b = modelBuilder;
        b.HasSequence<int>(TicketNumberSequence).StartsAt(10001).IncrementsBy(1);
        b.HasSequence<int>(IncidentNumberSequence).StartsAt(1001).IncrementsBy(1);

        b.Entity<Role>().HasIndex(r => r.Name).IsUnique();

        b.Entity<User>(e =>
        {
            e.HasIndex(u => u.Email).IsUnique();
            e.HasIndex(u => u.EntraObjectId).IsUnique().HasFilter("[EntraObjectId] IS NOT NULL");
            e.HasOne(u => u.Manager).WithMany().HasForeignKey(u => u.ManagerId);
        });

        b.Entity<Location>().HasIndex(x => x.Name).IsUnique();
        b.Entity<Department>().HasIndex(x => x.Name).IsUnique();
        b.Entity<TicketCategory>().HasIndex(x => x.Name).IsUnique();
        b.Entity<SlaPolicy>().HasIndex(x => x.Priority).IsUnique();

        b.Entity<Ticket>(e =>
        {
            e.Property(t => t.Number).HasDefaultValueSql($"NEXT VALUE FOR {TicketNumberSequence}");
            e.HasIndex(t => t.Number).IsUnique();
            e.HasIndex(t => new { t.Status, t.AssigneeId });
            e.HasIndex(t => t.RequesterId);
            e.HasIndex(t => t.CreatedAt);
            e.HasIndex(t => t.UpdatedAt);
            e.HasOne(t => t.Requester).WithMany().HasForeignKey(t => t.RequesterId);
            e.HasOne(t => t.Assignee).WithMany().HasForeignKey(t => t.AssigneeId);
            e.HasOne(t => t.ParentTicket).WithMany().HasForeignKey(t => t.ParentTicketId);
            e.HasOne(t => t.MergedIntoTicket).WithMany().HasForeignKey(t => t.MergedIntoTicketId);
            e.HasIndex(t => t.PublicUpdatedAt);
            e.HasIndex(t => t.IncidentId);
            e.HasIndex(t => t.ParentTicketId);
            e.Ignore(t => t.DisplayNumber);
        });

        // ---------- Phase 3 ----------
        b.Entity<TicketLink>(e =>
        {
            e.HasOne(l => l.Ticket).WithMany().HasForeignKey(l => l.TicketId);
            e.HasOne(l => l.RelatedTicket).WithMany().HasForeignKey(l => l.RelatedTicketId);
            e.HasIndex(l => new { l.TicketId, l.RelatedTicketId }).IsUnique();
            e.HasIndex(l => l.RelatedTicketId);
        });
        b.Entity<TicketWatcher>().HasKey(w => new { w.TicketId, w.UserId });
        b.Entity<Tag>().HasIndex(t => t.Name).IsUnique();
        b.Entity<TicketTag>().HasKey(t => new { t.TicketId, t.TagId });
        b.Entity<ReplyTemplate>().HasIndex(t => t.OwnerId);
        b.Entity<Incident>(e =>
        {
            e.Property(i => i.Number).HasDefaultValueSql($"NEXT VALUE FOR {IncidentNumberSequence}");
            e.HasIndex(i => i.Number).IsUnique();
            e.HasIndex(i => i.Status);
            e.Ignore(i => i.DisplayNumber);
        });
        b.Entity<IncidentLocation>().HasKey(x => new { x.IncidentId, x.LocationId });
        b.Entity<IncidentUpdate>().HasIndex(u => new { u.IncidentId, u.CreatedAt });
        b.Entity<ServiceRequestType>().HasIndex(t => t.Key).IsUnique();
        b.Entity<ApprovalStageDefinition>().HasIndex(s => new { s.RequestTypeId, s.StageOrder });
        b.Entity<TicketApproval>(e =>
        {
            e.HasIndex(a => new { a.TicketId, a.StageOrder });
            e.HasIndex(a => new { a.ApproverId, a.Decision });
        });
        b.Entity<BusinessHoursDay>().HasIndex(d => new { d.ScheduleId, d.DayOfWeek });
        b.Entity<Holiday>().HasIndex(h => new { h.ScheduleId, h.Date }).IsUnique();
        b.Entity<SlaEvent>().HasIndex(e => new { e.TicketId, e.Kind });
        b.Entity<SlaEvent>().HasIndex(e => e.OccurredAt);
        b.Entity<TechnicianSkill>().HasKey(s => new { s.UserId, s.CategoryId });
        b.Entity<FavoriteTicket>().HasKey(f => new { f.UserId, f.TicketId });
        b.Entity<RecentTicket>().HasKey(r => new { r.UserId, r.TicketId });
        b.Entity<RecentTicket>().HasIndex(r => new { r.UserId, r.ViewedAt });
        b.Entity<UserNotification>().HasIndex(n => new { n.UserId, n.ReadAt, n.Id });
        b.Entity<AppSetting>().HasKey(s => s.Key);

        b.Entity<TicketComment>().HasIndex(c => new { c.TicketId, c.CreatedAt });
        b.Entity<TicketActivity>().HasIndex(a => new { a.TicketId, a.CreatedAt });
        b.Entity<Attachment>().HasIndex(a => a.TicketId);
        b.Entity<Notification>().HasIndex(n => new { n.Status, n.CreatedAt });

        b.Entity<Asset>(e =>
        {
            e.HasIndex(a => a.AssetTag).IsUnique();
            e.HasIndex(a => a.ComputerName);
            e.HasIndex(a => a.SerialNumber);
        });

        b.Entity<ImpactPriorityRule>(e =>
        {
            e.HasKey(x => x.Impact);
            e.Property(x => x.Impact).ValueGeneratedNever();
        });
        b.Entity<SavedView>().HasIndex(v => new { v.OwnerId, v.Name }).IsUnique();

        b.Entity<AuditLog>(e =>
        {
            e.HasIndex(a => a.OccurredAt);
            e.HasIndex(a => new { a.EntityType, a.EntityId });
            e.HasIndex(a => a.ActorUserId);
        });

        ReferenceData.Seed(b);

        // No cascading deletes anywhere: history must never disappear as a side effect. (Runs last so it covers every relationship.)
        foreach (var fk in b.Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()))
            fk.DeleteBehavior = DeleteBehavior.Restrict;
    }

    // ---------- Automatic audit trail ----------

    public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
        throw new NotSupportedException("Use SaveChangesAsync so audit entries are written in the same transaction.");

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var pending = ChangeTracker.Entries()
            .Where(e => e.Entity is IAudited && e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .Select(e => (Entry: e, State: e.State, Before: e.State == EntityState.Added ? null : Describe(e, e.State)))
            .ToList();

        if (pending.Count == 0) return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);

        var ownTx = Database.CurrentTransaction is null && Database.IsRelational()
            ? await Database.BeginTransactionAsync(cancellationToken) : null;
        try
        {
            var result = await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
            var now = clock.GetUtcNow();
            foreach (var (entry, state, before) in pending)
            {
                AuditLogs.Add(new AuditLog
                {
                    OccurredAt = now,
                    ActorUserId = audit.UserId,
                    ActorName = audit.UserName ?? "system",
                    Action = state.ToString(),
                    EntityType = entry.Metadata.ClrType.Name,
                    EntityId = string.Join(",", entry.Metadata.FindPrimaryKey()!.Properties.Select(p => entry.Property(p.Name).CurrentValue)),
                    Details = state == EntityState.Added ? Describe(entry, EntityState.Added) : before,
                    IpAddress = audit.IpAddress,
                    CorrelationId = audit.CorrelationId,
                });
            }
            await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
            if (ownTx is not null) await ownTx.CommitAsync(cancellationToken);
            return result;
        }
        finally
        {
            if (ownTx is not null) await ownTx.DisposeAsync();
        }
    }

    /// <summary>Writes a security or business event that is not a plain row change (sign-in, access denied, download...).</summary>
    public void AddAuditEvent(string action, string entityType, string? entityId, object? details = null) =>
        AuditLogs.Add(new AuditLog
        {
            OccurredAt = clock.GetUtcNow(),
            ActorUserId = audit.UserId,
            ActorName = audit.UserName ?? "system",
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Details = details is null ? null : JsonSerializer.Serialize(details),
            IpAddress = audit.IpAddress,
            CorrelationId = audit.CorrelationId,
        });

    private const int MaxAuditValueLength = 1000;

    private static string Describe(EntityEntry e, EntityState state)
    {
        var props = e.Properties.Where(p => p.Metadata.Name != nameof(Ticket.RowVersion));
        object? Clip(object? v) => v is string s && s.Length > MaxAuditValueLength ? s[..MaxAuditValueLength] + "…" : v;

        Dictionary<string, object?> data = state switch
        {
            EntityState.Modified => props
                .Where(p => p.IsModified && !Equals(p.OriginalValue, p.CurrentValue))
                .ToDictionary(p => p.Metadata.Name, p => (object?)new { old = Clip(p.OriginalValue), @new = Clip(p.CurrentValue) }),
            EntityState.Deleted => props.ToDictionary(p => p.Metadata.Name, p => Clip(p.OriginalValue)),
            _ => props.Where(p => p.CurrentValue is not null).ToDictionary(p => p.Metadata.Name, p => Clip(p.CurrentValue)),
        };
        return JsonSerializer.Serialize(data);
    }
}
