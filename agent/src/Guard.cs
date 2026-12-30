using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace HomeHours;

/// <summary>Who sits at the screen.</summary>
sealed class Seat
{
    public int Session;
    public string Sid, Account;
    public bool Unlocked;
}

sealed class RunningProgram
{
    public int Id;
    public ProgramFile File;
    public bool Elevated;   // runs with an administrator's rights inside the child's session
}

/// <summary>What the guard needs from Windows. The tests put a pretend PC behind it.</summary>
interface IMachine
{
    Seat GetSeat();
    bool IsAdministrator(string sid);
    IEnumerable<RunningProgram> GetNewPrograms(Seat seat);
    IEnumerable<RunningProgram> GetAllPrograms(Seat seat);
    void Close(RunningProgram program);
    void Lock(Seat seat);

    /// <summary>Returns "Study" or "Play", whichever was in force before, "None" the first time, or null when nothing changed.</summary>
    string ApplyBrowserRules(string sid, Rules rules, bool study);
    void RefreshBrowsers();

    /// <summary>Cuts VPN connections and returns their names.</summary>
    IEnumerable<string> CutVpn();
    void StartCompanion(Seat seat);

    // Once a minute
    List<Account> GetAccounts();
    bool HasNoPassword(string account);
    void Demote(string sid);
    void AllowVpnService(bool allow, AgentState state);
    void SetSystemDns(bool on);
    void ReadWindowsLog(Journal journal, long after, long now, List<long> ownStarts);
}

/// <summary>The helper in the child's session: the clock, the lock screen, the questions.</summary>
interface ICompanion
{
    bool Connected { get; }
    string App { get; }
    string Page { get; }        // page title, for the filtered browsers only
    void Show(Verdict verdict, DayPicture day);
    void Say(string text);
    IEnumerable<AskRow> TakeAsks();
}

/// <summary>Looks at the PC every two seconds, counts the time, and makes the rules true.</summary>
sealed class Guard(IMachine machine, ICompanion companion, Journal journal, TrustedClock clock)
{
    const int WarnMinutes = 5, LockAfterSeconds = 60, WaitForParentsSeconds = 180, UncoveredSeconds = 10;

    public Dictionary<string, Child> Children = [];
    public bool NetworkOk = true;       // false when the server sees the PC behind a VPN
    public bool SafeMode;
    public Action<string, bool> CheckSite = (_, _) => { };   // host name, study time

    public string ActiveSid { get; private set; }
    public Verdict Current { get; private set; }

    Seat lastSeat;
    long lastTick, lockAt, uncoveredAt, warnedUntil, companionAt, vpnCheckAt;
    readonly List<long> companionStarts = [];
    readonly Dictionary<string, long> toldAt = [];
    string rulesInForce = "", lastHost = "", checkedHost = "";

    public void Tick()
    {
        var now = clock.Now;
        journal.LastSeen = Math.Max(journal.LastSeen, now);
        var seat = machine.GetSeat();
        NoteNewcomer(seat, now);
        if (seat == null || !seat.Unlocked || !Children.TryGetValue(seat.Sid, out var child))
        {
            ActiveSid = null;
            lastTick = lockAt = 0;
            return;
        }

        var local = clock.Local(now);
        var count = journal.CountFor(seat.Sid, local.ToString("yyyy-MM-dd"));
        // Sleep, hibernation and a corrected clock must not count as use, hence the cap.
        var elapsed = lastTick == 0 ? 0 : Math.Max(0, Math.Min(now - lastTick, 30));
        lastTick = now;
        ActiveSid = seat.Sid;

        CutVpn(child, now);
        var verdict = Current = Schedule.Decide(child.Rules, local, now, count.Play / 60, Danger(child.Rules));
        var study = verdict.Mode == Mode.Study;

        if (verdict.Mode != Mode.Locked)
        {
            lockAt = 0;
            if (verdict.Mode == Mode.Play) count.Play += elapsed;
            if (study) count.Study += elapsed;
            count.Use(verdict.Mode, (int)local.TimeOfDay.TotalMinutes);
            journal.AddUsage(seat.Sid, local, elapsed, verdict.Mode, companion.App ?? AgentText.T.UnknownApp, companion.Page ?? "");
            ApplyBrowserRules(seat, child, study);
            Warn(child, verdict, local, now, count.Play / 60);
            WatchPages(study);
        }
        JudgePrograms(seat, child, study, now);
        KeepCompanion(seat, now);
        foreach (var ask in companion.TakeAsks()) TakeAsk(seat, ask, now);
        companion.Show(verdict, verdict.Mode == Mode.Locked ? Schedule.Picture(child.Rules, local, count, verdict) : null);
        if (verdict.Mode == Mode.Locked) LockSoon(seat, verdict, now);
    }

