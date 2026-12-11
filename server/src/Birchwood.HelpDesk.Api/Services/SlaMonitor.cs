using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Periodically checks open tickets: queues an "SLA deadline approaching" warning once a ticket passes its
/// policy's warning threshold, and escalates tickets that stay unassigned too long. Each fires once per ticket.
/// </summary>
public sealed partial class SlaMonitor(IServiceScopeFactory scopes, IOptions<SlaMonitorOptions> options, ILogger<SlaMonitor> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(10, options.Value.CheckIntervalSeconds)));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                await RunOnceAsync(scope.ServiceProvider, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogFailed(log, ex);
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>One pass. Public so tests (and an admin "run now" action later) can call it directly.</summary>
    public static async Task<(int Warnings, int Escalations)> RunOnceAsync(IServiceProvider sp, CancellationToken ct)
    {
        var db = sp.GetRequiredService<HelpDeskDbContext>();
        var notify = sp.GetRequiredService<NotificationService>();
        var now = sp.GetRequiredService<TimeProvider>().GetUtcNow();
        var policies = await db.SlaPolicies.AsNoTracking().ToDictionaryAsync(p => p.Priority, ct);
        var open = TicketWorkflow.OpenStatuses.ToList();

        var candidates = await db.Tickets
            .Where(t => open.Contains(t.Status) && ((t.SlaWarningSentAt == null && t.ResolutionDueAt != null) || (t.AssigneeId == null && t.EscalatedAt == null)))
            .ToListAsync(ct);

        int warnings = 0, escalations = 0;
        foreach (var t in candidates)
        {
            if (!policies.TryGetValue(t.Priority, out var p)) continue;

            if (t.SlaWarningSentAt is null && t.ResolutionDueAt is { } due)
            {
                var start = due.AddMinutes(-p.ResolutionMinutes);
                var threshold = start + (due - start) * (p.WarningAtPercent / 100.0);
                if (now >= threshold)
                {
                    t.SlaWarningSentAt = now;
                    var assignee = t.AssigneeId is { } aid ? await db.Users.FindAsync([aid], ct) : null;
                    notify.SlaApproaching(t, assignee);
                    db.TicketActivities.Add(new TicketActivity
                    {
                        TicketId = t.Id, Type = ActivityType.SlaWarning, IsInternal = true, CreatedAt = now,
                        Description = $"SLA warning: resolution due {due:yyyy-MM-dd HH:mm} UTC",
                    });
                    warnings++;
                }
            }

            if (t.AssigneeId is null && t.EscalatedAt is null && p.EscalateIfUnassignedMinutes is { } mins && now - t.CreatedAt >= TimeSpan.FromMinutes(mins))
            {
                t.EscalatedAt = now;
                notify.Escalated(t, p.EscalationContact);
                db.TicketActivities.Add(new TicketActivity
                {
                    TicketId = t.Id, Type = ActivityType.SlaWarning, IsInternal = true, CreatedAt = now,
                    Description = $"Escalated: still unassigned after {mins} minutes",
                });
                escalations++;
            }
        }
        if (warnings + escalations > 0) await db.SaveChangesAsync(ct);
        return (warnings, escalations);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "SLA monitor pass failed")]
    private static partial void LogFailed(ILogger logger, Exception ex);
}
