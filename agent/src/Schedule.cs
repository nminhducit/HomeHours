using System;
using System.Linq;

namespace HomeHours;

public enum Mode { Study, Play, Extra, Locked }

/// <summary>What the child may do now, for how many more minutes, and if nothing, why.</summary>
sealed class Verdict(Mode mode, double minutesLeft, string reason = "")
{
    public readonly Mode Mode = mode;
    public readonly double MinutesLeft = minutesLeft;
    public readonly string Reason = reason;
}

static class Schedule
{
    /// <param name="local">Local time in the time zone chosen at setup.</param>
    /// <param name="danger">A sentence for the child when the PC is in a state that must stay locked, such as behind a VPN.</param>
    public static Verdict Decide(Rules rules, DateTime local, long now, double playedMinutes, string danger = null)
    {
        if (rules.LockUntil > now) return new Verdict(Mode.Locked, 0, AgentText.T.LockedByParent + Reopening(rules, local, playedMinutes, rules.LockUntil - now));
        if (danger != null) return new Verdict(Mode.Locked, 0, danger);
        if (rules.ExtraUntil > now) return new Verdict(Mode.Extra, (rules.ExtraUntil - now) / 60.0);

        var day = PlanFor(rules, local);
        var minute = local.TimeOfDay.TotalMinutes;
        var quota = day.Max - playedMinutes;
        if (Covering(day.Study, minute) is { } study) return new Verdict(Mode.Study, study[1] - minute);
        var play = Covering(day.Play, minute);
        if (play != null && quota > 0) return new Verdict(Mode.Play, Math.Min(play[1] - minute, quota));
        return new Verdict(Mode.Locked, 0, (play != null ? AgentText.T.PlayedOut(day.Max) : AgentText.T.NotYet) + Reopening(rules, local, playedMinutes, 0));
    }

    public static DayPlan PlanFor(Rules rules, DateTime local) =>
        rules.Dates.TryGetValue(local.ToString("yyyy-MM-dd"), out var day) ? day : rules.Days[((int)local.DayOfWeek + 6) % 7];

    static int[] Covering(int[][] periods, double minute) => periods.FirstOrDefault(period => minute >= period[0] && minute < period[1]);

    static string Reopening(Rules rules, DateTime local, double playedMinutes, long lockedSeconds)
    {
        var from = local.AddSeconds(lockedSeconds);
        if (from.Date != local.Date) return AgentText.T.SeeTomorrow;
        var day = PlanFor(rules, local);
        var next = day.Study.Concat(playedMinutes < day.Max ? day.Play : [])
            .Where(period => period[0] > from.TimeOfDay.TotalMinutes).OrderBy(period => period[0]).FirstOrDefault();
        return next == null ? AgentText.T.SeeTomorrow : AgentText.T.ReopenAt(TimeSpan.FromMinutes(next[0]).ToString(@"hh\:mm"));
    }
}

/// <summary>
/// Time the child cannot change. It starts from the PC's clock, never earlier than the last time seen,
/// then runs on the count since Windows started, and is set right by the server at every contact.
/// </summary>
sealed class TrustedClock(Func<ulong> ticks, TimeZoneInfo zone)
{
    long anchor;
    ulong anchorTick;

    public long Now => anchor + (long)(ticks() - anchorTick) / 1000;
    public int OffsetMinutes => (int)zone.GetUtcOffset(DateTimeOffset.FromUnixTimeSeconds(Now)).TotalMinutes;
    public DateTime Local(long time) => TimeZoneInfo.ConvertTime(DateTimeOffset.FromUnixTimeSeconds(time), zone).DateTime;

    public void Start(long pcTime, long lastSeen) => Set(Math.Max(pcTime, lastSeen));
    public void Set(long time) { anchor = time; anchorTick = ticks(); }
}
