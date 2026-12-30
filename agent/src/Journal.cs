using System;
using System.Collections.Generic;
using System.Linq;

namespace HomeHours;

/// <summary>A stretch of time in one window. Days and times are local.</summary>
public sealed class UsageRow
{
    public string Sid, Day, Start, Stop, Mode, App, Title;
    public long Seq;
    public string SentStop;   // the end the server already knows
}

public sealed class EventRow { public string Sid, Kind, What; public long Seq, At; }

public sealed class AskRow
{
    public string Sid, Kind;   // time | site | app
    public string Reason, Site, Id, Name;
    public int Minutes;
    public long Seq;
}

/// <summary>From when to when the PC was used for one thing, in minutes since midnight.</summary>
public sealed class UsedTime { public string Mode; public int From, To; }

public sealed class DayCount
{
    public string Day = "";
    public double Play, Study;
    public List<UsedTime> Used = [];   // for the lock screen: what today was spent on

    /// <summary>A break does not start a new stretch, another kind of time does.</summary>
    public void Use(Mode mode, int minute)
    {
        var last = Used.LastOrDefault();
        if (last?.Mode == mode.ToString()) last.To = minute;
        else Used.Add(new UsedTime { Mode = mode.ToString(), From = minute, To = minute });
    }
}

/// <summary>Everything the server has not confirmed yet, and the minutes used today. Survives restarts and days offline.</summary>
public sealed class Journal
{
    const int MostRows = 20000;   // about two months without internet

    public long NextSeq = 1;
    public long LastSeen;         // the latest time this PC has known, so that its clock cannot be turned back
    public List<UsageRow> Usage = [];
    public List<EventRow> Events = [];
    public List<AskRow> Asks = [];
    public List<long> ShownNotices = [];
    public Dictionary<string, DayCount> Counts = [];

    public DayCount CountFor(string sid, string day)
    {
        if (!Counts.TryGetValue(sid, out var count) || count.Day != day) Counts[sid] = count = new DayCount { Day = day };
        return count;
    }

    /// <summary>Extends the last row while the child stays in the same window, otherwise starts a new one.</summary>
    public void AddUsage(string sid, DateTime local, double seconds, Mode mode, string app, string title)
    {
        string day = local.ToString("yyyy-MM-dd"), stop = local.ToString("HH:mm:ss"), kind = mode.ToString().ToLowerInvariant();
        var last = Usage.LastOrDefault();
        if (last != null && last.Sid == sid && last.Day == day && last.Mode == kind && last.App == app && last.Title == title
            && (local.TimeOfDay - TimeSpan.Parse(last.Stop)).TotalSeconds is >= 0 and <= 35)
        {
            last.Stop = stop;
            return;
        }
        var start = local.AddSeconds(-seconds);
        if (start.Date != local.Date) start = local.Date;
        Usage.Add(new UsageRow { Sid = sid, Seq = NextSeq++, Day = day, Start = start.ToString("HH:mm:ss"), Stop = stop, Mode = kind, App = app, Title = title });
        if (Usage.Count > MostRows) Usage.RemoveAt(0);
    }

    public void AddEvent(string sid, long at, string kind, string what = "")
    {
        Events.Add(new EventRow { Sid = sid, At = at, Kind = kind, What = what, Seq = NextSeq++ });
        if (Events.Count > MostRows) Events.RemoveAt(0);
    }

    public void AddAsk(AskRow ask) { ask.Seq = NextSeq++; Asks.Add(ask); }

    public List<UsageRow> UnsentUsage => Usage.Where(row => row.SentStop != row.Stop).Take(400).ToList();

    /// <summary>Forgets what the server has confirmed. The last row stays, because it may still grow.</summary>
    public void Confirm(IEnumerable<(long Seq, string Stop)> usage, IEnumerable<long> eventsAndAsks, IEnumerable<long> notices)
    {
        var stops = usage.ToDictionary(row => row.Seq, row => row.Stop);
        foreach (var row in Usage) if (stops.TryGetValue(row.Seq, out var stop)) row.SentStop = stop;
        var last = Usage.LastOrDefault();
        Usage.RemoveAll(row => row != last && row.SentStop == row.Stop);

        var done = new HashSet<long>(eventsAndAsks);
        Events.RemoveAll(row => done.Contains(row.Seq));
        Asks.RemoveAll(ask => done.Contains(ask.Seq));
        ShownNotices.RemoveAll(notices.Contains);
    }
}
