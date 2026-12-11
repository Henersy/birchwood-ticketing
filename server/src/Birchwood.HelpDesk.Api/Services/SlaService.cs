using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Birchwood.HelpDesk.Api.Services;

/// <summary>
/// Working-time arithmetic for SLA targets. A null schedule (or one with no working days) means continuous, 24/7 time.
/// Pure and deterministic so it can be unit-tested without a database.
/// </summary>
public sealed class WorkingCalendar
{
    private readonly TimeZoneInfo _tz;
    private readonly Dictionary<DayOfWeek, (int Start, int End)[]> _days;
    private readonly HashSet<DateOnly> _holidays;
    private const int MaxDaysScanned = 3 * 366;

    public WorkingCalendar(TimeZoneInfo tz, IEnumerable<(DayOfWeek Day, int Start, int End)> windows, IEnumerable<DateOnly> holidays)
    {
        _tz = tz;
        _days = windows.Where(w => w.End > w.Start).GroupBy(w => w.Day)
            .ToDictionary(g => g.Key, g => g.Select(w => (Math.Clamp(w.Start, 0, 1440), Math.Clamp(w.End, 0, 1440))).OrderBy(w => w.Item1).ToArray());
        _holidays = [.. holidays];
    }

    public bool HasWorkingTime => _days.Count > 0;

    /// <summary>The moment that is <paramref name="minutes"/> working minutes after <paramref name="start"/>.</summary>
    public DateTimeOffset AddWorkingMinutes(DateTimeOffset start, int minutes)
    {
        if (!HasWorkingTime) return start.AddMinutes(minutes);
        var remaining = (double)minutes;
        var local = TimeZoneInfo.ConvertTime(start, _tz).DateTime;
        for (var day = 0; day < MaxDaysScanned; day++)
        {
            var date = DateOnly.FromDateTime(local.Date.AddDays(day));
            foreach (var (s, e) in WindowsOn(date))
            {
                var windowStart = date.ToDateTime(TimeOnly.MinValue).AddMinutes(s);
                var windowEnd = date.ToDateTime(TimeOnly.MinValue).AddMinutes(e);
                var from = windowStart > local ? windowStart : local;
                if (from >= windowEnd) continue;
                var available = (windowEnd - from).TotalMinutes;
                if (remaining <= available) return ToUtc(from.AddMinutes(remaining));
                remaining -= available;
            }
        }
        return start.AddMinutes(minutes); // no working time found within three years: fall back to calendar time
    }

    /// <summary>Working minutes between two moments (0 if <paramref name="to"/> is not after <paramref name="from"/>).</summary>
    public double WorkingMinutesBetween(DateTimeOffset from, DateTimeOffset to)
    {
        if (to <= from) return 0;
        if (!HasWorkingTime) return (to - from).TotalMinutes;
        var a = TimeZoneInfo.ConvertTime(from, _tz).DateTime;
        var b = TimeZoneInfo.ConvertTime(to, _tz).DateTime;
        double total = 0;
        for (var date = DateOnly.FromDateTime(a.Date); date <= DateOnly.FromDateTime(b.Date) && total >= 0; date = date.AddDays(1))
        {
            foreach (var (s, e) in WindowsOn(date))
            {
                var ws = date.ToDateTime(TimeOnly.MinValue).AddMinutes(s);
                var we = date.ToDateTime(TimeOnly.MinValue).AddMinutes(e);
                var start = ws > a ? ws : a;
                var end = we < b ? we : b;
                if (end > start) total += (end - start).TotalMinutes;
            }
        }
        return total;
    }

    private (int, int)[] WindowsOn(DateOnly date) =>
        _holidays.Contains(date) ? [] : _days.TryGetValue(date.DayOfWeek, out var w) ? w : [];

    private DateTimeOffset ToUtc(DateTime local)
    {
        var unspecified = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        // Times that don't exist (clocks going forward) are moved to the next valid minute.
        while (_tz.IsInvalidTime(unspecified)) unspecified = unspecified.AddMinutes(1);
        return new DateTimeOffset(unspecified, _tz.GetUtcOffset(unspecified)).ToUniversalTime();
    }
}

