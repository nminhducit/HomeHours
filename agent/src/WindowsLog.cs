using System;
using System.Collections.Generic;
using System.Diagnostics.Eventing.Reader;
using System.Linq;

namespace HomeHours;

/// <summary>Reads what Windows itself wrote down: starts and stops, installed programs, new services.</summary>
static class WindowsLog
{
    sealed record Entry(long At, int Id, string Source, Func<int, string> Value);

    /// <summary>Adds what happened after a moment to the journal. ownStarts are the times this program started.</summary>
    public static void Collect(Journal journal, long after, long now, List<long> ownStarts)
    {
        var since = DateTimeOffset.FromUnixTimeSeconds(after).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.000Z");
        var power = Read("System", $"*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and (EventID=12 or EventID=13) and TimeCreated[@SystemTime>'{since}']]]");
        foreach (var entry in power) journal.AddEvent(null, entry.At, entry.Id == 12 ? "start" : "stop");
        foreach (var entry in Gaps(power, ownStarts, now)) journal.AddEvent(null, entry.At, "gap", entry.What);

        foreach (var entry in Read("System", $"*[System[Provider[@Name='Service Control Manager'] and EventID=7045 and TimeCreated[@SystemTime>'{since}']]]")) journal.AddEvent(null, entry.At, "new_service", entry.Value(0));
        foreach (var entry in Read("Application", $"*[System[Provider[@Name='MsiInstaller'] and EventID=1033 and TimeCreated[@SystemTime>'{since}']]]")) journal.AddEvent(null, entry.At, "installed", entry.Value(0));
    }

    /// <summary>Times Windows ran without this program: a start (event 12) that no start of ours follows within ten minutes.</summary>
    static IEnumerable<(long At, string What)> Gaps(List<Entry> power, List<long> ownStarts, long now)
    {
        foreach (var start in power.Where(entry => entry.Id == 12 && now - entry.At > 600))
        {
            if (ownStarts.Any(own => own >= start.At - 60 && own <= start.At + 600)) continue;
            var stop = power.Where(entry => entry.Id == 13 && entry.At > start.At).Select(entry => entry.At).DefaultIfEmpty(now).Min();
            var safeMode = start.Value(5) is "1" or "2";
            yield return (start.At, AgentText.T.Gap(Math.Max(1, (stop - start.At) / 60), safeMode));
        }
    }

    static List<Entry> Read(string log, string query)
    {
        var entries = new List<Entry>();
        try
        {
            using var reader = new EventLogReader(new EventLogQuery(log, PathType.LogName, query));
            while (entries.Count < 200 && reader.ReadEvent() is { } record)
                using (record)
                {
                    var values = record.Properties.Select(property => property.Value?.ToString() ?? "").ToList();
                    entries.Add(new Entry(new DateTimeOffset(record.TimeCreated ?? DateTime.UtcNow).ToUnixTimeSeconds(), record.Id, record.ProviderName, index => index < values.Count ? values[index] : ""));
                }
        }
        catch (EventLogException) { }   // a log that was cleared or is off must not stop the rest
        return entries;
    }
}