    void NoteNewcomer(Seat seat, long now)
    {
        var isNew = seat?.Sid != lastSeat?.Sid;
        lastSeat = seat;
        if (!isNew || seat == null) return;
        rulesInForce = "";
        if (Children.ContainsKey(seat.Sid)) journal.AddEvent(seat.Sid, now, "signin");
        else if (machine.IsAdministrator(seat.Sid)) journal.AddEvent(null, now, "admin_signin", seat.Account);
    }

    // Extra time does not open the PC in these two states, so the lock screen does not offer to ask for it.
    Verdict Danger(Rules rules) =>
        SafeMode ? new Verdict(Mode.Locked, 0, AgentText.T.SafeMode, AgentText.T.SafeModeFix, canAsk: false)
        : !NetworkOk && !rules.AllowVpn ? new Verdict(Mode.Locked, 0, AgentText.T.Vpn, AgentText.T.VpnFix, canAsk: false)
        : null;

    void CutVpn(Child child, long now)
    {
        if (child.Rules.AllowVpn || now < vpnCheckAt) return;
        vpnCheckAt = now + 4;
        foreach (var name in machine.CutVpn()) journal.AddEvent(child.Sid, now, "vpn", name);
    }

    // Open tabs outlive a rule change, so study time and the very first run restart the browser.
    // Loosening the rules never closes anything.
    void ApplyBrowserRules(Seat seat, Child child, bool study)
    {
        var wanted = $"{study} {child.Rev}";
        if (rulesInForce == wanted) return;
        var before = machine.ApplyBrowserRules(child.Sid, child.Rules, study);
        rulesInForce = wanted;
        if (before == null) return;

        var tighter = study && before != "Study";
        if (!tighter && before != "None") { machine.RefreshBrowsers(); return; }
        var browsers = machine.GetAllPrograms(seat).Where(program => ProgramJudge.FilteredBrowsers.Contains(program.File.Name, StringComparer.OrdinalIgnoreCase)).ToList();
        browsers.ForEach(machine.Close);
        if (browsers.Count > 0) companion.Say(study ? AgentText.T.StudyBrowsers : AgentText.T.FilterBrowsers);
    }

    void Warn(Child child, Verdict verdict, DateTime local, long now, double played)
    {
        if (verdict.MinutesLeft > WarnMinutes || now < warnedUntil) return;
        warnedUntil = now + (long)(verdict.MinutesLeft * 60) + 1;

        var ahead = verdict.MinutesLeft + 0.05;   // just past the change
        var next = Schedule.Decide(child.Rules, local.AddMinutes(ahead), now + (long)Math.Ceiling(ahead * 60), played + (verdict.Mode == Mode.Play ? ahead : 0));
        var minutes = (int)Math.Ceiling(verdict.MinutesLeft);
        if (next.Mode == Mode.Locked) companion.Say(AgentText.T.WarnLock(minutes));
        else if (next.Mode == Mode.Study && verdict.Mode != Mode.Study) companion.Say(AgentText.T.WarnStudy(minutes));
    }

    // A page that did not open shows only its address as title. Whether the filter stopped it is asked outside this loop.
    void WatchPages(bool study)
    {
        var host = Regex.IsMatch(companion.Page ?? "", @"^(?=.{4,100}$)([a-z0-9-]+\.)+[a-z]{2,}$") ? companion.Page : "";
        if (host != "" && host == lastHost && host != checkedHost) { checkedHost = host; CheckSite(host, study); }
        lastHost = host;
    }

