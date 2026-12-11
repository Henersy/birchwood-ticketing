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

    /// <summary>
    /// One pass. Public so tests (and an admin "run now" action later) can call it directly.
    /// Paused tickets are skipped. Warnings, breaches and each escalation rule fire once per ticket and are kept in SLA history.
    /// Returns warnings and escalations (unassigned-time and rule escalations).
    /// </summary>
    public static async Task<(int Warnings, int Escalations)> RunOnceAsync(IServiceProvider sp, CancellationToken ct)
    {
        var db = sp.GetRequiredService<HelpDeskDbContext>();
        var notify = sp.GetRequiredService<NotificationService>();
        var sla = sp.GetRequiredService<SlaService>();
        var realtime = sp.GetRequiredService<RealtimeNotifier>();
        var now = sp.GetRequiredService<TimeProvider>().GetUtcNow();
        var policies = await db.SlaPolicies.AsNoTracking().ToDictionaryAsync(p => p.Priority, ct);
        var rules = await db.EscalationRules.AsNoTracking().Where(r => r.IsActive).ToListAsync(ct);
        var open = TicketWorkflow.OpenStatuses.ToList();

        var candidates = await db.Tickets.Where(t => open.Contains(t.Status) && t.SlaPausedAt == null).ToListAsync(ct);
        if (candidates.Count == 0) return (0, 0);
        var ids = candidates.Select(t => t.Id).ToList();
        var history = (await db.SlaEvents.AsNoTracking()
                .Where(e => ids.Contains(e.TicketId) && (e.Kind == SlaEventKind.Breached || e.Kind == SlaEventKind.Escalated))
                .Select(e => new { e.TicketId, e.Kind, e.Target, e.EscalationRuleId }).ToListAsync(ct))
            .Select(e => (e.TicketId, e.Kind, e.Target, e.EscalationRuleId)).ToHashSet();
        var calendars = new Dictionary<(TicketPriority, int), WorkingCalendar?>();

        int warnings = 0, escalations = 0;
        var touched = new HashSet<Ticket>();
        foreach (var t in candidates)
        {
            if (!policies.TryGetValue(t.Priority, out var p)) continue;
            if (!calendars.TryGetValue((t.Priority, t.LocationId), out var cal))
                calendars[(t.Priority, t.LocationId)] = cal = await sla.CalendarForAsync(p, t.LocationId, ct);

            // Share of a target already used (1.0 = due now). Business-hours policies count only working time.
            double Used(DateTimeOffset due, int targetMinutes)
            {
                var left = now >= due ? -(cal?.WorkingMinutesBetween(due, now) ?? (now - due).TotalMinutes)
                                      : cal?.WorkingMinutesBetween(now, due) ?? (due - now).TotalMinutes;
                return 1 - left / Math.Max(1, targetMinutes);
            }

            if (t.SlaWarningSentAt is null && t.ResolutionDueAt is { } due && Used(due, p.ResolutionMinutes) >= p.WarningAtPercent / 100.0)
            {
                t.SlaWarningSentAt = now;
                var assignee = t.AssigneeId is { } aid ? await db.Users.FindAsync([aid], ct) : null;
                notify.SlaApproaching(t, assignee);
                if (assignee is not null) notify.InApp(assignee.Id, InAppKind.SlaWarning, $"{t.DisplayNumber} is close to its SLA deadline", t.Subject, t, staff: true);
                db.TicketActivities.Add(new TicketActivity
                {
                    TicketId = t.Id, Type = ActivityType.SlaWarning, IsInternal = true, CreatedAt = now,
                    Description = $"SLA warning: resolution due {due:yyyy-MM-dd HH:mm} UTC",
                });
                sla.Record(t, SlaEventKind.Warning, SlaTarget.Resolution, $"Resolution due {due:yyyy-MM-dd HH:mm} UTC");
                warnings++;
                touched.Add(t);
            }

            // Breach history: once per target.
            if (t.FirstResponseAt is null && t.FirstResponseDueAt is { } frDue && now > frDue && history.Add((t.Id, SlaEventKind.Breached, SlaTarget.FirstResponse, null)))
            {
                sla.Record(t, SlaEventKind.Breached, SlaTarget.FirstResponse, $"First response was due {frDue:yyyy-MM-dd HH:mm} UTC");
                touched.Add(t);
            }
            if (t.ResolutionDueAt is { } rDue && now > rDue && history.Add((t.Id, SlaEventKind.Breached, SlaTarget.Resolution, null)))
            {
                sla.Record(t, SlaEventKind.Breached, SlaTarget.Resolution, $"Resolution was due {rDue:yyyy-MM-dd HH:mm} UTC");
                touched.Add(t);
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
                touched.Add(t);
            }

            // Administrator-configured escalation rules.
            foreach (var rule in rules)
            {
                if (rule.Priority is { } rp && rp != t.Priority) continue;
                var fires = rule.Trigger switch
                {
                    EscalationTrigger.UnassignedMinutes => t.AssigneeId is null && now - t.CreatedAt >= TimeSpan.FromMinutes(rule.Threshold),
                    EscalationTrigger.FirstResponsePercent => t.FirstResponseAt is null && t.FirstResponseDueAt is { } f && Used(f, p.FirstResponseMinutes) * 100 >= rule.Threshold,
                    EscalationTrigger.ResolutionPercent => t.ResolutionDueAt is { } r && Used(r, p.ResolutionMinutes) * 100 >= rule.Threshold,
                    _ => false,
                };
                if (!fires || !history.Add((t.Id, SlaEventKind.Escalated, null, rule.Id))) continue;
                t.EscalationLevel++;
                if (rule.NotifyContact is not null) notify.Escalated(t, rule.NotifyContact);
                if (rule.NotifyAssignee && t.AssigneeId is { } a)
                    notify.InApp(a, InAppKind.Escalated, $"{t.DisplayNumber} escalated: {rule.Name}", t.Subject, t, staff: true);
                db.TicketActivities.Add(new TicketActivity
                {
                    TicketId = t.Id, Type = ActivityType.SlaWarning, IsInternal = true, CreatedAt = now,
                    Description = $"Escalated to level {t.EscalationLevel} by rule \"{rule.Name}\"",
                });
                sla.Record(t, SlaEventKind.Escalated, null, $"Rule \"{rule.Name}\"", rule.Id);
                escalations++;
                touched.Add(t);
            }
        }
        if (touched.Count > 0)
        {
            await db.SaveChangesAsync(ct);
            // Internal changes only: IT screens refresh; requesters see nothing (their timestamp doesn't move).
            foreach (var t in touched) realtime.TicketChanged(t.Number, t.RequesterId, isPublic: false);
            await realtime.FlushAsync();
        }
        return (warnings, escalations);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "SLA monitor pass failed")]
    private static partial void LogFailed(ILogger logger, Exception ex);
}
