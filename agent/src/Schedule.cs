using System;
using System.Linq;

namespace HomeHours;

public enum Mode { Study, Play, Extra, Locked }

/// <summary>What the child may do now and for how many more minutes. If nothing: why, what comes next, and whether extra time would open the PC.</summary>
sealed class Verdict(Mode mode, double minutesLeft, string reason = "", string detail = "", bool canAsk = true)
{
    public readonly Mode Mode = mode;
    public readonly double MinutesLeft = minutesLeft;
    public readonly string Reason = reason, Detail = detail;
    public readonly bool CanAsk = canAsk;
}

static class Schedule
{
    /// <param name="local">Local time in the time zone chosen at setup.</param>
    /// <param name="danger">Given when the PC is in a state that must stay locked, such as behind a VPN.</param>
    public static Verdict Decide(Rules rules, DateTime local, long now, double playedMinutes, Verdict danger = null)
    {
        if (rules.LockUntil > now) return new Verdict(Mode.Locked, 0, AgentText.T.LockedByParent, Reopening(rules, local, local.AddSeconds(rules.LockUntil - now), playedMinutes).Text);
        if (danger != null) return danger;
        if (rules.ExtraUntil > now) return new Verdict(Mode.Extra, (rules.ExtraUntil - now) / 60.0);

        var day = PlanFor(rules, local);
        var minute = local.TimeOfDay.TotalMinutes;
        var quota = day.Max - playedMinutes;
        if (Covering(day.Study, minute) is { } study) return new Verdict(Mode.Study, study[1] - minute);
        var play = Covering(day.Play, minute);
        if (play != null && quota > 0) return new Verdict(Mode.Play, Math.Min(play[1] - minute, quota));
        var (today, text) = Reopening(rules, local, local, playedMinutes);
        return new Verdict(Mode.Locked, 0, play != null ? AgentText.T.PlayedOut : today ? AgentText.T.NotYet : AgentText.T.DoneToday, text);
    }

    public static DayPlan PlanFor(Rules rules, DateTime local) =>
        rules.Dates.TryGetValue(local.ToString("yyyy-MM-dd"), out var day) ? day : rules.Days[((int)local.DayOfWeek + 6) % 7];

    static int[] Covering(int[][] periods, double minute) => periods.FirstOrDefault(period => minute >= period[0] && minute < period[1]);

    /// <summary>When the PC opens by itself, looking from a moment to the end of tomorrow. Says nothing when neither day has a time.</summary>
    static (bool Today, string Text) Reopening(Rules rules, DateTime local, DateTime from, double playedMinutes)
    {
        for (var date = from.Date; date <= local.Date.AddDays(1); date = date.AddDays(1))
        {
            var day = PlanFor(rules, date);
            var after = date == from.Date ? from.TimeOfDay.TotalMinutes : 0;
            var canPlay = day.Max > (date == local.Date ? playedMinutes : 0);
            var next = day.Study.Select(period => (At: Math.Max(period[0], after), Until: period[1], Study: true))
                .Concat(canPlay ? day.Play.Select(period => (At: Math.Max(period[0], after), Until: period[1], Study: false)) : [])
                .Where(period => period.Until > after).OrderBy(period => period.At).FirstOrDefault();   // at the same minute study comes first, as above
            if (next.Until > 0) return (date == local.Date, AgentText.T.ReopenAt(TimeSpan.FromMinutes(next.At).ToString(@"hh\:mm"), date > local.Date, next.Study));
        }
        return (false, "");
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