    void JudgePrograms(Seat seat, Child child, bool study, long now)
    {
        // Games that were already running when study time began are not new, so everything is looked at then.
        var programs = studyJudged == (study, child.Rev) ? machine.GetNewPrograms(seat) : machine.GetAllPrograms(seat);
        studyJudged = (study, child.Rev);
        foreach (var program in programs)
        {
            var file = program.File;
            if (program.Elevated) { if (Tell("elevated:" + file.Name, now, 600)) journal.AddEvent(seat.Sid, now, "elevated", file.Label); continue; }
            var ruling = ProgramJudge.Judge(file, child.Rules, study);
            if (ruling == Ruling.Allow) continue;
            machine.Close(program);
            if (!Tell(file.Id + file.Name, now, 60)) continue;   // programs come in many processes, and children try again

            switch (ruling)
            {
                case Ruling.CloseBypass:
                    journal.AddEvent(seat.Sid, now, "bypass", file.Label);
                    companion.Say(AgentText.T.Bypass(file.Title ?? file.Name));
                    break;
                case Ruling.CloseBrowser:
                    journal.AddEvent(seat.Sid, now, "browser", file.Label);
                    companion.Say(AgentText.T.BrowserNotFiltered);
                    break;
                case Ruling.CloseTool:
                    journal.AddEvent(seat.Sid, now, "tool", file.Label);
                    break;
                case Ruling.CloseRefused:
                    journal.AddEvent(seat.Sid, now, "refused", file.Label);
                    companion.Say(AgentText.T.Refused(file.Title ?? file.Name));
                    break;
                case Ruling.CloseStudy:
                    journal.AddEvent(seat.Sid, now, "closed", file.Label);
                    companion.Say(AgentText.T.ClosedStudy(file.Title ?? file.Name));
                    break;
                case Ruling.CloseUnknown:
                    journal.AddEvent(seat.Sid, now, "unknown", file.Label);
                    if (Tell("ask:" + file.Id, now, 86400)) journal.AddAsk(new AskRow { Sid = seat.Sid, Kind = "app", Id = file.Id, Name = file.Label });
                    companion.Say(AgentText.T.UnknownClosed(file.Title ?? file.Name));
                    break;
            }
        }
    }
    (bool, int) studyJudged = (false, -1);

    // The companion runs as the child, so the child can end it. It comes back at once, and doing it again and again locks the PC.
    void KeepCompanion(Seat seat, long now)
    {
        if (companion.Connected) { companionAt = 0; return; }
        if (now < companionAt) return;   // started a moment ago, give it time to connect
        companionAt = now + 5;
        machine.StartCompanion(seat);
        companionStarts.RemoveAll(at => at < now - 60);
        companionStarts.Add(now);
        if (companionStarts.Count < 5) return;
        companionStarts.Clear();
        journal.AddEvent(seat.Sid, now, "companion");
        machine.Lock(seat);
    }

    void TakeAsk(Seat seat, AskRow ask, long now)
    {
        if (!Tell($"asked:{ask.Kind}:{ask.Site}", now, 60)) { companion.Say(AgentText.T.AskedAlready); return; }
        ask.Sid = seat.Sid;
        journal.AddAsk(ask);   // the lock screen says so itself, at the click
        if (lockAt != 0) lockAt = now + WaitForParentsSeconds;
    }

    // The lock screen of the companion covers everything at once, and the real lock follows when there was time to ask.
    // Without the companion there is nothing to cover the screen, so the real lock comes right away.
    void LockSoon(Seat seat, Verdict verdict, long now)
    {
        if (companion.Connected || uncoveredAt == 0) uncoveredAt = now;
        if (lockAt == 0)
        {
            lockAt = now + LockAfterSeconds;
            journal.AddEvent(seat.Sid, now, "locked", verdict.Reason);
        }
        else if (now >= lockAt || now - uncoveredAt >= UncoveredSeconds) { lockAt = uncoveredAt = 0; machine.Lock(seat); }
    }

    bool Tell(string what, long now, int seconds)
    {
        if (toldAt.TryGetValue(what, out var at) && now - at < seconds) return false;
        toldAt[what] = now;
        return true;
    }
}
