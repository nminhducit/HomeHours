using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;

namespace HomeHours;

/// <summary>What this PC keeps between starts, besides the journal. Lies in a folder only administrators can read.</summary>
public sealed class AgentState
{
    public string Server, Device, Secret, RemoveHash, TimeZone, Lang;
    public string VpnServiceStart;            // how Windows had its VPN service set, to put it back
    public List<Child> Children = [];
    public List<long> Starts = [];            // when this program started, to find the times it did not
    public long LogRead;                      // how far the Windows log was read
    public List<string> KnownAccounts = [];
    public long PasswordsTriedAt;
    public List<string> NoPassword = [];      // administrators anyone can sign in as
    public bool DialUp;                       // the PC itself dials into the internet, which uses the same service as a VPN
}

/// <summary>Talks to the server: hands over the journal, brings back rules, notices, the right time, and new versions.</summary>
sealed class ServerLink(AgentState state, Guard guard, ICompanion companion, Journal journal, TrustedClock clock, object gate)
{
    public sealed class Notice { public long Id; public string Text; }
    public sealed class Release { public string Version, Hash; }
    public sealed class SyncAnswer { public long Now; public bool NetOk; public string Lang; public List<Child> Children = []; public List<Notice> Notices = []; public Release Latest; }

    static readonly HttpClient http = CreateClient();
    static HttpClient CreateClient()
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        return new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
    }

    public readonly ConcurrentQueue<(string Host, bool Study)> SitesToCheck = new();
    public List<string> Checks = [];
    bool clockReported;

    public static T Post<T>(string address, object body, string authorization = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, address) { Content = new StringContent(Json.Write(body), Encoding.UTF8, "application/json") };
        if (authorization != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", authorization);
        using var response = http.SendAsync(request).GetAwaiter().GetResult();
        var text = response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
        if (response.IsSuccessStatusCode) return Json.Read<T>(text);
        var error = text.StartsWith("{") ? Json.Read<Dictionary<string, object>>(text)["error"] : $"Máy chủ báo lỗi {(int)response.StatusCode}. The server answered with error {(int)response.StatusCode}.";
        throw new HttpRequestException(error.ToString());
    }

    /// <param name="goodbye">Set when the PC shuts down or sleeps, so that the server does not take the silence for an attack.</param>
    public Release Sync(string goodbye = null)
    {
        object body;
        List<UsageRow> usage;
        List<long> sent, notices;
        List<(long, string)> stops;
        lock (gate)
        {
            usage = journal.UnsentUsage;
            stops = usage.Select(row => (row.Seq, row.Stop)).ToList();
            var events = journal.Events.Take(100).ToList();
            sent = events.Select(row => row.Seq).Concat(journal.Asks.Select(ask => ask.Seq)).ToList();
            notices = journal.ShownNotices.ToList();
            body = new
            {
                offset = clock.OffsetMinutes, version = Program.Version, goodbye, checks = Checks, shown = notices,
                revs = state.Children.ToDictionary(child => child.Sid, child => child.Rev),
                session = goodbye == null ? DescribeSession() : null,
                usage = usage.Select(row => new { sid = row.Sid, seq = row.Seq, day = row.Day, start = row.Start, stop = row.Stop, mode = row.Mode, app = row.App, title = row.Title }).ToList(),
                events = events.Select(row => new { sid = row.Sid, seq = row.Seq, at = row.At, kind = row.Kind, what = row.What }).ToList(),
                asks = journal.Asks.Select(ask => new { sid = ask.Sid, seq = ask.Seq, kind = ask.Kind, minutes = ask.Minutes, reason = ask.Reason, site = ask.Site, id = ask.Id, name = ask.Name }).ToList(),
            };
        }
        var answer = Post<SyncAnswer>($"{state.Server}/agent/sync", body, $"{state.Device}.{state.Secret}");   // may take seconds, so not inside the lock
        AgentText.Lang = state.Lang = answer.Lang ?? "vi";
        lock (gate)
        {
            journal.Confirm(stops, sent, notices);
            CheckClock(answer.Now);
            guard.NetworkOk = answer.NetOk;
            foreach (var child in answer.Children)
            {
                state.Children.RemoveAll(known => known.Sid == child.Sid);
                state.Children.Add(child);
                guard.Children[child.Sid] = child;
            }
            foreach (var notice in answer.Notices.Where(notice => companion.Connected && !journal.ShownNotices.Contains(notice.Id)))
            {
                companion.Say(notice.Text);
                journal.ShownNotices.Add(notice.Id);
            }
        }
        return answer.Latest;
    }

    object DescribeSession()
    {
        if (guard.ActiveSid == null) return null;
        var count = journal.CountFor(guard.ActiveSid, clock.Local(clock.Now).ToString("yyyy-MM-dd"));
        return new
        {
            sid = guard.ActiveSid, mode = guard.Current.Mode.ToString().ToLowerInvariant(), left = (int)Math.Ceiling(guard.Current.MinutesLeft),
            app = companion.App, title = companion.Page, play = (int)count.Play, study = (int)count.Study,
        };
    }

    void CheckClock(long serverTime)
    {
        var off = Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - serverTime);
        clock.Set(serverTime);
        journal.LastSeen = serverTime;   // also when the PC once believed to be in the future
        if (off < 120) clockReported = false;
        else if (!clockReported)
        {
            clockReported = true;
            journal.AddEvent(null, serverTime, "clock", AgentText.T.Drift(off));
        }
    }

    /// <summary>Asks the filter itself whether it is the one that stopped a page, and notes the attempt.</summary>
    public void CheckSites()
    {
        while (SitesToCheck.TryDequeue(out var site))
        {
            var kind = IsFiltered(site.Host) ? "bad_site" : site.Study ? "study_site" : null;
            if (kind != null) lock (gate) journal.AddEvent(guard.ActiveSid, clock.Now, kind, site.Host);
        }
    }

    static bool IsFiltered(string host)
    {
        // A DNS question: header, the name as length-prefixed labels, then type A and class IN.
        var question = new List<byte> { 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0 };
        foreach (var label in host.Split('.')) { question.Add((byte)label.Length); question.AddRange(Encoding.ASCII.GetBytes(label)); }
        question.AddRange(new byte[] { 0, 0, 1, 0, 1 });
        var content = new ByteArrayContent(question.ToArray());
        content.Headers.ContentType = new MediaTypeHeaderValue("application/dns-message");
        using var response = http.PostAsync(BrowserPolicy.DnsFilters[0], content).GetAwaiter().GetResult();
        if (!response.IsSuccessStatusCode) return false;
        var answer = response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
        return answer.Length > question.Count + 4 && answer[7] > 0 && answer.Skip(answer.Length - 4).All(part => part == 0);   // blocked names answer 0.0.0.0
    }

    /// <summary>Replaces this program with a newer one. True when that is done: this one then has to end.</summary>
    public bool Update(Release latest)
    {
        if (latest?.Version == null || new Version(latest.Version) <= new Version(Program.Version)) return false;
        var bytes = http.GetByteArrayAsync($"{state.Server}/HomeHours.exe").GetAwaiter().GetResult();
        using (var sha = SHA256.Create())
            if (BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant() != latest.Hash) return false;   // half a download, or not what was announced
        var current = Assembly.GetExecutingAssembly().Location;
        File.WriteAllBytes(current + ".new", bytes);
        File.Delete(current + ".old");
        File.Move(current, current + ".old");   // a running program can be renamed, not overwritten
        File.Move(current + ".new", current);
        lock (gate) journal.AddEvent(null, clock.Now, "updated", latest.Version);
        return true;
    }
}