/// <summary>
/// Calculates and maintains SLA due dates: which calendar applies (24/7 or the location's business hours),
/// pausing while waiting on the requester or an approval (when the policy says so), and the SLA history.
/// </summary>
public sealed class SlaService(HelpDeskDbContext db, TimeProvider clock)
{
    /// <summary>The calendar for a priority at a location: null for continuous (24/7) policies.</summary>
    public async Task<WorkingCalendar?> CalendarForAsync(SlaPolicy policy, int locationId, CancellationToken ct)
    {
        if (policy.CalendarMode == SlaCalendarMode.Continuous) return null;
        var scheduleId = await db.Locations.Where(l => l.Id == locationId).Select(l => l.BusinessHoursScheduleId).FirstOrDefaultAsync(ct)
                         ?? await db.BusinessHoursSchedules.Where(s => s.IsDefault).Select(s => (int?)s.Id).FirstOrDefaultAsync(ct);
        if (scheduleId is null) return null;
        var schedule = await db.BusinessHoursSchedules.AsNoTracking().Include(s => s.Days).Include(s => s.Holidays)
            .FirstAsync(s => s.Id == scheduleId, ct);
        return new WorkingCalendar(FindZone(schedule.TimeZone), schedule.Days.Select(d => (d.DayOfWeek, d.StartMinute, d.EndMinute)),
            schedule.Holidays.Select(h => h.Date));
    }

    public static TimeZoneInfo FindZone(string id)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException) { return TimeZoneInfo.Utc; }
    }

    /// <summary>Sets due dates from the policy, counting from <paramref name="from"/>. Returns the policy (null if none).</summary>
    public async Task<SlaPolicy?> ApplyAsync(Ticket t, DateTimeOffset from, CancellationToken ct, bool resolutionOnly = false)
    {
        var policy = await db.SlaPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.Priority == t.Priority, ct);
        if (policy is null) return null;
        var cal = await CalendarForAsync(policy, t.LocationId, ct);
        if (!resolutionOnly)
            t.FirstResponseDueAt = cal?.AddWorkingMinutes(t.CreatedAt, policy.FirstResponseMinutes) ?? t.CreatedAt.AddMinutes(policy.FirstResponseMinutes);
        t.ResolutionDueAt = cal?.AddWorkingMinutes(from, policy.ResolutionMinutes) ?? from.AddMinutes(policy.ResolutionMinutes);
        t.SlaWarningSentAt = null;
        // A ticket that is (re)started while it should be paused starts paused.
        if (t.SlaPausedAt is not null) t.SlaPausedAt = clock.GetUtcNow();
        return policy;
    }

    /// <summary>
    /// Pauses or resumes the SLA clock after a status or approval change. While paused, a ticket is never overdue.
    /// On resume, due dates move forward by the working time that was left when the clock stopped.
    /// </summary>
    public async Task SyncPauseAsync(Ticket t, CancellationToken ct)
    {
        var policy = await db.SlaPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.Priority == t.Priority, ct);
        var now = clock.GetUtcNow();
        var shouldPause = policy is not null && TicketWorkflow.IsOpen(t.Status) &&
                          ((policy.PauseWhileWaitingOnRequester && t.Status == TicketStatus.WaitingOnRequester) ||
                           (policy.PauseWhilePendingApproval && t.ApprovalState == ApprovalState.Pending));
        if (shouldPause && t.SlaPausedAt is null)
        {
            t.SlaPausedAt = now;
            Record(t, SlaEventKind.Paused, null, t.ApprovalState == ApprovalState.Pending ? "Waiting for approval" : "Waiting on the requester");
        }
        else if (!shouldPause && t.SlaPausedAt is { } pausedAt)
        {
            var cal = policy is null ? null : await CalendarForAsync(policy, t.LocationId, ct);
            DateTimeOffset Shift(DateTimeOffset due)
            {
                if (due <= pausedAt) return due; // already late when paused: stays late
                var left = cal?.WorkingMinutesBetween(pausedAt, due) ?? (due - pausedAt).TotalMinutes;
                return cal?.AddWorkingMinutes(now, (int)Math.Ceiling(left)) ?? now.AddMinutes(left);
            }
            if (t.FirstResponseAt is null && t.FirstResponseDueAt is { } f) t.FirstResponseDueAt = Shift(f);
            if (t.ResolutionDueAt is { } r) t.ResolutionDueAt = Shift(r);
            t.SlaPausedAt = null;
            Record(t, SlaEventKind.Resumed, null, $"Clock resumed after {Math.Round((now - pausedAt).TotalMinutes)} minutes");
        }
    }

    public void Record(Ticket t, SlaEventKind kind, SlaTarget? target, string? detail, int? ruleId = null) =>
        db.SlaEvents.Add(new SlaEvent
        {
            Ticket = t.Id == 0 ? t : null, TicketId = t.Id, Kind = kind, Target = target, EscalationRuleId = ruleId,
            Detail = detail is { Length: > 300 } ? detail[..300] : detail, OccurredAt = clock.GetUtcNow(),
        });
}
