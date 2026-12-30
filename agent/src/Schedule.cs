using System;
using System.Collections.Generic;
using System.Linq;

namespace HomeHours;

public enum Mode { Study, Play, Extra, Locked }

/// <summary>What the child may do now and for how many more minutes. If nothing: why, what comes next, and whether extra time would open the PC.</summary>
sealed class Verdict(Mode mode, double minutesLeft, string reason = "", string detail = "", bool canAsk = true, Opening opens = null)
{
    public readonly Mode Mode = mode;
    public readonly double MinutesLeft = minutesLeft;
    public readonly string Reason = reason, Detail = detail;
    public readonly bool CanAsk = canAsk;
    public readonly Opening Opens = opens;
}

/// <summary>When the PC opens by itself, in minutes since midnight of its day.</summary>
public sealed class Opening
{
    public int At;
    public bool Tomorrow, Study;
    public override string ToString() => AgentText.T.ReopenAt(TimeSpan.FromMinutes(At).ToString(@"hh\:mm"), Tomorrow, Study);
}

/// <summary>One line of the lock screen: from this minute on, this. What is a Mode, or "Rest" or "Over".</summary>
public sealed class DayLine { public int At; public string What; }

/// <summary>The day as the lock screen draws it. Minutes since midnight.</summary>
public sealed class DayPicture
{
    public int Now, LockedAt;
    public Opening Opens;             // null when neither today nor tomorrow has a time
    public List<DayLine> Before = [], After = [];
}

static class Schedule
{
    /// <param name="local">Local time in the time zone chosen at setup.</param>
    /// <param name="danger">Given when the PC is in a state that must stay locked, such as behind a VPN.</param>
    public static Verdict Decide(Rules rules, DateTime local, long now, double playedMinutes, Verdict danger = null)
    {
        if (rules.LockUntil > now) return Locked(AgentText.T.LockedByParent, Reopening(rules, local, local.AddSeconds(rules.LockUntil - now), playedMinutes));
        if (danger != null) return danger;
        if (rules.ExtraUntil > now) return new Verdict(Mode.Extra, (rules.ExtraUntil - now) / 60.0);

        var day = PlanFor(rules, local);
        var minute = local.TimeOfDay.TotalMinutes;
        var quota = day.Max - playedMinutes;
        if (Covering(day.Study, minute) is { } study) return new Verdict(Mode.Study, study[1] - minute);
        var play = Covering(day.Play, minute);
        if (play != null && quota > 0) return new Verdict(Mode.Play, Math.Min(play[1] - minute, quota));
        var opens = Reopening(rules, local, local, playedMinutes);
        return Locked(play != null ? AgentText.T.PlayedOut : opens is { Tomorrow: false } ? AgentText.T.NotYet : AgentText.T.DoneToday, opens);
    }

    static Verdict Locked(string reason, Opening opens) => new(Mode.Locked, 0, reason, opens?.ToString() ?? "", opens: opens);

    /// <summary>What today was used for, and what comes when the PC opens today. Null in a state that time does not end, such as a VPN.</summary>
    public static DayPicture Picture(Rules rules, DateTime local, DayCount count, Verdict verdict)
    {
        if (!verdict.CanAsk) return null;
        var picture = new DayPicture { Now = (int)local.TimeOfDay.TotalMinutes, LockedAt = count.Used.LastOrDefault()?.To ?? 0, Opens = verdict.Opens };
        picture.Before = count.Used.Skip(count.Used.Count - 2).Select(used => new DayLine { At = used.From, What = used.Mode }).ToList();
        if (verdict.Opens is not { Tomorrow: false } opens) return picture;

        var plain = new Rules { Days = rules.Days, Dates = rules.Dates };
        var first = Decide(plain, local.Date.AddMinutes(opens.At), 0, count.Play / 60);
        picture.After.Add(new DayLine { At = opens.At, What = first.Mode.ToString() });
        var end = (int)Math.Round(opens.At + first.MinutesLeft);
        if (end >= 1440) return picture;
        var then = Decide(plain, local.Date.AddMinutes(end + 0.05), 0, count.Play / 60 + (first.Mode == Mode.Play ? first.MinutesLeft : 0));
        picture.After.Add(new DayLine { At = end, What = then.Mode != Mode.Locked ? then.Mode.ToString() : then.Opens is { Tomorrow: false } ? "Rest" : "Over" });
        return picture;
    }

    public static DayPlan PlanFor(Rules rules, DateTime local) =>
        rules.Dates.TryGetValue(local.ToString("yyyy-MM-dd"), out var day) ? day : rules.Days[((int)local.DayOfWeek + 6) % 7];

    static int[] Covering(int[][] periods, double minute) => periods.FirstOrDefault(period => minute >= period[0] && minute < period[1]);

    /// <summary>When the PC opens by itself, looking from a moment to the end of tomorrow. Null when neither day has a time.</summary>
    static Opening Reopening(Rules rules, DateTime local, DateTime from, double playedMinutes)
    {
        for (var date = from.Date; date <= local.Date.AddDays(1); date = date.AddDays(1))
        {
            var day = PlanFor(rules, date);
            var after = date == from.Date ? from.TimeOfDay.TotalMinutes : 0;
            var canPlay = day.Max > (date == local.Date ? playedMinutes : 0);
            var next = day.Study.Select(period => (At: Math.Max(period[0], after), Until: period[1], Study: true))
                .Concat(canPlay ? day.Play.Select(period => (At: Math.Max(period[0], after), Until: period[1], Study: false)) : [])
                .Where(period => period.Until > after).OrderBy(period => period.At).FirstOrDefault();   // at the same minute study comes first, as above
            if (next.Until > 0) return new Opening { At = (int)next.At, Tomorrow = date > local.Date, Study = next.Study };
        }
        return null;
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
