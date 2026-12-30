using System;
using System.Collections.Generic;
using System.Linq;

namespace HomeHours.Tests;

/// <summary>A PC that only exists in the test. What the guard does to it becomes a line in Notes.</summary>
sealed class PretendPc : IMachine, ICompanion
{
    public const string An = "S-1-5-21-1";
    public static readonly TimeZoneInfo Hanoi = TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time");

    public readonly List<string> Notes = [];
    public readonly List<RunningProgram> Open = [];
    public readonly Journal Journal = new();
    public readonly TrustedClock Clock;
    public readonly Rules Rules = SchoolRules();
    public readonly Guard Guard;
    public Seat Seat = new() { Session = 1, Sid = An, Account = "an", Unlocked = true };
    public List<string> Vpn = [];
    readonly List<RunningProgram> fresh = [];
    readonly List<AskRow> asks = [];
    string browserMode;
    ulong ticks = 1000;
    int nextId = 1;

    public PretendPc(string localTime)
    {
        Clock = new TrustedClock(() => ticks, Hanoi);
        Clock.Start(At(localTime), 0);
        Guard = new Guard(this, this, Journal, Clock) { Children = { [An] = new Child { Sid = An, Rev = 1, Rules = Rules } } };
    }

    public static long At(string local) => new DateTimeOffset(DateTime.Parse(local), TimeSpan.FromHours(7)).ToUnixTimeSeconds();
    public static Rules SchoolRules()
    {
        DayPlan school() => new() { Study = [[1140, 1260]], Play = [[1020, 1140], [1260, 1290]], Max = 60 };
        return new Rules { Days = Enumerable.Range(0, 7).Select(day => day < 5 ? school() : new DayPlan { Study = [[480, 600]], Play = [[600, 720], [840, 1290]], Max = 180 }).ToArray(), StudySites = ["olm.vn"], ClosedApps = ["steam"] };
    }

    public string Time => Clock.Local(Clock.Now).ToString("HH:mm:ss");
    public void Sleep(int seconds) => ticks += (ulong)seconds * 1000;
    public void Run(int seconds, int step = 2) { for (var done = 0; done < seconds; done += step) { Guard.Tick(); Sleep(step); } }
    public void RunUntil(string clock, int step = 10) { while (!Time.StartsWith(clock)) { Guard.Tick(); Sleep(step); } }
    public int Count(string part) => Notes.Count(note => note.Contains(part));
    public string Events(string kind) => string.Join(", ", Journal.Events.Where(row => row.Kind == kind).Select(row => row.What));
    public void Launch(string name, string id = null, string title = null, bool isProtected = false, bool elevated = false)
    {
        var program = new RunningProgram { Id = nextId++, Elevated = elevated, File = new ProgramFile { Name = name, Title = title ?? name, Id = id ?? "sha256:" + name, Protected = isProtected } };
        Open.Add(program);
        fresh.Add(program);
    }
    public void LaunchChrome() => Launch("chrome", "signer:Google LLC", "Google Chrome", true);
    public bool IsOpen(string name) => Open.Any(program => program.File.Name == name);
    void Note(string text) => Notes.Add($"{Time} {text}");

    // The PC
    public Seat GetSeat() => Seat;
    public bool IsAdministrator(string sid) => sid == "S-ADMIN";
    public IEnumerable<RunningProgram> GetNewPrograms(Seat seat) { var all = fresh.ToList(); fresh.Clear(); return all; }
    public IEnumerable<RunningProgram> GetAllPrograms(Seat seat) { fresh.Clear(); return Open.ToList(); }
    public void Close(RunningProgram program) { Open.Remove(program); Note("CLOSE " + program.File.Name); }
    public void Lock(Seat seat) { Note("LOCK"); Seat = null; }
    public string ApplyBrowserRules(string sid, Rules rules, bool study) { var before = browserMode ?? "None"; browserMode = study ? "Study" : "Play"; Note("RULES " + browserMode); return before; }
    public void RefreshBrowsers() => Note("REFRESH");
    public IEnumerable<string> CutVpn() { var cut = Vpn.ToList(); Vpn.Clear(); return cut; }
    public void StartCompanion(Seat seat) => Note("START COMPANION");
    public List<Account> GetAccounts() => [];
    public bool HasNoPassword(string account) => false;
    public void Demote(string sid) => Note("DEMOTE");
    public void AllowVpnService(bool allow, AgentState state) { }
    public void SetSystemDns(bool on) { }
    public void ReadWindowsLog(Journal journal, long after, long now, List<long> ownStarts) { }

    // The companion
    public bool Connected { get; set; } = true;
    public string App { get; set; } = "Google Chrome (chrome)";
    public string Page { get; set; } = "Toán lớp 5 - OLM";
    public string Shown;
    public DayPicture Day;
    public void Show(Verdict verdict, DayPicture day) { Shown = Read(verdict); Day = day; }
    /// <summary>What the child sees, in one line.</summary>
    public static string Read(Verdict verdict) => $"{verdict.Mode} {(int)Math.Ceiling(verdict.MinutesLeft)} {string.Join(". ", new[] { verdict.Reason, verdict.Detail }.Where(part => part != ""))}".Trim();
    public void Say(string text) => Note("SAY " + text);
    public void Ask(AskRow ask) => asks.Add(ask);
    public IEnumerable<AskRow> TakeAsks() { var all = asks.ToList(); asks.Clear(); return all; }
}
