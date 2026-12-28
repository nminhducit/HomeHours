using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.ServiceProcess;
using System.Threading;
using System.Windows.Forms;

namespace HomeHours;

/// <summary>Puts the parts together and keeps them running: the guard every two seconds, the server every 15.</summary>
sealed class Agent
{
    readonly string folder;
    readonly object gate = new();
    readonly ManualResetEvent stopping = new(false);
    readonly AutoResetEvent hurry = new(false);
    readonly List<Thread> threads = [];
    readonly IMachine machine;
    readonly Journal journal;
    readonly TrustedClock clock;
    readonly ServerLink server;
    long nextCare;

    public readonly AgentState State;
    public readonly Guard Guard;

    public Agent(string folder, Func<AgentState, IMachine> openMachine, ICompanion companion)
    {
        this.folder = folder;
        State = Json.Load<AgentState>(Path.Combine(folder, "agent.json"));
        AgentText.Lang = State.Lang ?? "vi";
        journal = Json.Load<Journal>(Path.Combine(folder, "journal.json"));
        clock = new TrustedClock(Native.GetTickCount64, TimeZoneInfo.FindSystemTimeZoneById(State.TimeZone ?? TimeZoneInfo.Local.Id));
        clock.Start(DateTimeOffset.UtcNow.ToUnixTimeSeconds(), journal.LastSeen);
        machine = openMachine(State);
        Guard = new Guard(machine, companion, journal, clock) { Children = State.Children.ToDictionary(child => child.Sid), SafeMode = SystemInformation.BootMode != BootMode.Normal };
        server = new ServerLink(State, Guard, companion, journal, clock, gate);
        Guard.CheckSite = (host, study) => { server.SitesToCheck.Enqueue((host, study)); hurry.Set(); };
    }

    public void Start()
    {
        State.Starts.Add(clock.Now);
        State.Starts = State.Starts.Skip(Math.Max(0, State.Starts.Count - 50)).ToList();
        if (Guard.SafeMode) journal.AddEvent(null, clock.Now, "safe_mode");
        Loop("guard", 2000, () =>
        {
            if (Installer.PendingRemovalKey() is { } key)   // the parent asked to remove it; only the service, as SYSTEM, can
            {
                if (Installer.IsRemoveKey(key)) Installer.PerformRemoval();   // ends the process
                else Installer.CancelRemoval();
                return;
            }
            int asks;
            lock (gate) { Guard.Tick(); asks = journal.Asks.Count; }
            if (asks > 0) hurry.Set();   // the child is waiting for an answer
        });
        Loop("server", 0, () =>
        {
            if (clock.Now >= nextCare) { nextCare = clock.Now + 60; TakeCare(); }
            var updated = false;
            try { server.CheckSites(); updated = server.Update(server.Sync()); }
            finally
            {
                Save();
                if (updated) Environment.Exit(1);   // Windows starts the service again when it ends without saying so
                WaitHandle.WaitAny([stopping, hurry], Guard.ActiveSid != null ? 15000 : 60000);
                stopping.WaitOne(1500);   // several reasons to hurry become one call
            }
        });
    }

    void Loop(string name, int pause, Action step)
    {
        var thread = new Thread(() =>
        {
            do
            {
                try { step(); }
                catch (Exception problem) { Report(name, problem); }
            } while (!stopping.WaitOne(pause));
        }) { IsBackground = true, Name = name };
        threads.Add(thread);
        thread.Start();
    }

    public void Stop(string goodbye)
    {
        stopping.Set();
        threads.ForEach(thread => thread.Join(1500));
        SayGoodbye(goodbye);
        Save();
    }

    public void SayGoodbye(string goodbye) { try { server.Sync(goodbye); } catch (Exception problem) { Report("goodbye", problem); } }

    void Save()
    {
        lock (gate)
        {
            Json.Save(Path.Combine(folder, "agent.json"), State);
            Json.Save(Path.Combine(folder, "journal.json"), journal);
        }
    }

    string lastProblem;
    void Report(string where, Exception problem)
    {
        var text = $"{where}: {problem.GetType().Name} {problem.Message}";
        if (text == lastProblem) return;   // without internet the same failure returns every minute
        lastProblem = text;
        var log = Path.Combine(folder, "errors.log");
        if (File.Exists(log) && new FileInfo(log).Length > 1 << 20) File.Delete(log);
        File.AppendAllText(log, $"{DateTime.Now:s} {problem}{Environment.NewLine}");
    }

    // ----- Once a minute: accounts, the Windows log, weak spots -----

    void TakeCare()
    {
        var accounts = machine.GetAccounts();
        lock (gate)
        {
            foreach (var account in accounts.Where(account => account.IsAdministrator && Guard.Children.ContainsKey(account.Sid)))
            {
                machine.Demote(account.Sid);
                journal.AddEvent(account.Sid, clock.Now, "admin_rights", account.Name);
            }
            if (State.KnownAccounts.Count > 0)
                foreach (var added in accounts.Where(account => !State.KnownAccounts.Contains(account.Sid))) journal.AddEvent(null, clock.Now, "account", added.Label);
            State.KnownAccounts = accounts.Select(account => account.Sid).ToList();

            var from = State.LogRead == 0 ? clock.Now : State.LogRead;
            machine.ReadWindowsLog(journal, from, clock.Now, State.Starts);
            State.LogRead = clock.Now;
        }
        // Trying an empty password counts as a failed sign-in, and Windows locks an account after ten of them. Once a day is safe.
        if (clock.Now - State.PasswordsTriedAt > 86400)
        {
            State.PasswordsTriedAt = clock.Now;
            Save();   // first, so that a crash cannot turn one try into many
            State.NoPassword = accounts.Where(account => account.Enabled && account.IsAdministrator && machine.HasNoPassword(account.Name)).Select(account => account.Name).ToList();
        }
        machine.AllowVpnService(State.Children.Any(child => child.Rules.AllowVpn), State);
        machine.SetSystemDns(State.Children.Any(child => child.Rules.FilterWeb));
        server.Checks = State.NoPassword.Select(name => AgentText.T.NoPassword(name))
            .Concat(accounts.Where(account => account.Enabled && !account.IsAdministrator && !Guard.Children.ContainsKey(account.Sid))
                .Select(account => AgentText.T.Unwatched(account.Name))).ToList();
    }
}

/// <summary>The Windows service around the agent.</summary>
sealed class GuardService : ServiceBase
{
    public static readonly string Folder = Path.Combine(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location), "data");
    Agent agent;

    public GuardService() { ServiceName = "HomeHours"; CanShutdown = true; CanHandlePowerEvent = true; }

    protected override void OnStart(string[] args)
    {
        Installer.LockService();   // only SYSTEM may stop or remove it; also locks down an older install after it updates
        Installer.ShowVersion();
        var companion = new CompanionLink();
        agent = new Agent(Folder, state => new WindowsMachine(Assembly.GetExecutingAssembly().Location, state.DialUp), companion);
        companion.Listen();
        agent.Start();
    }
    protected override void OnShutdown() => agent.Stop("shutdown");
    protected override void OnStop() => agent.Stop("stopped");

    protected override bool OnPowerEvent(PowerBroadcastStatus status)
    {
        if (status == PowerBroadcastStatus.Suspend) agent.SayGoodbye("sleep");
        return true;
    }
}
