using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;

namespace HomeHours.Tests;

/// <summary>
/// Pairs with a server and runs the real agent on this PC for a while, watching but changing nothing:
///     Tests.exe live http://127.0.0.1:8799/s/K7Q2M9XD 60
/// </summary>
static class LiveRun
{
    /// <summary>The real PC with every hand tied.</summary>
    sealed class WatchedPc : IMachine
    {
        readonly WindowsMachine real = new(Assembly.GetExecutingAssembly().Location, true);
        static void Note(string text) => Console.WriteLine($"{DateTime.Now:HH:mm:ss} would {text}");
        public Seat GetSeat() => real.GetSeat();
        public bool IsAdministrator(string sid) => false;
        public IEnumerable<RunningProgram> GetNewPrograms(Seat seat) => real.GetNewPrograms(seat);
        public IEnumerable<RunningProgram> GetAllPrograms(Seat seat) => real.GetAllPrograms(seat);
        public void Close(RunningProgram program) => Note($"close {program.File.Label} [{(program.File.Id.StartsWith("sha256") ? "hash" : program.File.Id)}]");
        public void Lock(Seat seat) => Note("lock");
        public string ApplyBrowserRules(string sid, Rules rules, bool study) { Note($"write browser rules, study={study}"); return "Play"; }
        public void RefreshBrowsers() { }
        public IEnumerable<string> CutVpn() => [];
        public void StartCompanion(Seat seat) { Console.WriteLine("starting the companion"); Process.Start(Assembly.GetExecutingAssembly().Location, "companion"); }
        public List<Account> GetAccounts() => [];
        public bool HasNoPassword(string account) => false;
        public void Demote(string sid) => Note("demote");
        public void AllowVpnService(bool allow, AgentState state) { }
        public void SetSystemDns(bool on) { }
        public void ReadWindowsLog(Journal journal, long after, long now, List<long> ownStarts) => WindowsLog.Collect(journal, now - 3 * 86400, now, ownStarts);
    }

    sealed class PairAnswer { public string Device, Secret; public List<Child> Children = []; }

    public static int Start(string[] args)
    {
        var address = Regex.Match(args[1], "^(.+)/s/(.+)$");
        var sid = System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
        var answer = ServerLink.Post<PairAnswer>(address.Groups[1].Value + "/agent/pair", new { code = address.Groups[2].Value, pc = "LIVE-PC", version = "1.0.0", offset = 420, accounts = new[] { new { sid, name = "Thử", programs = new object[0] } } });
        var folder = Path.Combine(Path.GetTempPath(), "HomeHours-live-" + Process.GetCurrentProcess().Id);
        Directory.CreateDirectory(folder);
        Json.Save(Path.Combine(folder, "agent.json"), new AgentState { Server = address.Groups[1].Value, Device = answer.Device, Secret = answer.Secret, Children = answer.Children, TimeZone = "SE Asia Standard Time" });
        var link = new CompanionLink();
        var agent = new Agent(folder, _ => new WatchedPc(), link);
        link.Listen();
        agent.Start();
        Console.WriteLine("running");
        var before = TimeSpan.Zero;
        var seconds = int.Parse(args[2]);
        for (var i = 0; i < seconds; i += 5)
        {
            Thread.Sleep(5000);
            if (i == 15) before = Process.GetCurrentProcess().TotalProcessorTime;   // the first look at everything is over
            Console.WriteLine($"{DateTime.Now:HH:mm:ss} {agent.Guard.Current?.Mode} left={agent.Guard.Current?.MinutesLeft:0} companion={link.Connected} app={(link.App?.Length > 0 ? "seen" : "none")} rev={agent.State.Children[0].Rev} networkOk={agent.Guard.NetworkOk}");
        }
        using var self = Process.GetCurrentProcess();
        Console.WriteLine($"cpu {(self.TotalProcessorTime - before).TotalSeconds / (seconds - 20) * 100:0.00}% of one core, memory {self.WorkingSet64 >> 20} MB");
        agent.Stop("shutdown");
        if (File.Exists(Path.Combine(folder, "errors.log"))) Console.WriteLine(File.ReadAllText(Path.Combine(folder, "errors.log")));
        foreach (var companion in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Assembly.GetExecutingAssembly().Location)).Where(process => process.Id != self.Id)) companion.Kill();
        Directory.Delete(folder, true);
        return 0;
    }
}
