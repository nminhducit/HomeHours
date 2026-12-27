using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.DirectoryServices.AccountManagement;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Principal;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace HomeHours;

/// <summary>The real PC behind the guard.</summary>
sealed class WindowsMachine(string companionPath, bool dialUp) : IMachine
{
    readonly Dictionary<int, string> seen = [];   // process id -> path
    readonly Dictionary<string, string> sids = [];

    public Seat GetSeat()
    {
        if (Native.ConsoleSession() is not { } console) return null;
        if (!sids.TryGetValue(console.Account, out var sid))
        {
            try { sid = new NTAccount(Environment.MachineName, console.Account).Translate(typeof(SecurityIdentifier)).Value; }
            catch (IdentityNotMappedException) { sid = null; }   // not an account of this PC
            sids[console.Account] = sid;
        }
        return sid == null ? null : new Seat { Session = console.Session, Account = console.Account, Sid = sid, Unlocked = console.Unlocked };
    }

    public bool IsAdministrator(string sid) => Accounts.AdministratorSids().Contains(sid);

    public IEnumerable<RunningProgram> GetNewPrograms(Seat seat) => Look(seat, onlyNew: true);
    public IEnumerable<RunningProgram> GetAllPrograms(Seat seat) => Look(seat, onlyNew: false);

    List<RunningProgram> Look(Seat seat, bool onlyNew)
    {
        var found = new List<RunningProgram>();
        var running = Native.ProcessesIn(seat.Session);
        foreach (var gone in seen.Keys.Except(running.Select(process => process.Id)).ToList()) seen.Remove(gone);
        foreach (var (id, owner) in running)
        {
            if (!owner.StartsWith("S-1-5-21-") && !owner.StartsWith("S-1-12-1-")) continue;   // Windows itself
            var isNew = !seen.TryGetValue(id, out var path);
            if (isNew) seen[id] = path = Native.PathOf(id);
            if (path == null || (onlyNew && !isNew) || path.Equals(companionPath, StringComparison.OrdinalIgnoreCase)) continue;
            found.Add(new RunningProgram { Id = id, File = ProgramReader.Read(path, seat.Sid), Elevated = owner != seat.Sid && IsAdministrator(owner) });
        }
        return found;
    }

    public void Close(RunningProgram program) { Native.Kill(program.Id); seen.Remove(program.Id); }
    public void Lock(Seat seat) => Native.Disconnect(seat.Session);
    public void StartCompanion(Seat seat)
    {
        foreach (var (id, _) in Native.ProcessesIn(seat.Session))   // an old one may be there still, frozen
            if (companionPath.Equals(Native.PathOf(id), StringComparison.OrdinalIgnoreCase)) Native.Kill(id);
        Native.StartInSession(seat.Session, companionPath, "companion");
    }

    public List<Account> GetAccounts() => Accounts.All();
    public bool HasNoPassword(string account) => Accounts.HasNoPassword(account);
    public void Demote(string sid) => Accounts.Demote(sid);
    public void AllowVpnService(bool allow, AgentState state) => VpnService.Allow(allow, state);
    public void SetSystemDns(bool on) => SystemDns.Enforce(on);
    public void ReadWindowsLog(Journal journal, long after, long now, List<long> ownStarts) => WindowsLog.Collect(journal, after, now, ownStarts);

    public string ApplyBrowserRules(string sid, Rules rules, bool study)
    {
        using var policies = Registry.Users.CreateSubKey(sid + @"\Software\Policies");
        return BrowserPolicy.Apply(policies, rules, study);
    }

    /// <summary>Open browsers reread their rules every 15 minutes. A policy refresh makes them do it now.</summary>
    public void RefreshBrowsers() => Command.Start("gpupdate.exe", "/target:computer");

    static readonly string[] TunnelWords = ["vpn", "wireguard", "wintun", "tap-", "openvpn", "zerotier", "tailscale", "hamachi", "nordlynx", "warp", "tun adapter"];

    public IEnumerable<string> CutVpn()
    {
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces().Where(adapter => adapter.OperationalStatus == OperationalStatus.Up))
        {
            var words = $"{adapter.Name} {adapter.Description}".ToLowerInvariant();
            if (adapter.NetworkInterfaceType == NetworkInterfaceType.Ppp && !dialUp) Command.Run("rasdial.exe", $"\"{adapter.Name}\" /disconnect");
            else if (TunnelWords.Any(words.Contains)) Command.Run("netsh.exe", $"interface set interface name=\"{adapter.Name}\" admin=disabled");
            else continue;
            yield return adapter.Description;
        }
    }
}

/// <summary>Forces every network adapter onto a filtering resolver, so the whole PC - in-app browsers and virtual machines included - resolves through it. A standard user cannot change an adapter's DNS.</summary>
static class SystemDns
{
    // Cloudflare for Families (1.1.1.3): blocks malware and adult content for every app on the PC. Verified addresses - a wrong one would cut the internet.
    static readonly string[] V4 = ["1.1.1.3", "1.0.0.3"];
    static readonly string[] V6 = ["2606:4700:4700::1113", "2606:4700:4700::1003"];

    public static void Enforce(bool on)
    {
        var changed = false;
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces().Where(a => a.OperationalStatus == OperationalStatus.Up
            && a.NetworkInterfaceType != NetworkInterfaceType.Loopback && a.NetworkInterfaceType != NetworkInterfaceType.Tunnel))
        {
            var ours = adapter.GetIPProperties().DnsAddresses.Any(ip => ip.ToString() == V4[0]);
            if (on == ours) continue;
            var name = adapter.Name;
            if (on) { Set("ipv4", name, V4); Set("ipv6", name, V6); }
            else { Command.Run("netsh.exe", $"interface ipv4 set dnsservers name=\"{name}\" dhcp validate=no"); Command.Run("netsh.exe", $"interface ipv6 set dnsservers name=\"{name}\" dhcp validate=no"); }
            changed = true;
        }
        if (changed) Command.Run("ipconfig.exe", "/flushdns");
    }

    static void Set(string family, string name, string[] servers)
    {
        Command.Run("netsh.exe", $"interface {family} set dnsservers name=\"{name}\" static {servers[0]} primary validate=no");
        Command.Run("netsh.exe", $"interface {family} add dnsservers name=\"{name}\" {servers[1]} index=2 validate=no");
    }
}

/// <summary>Runs small Windows tools without a window.</summary>
static class Command
{
    public static Process Start(string program, string arguments) =>
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, program), arguments) { UseShellExecute = false, CreateNoWindow = true });

    public static int Run(string program, string arguments)
    {
        using var process = Start(program, arguments);
        if (process.WaitForExit(20000)) return process.ExitCode;
        process.Kill();
        return -1;
    }
}

/// <summary>Finds out what a program file is: who signed it, or failing that what is in it.</summary>
static class ProgramReader
{
    static readonly Dictionary<string, (DateTime Written, long Size, ProgramFile File)> known = [];
    static readonly string Windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
    static readonly string[] ProtectedFolders = new[] { Windows, Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) }.Select(folder => folder + @"\").ToArray();
    /// <summary>Folders inside Windows where everyone may put files.</summary>
    static readonly string[] OpenFolders = new[] { @"\Temp\", @"\Tasks\", @"\tracing\", @"\System32\spool\drivers\color\", @"\System32\Tasks\" }.Select(folder => Windows + folder).ToArray();

    public static ProgramFile Read(string path, string childSid)
    {
        var info = new FileInfo(path);
        if (known.TryGetValue(path, out var before) && before.Written == info.LastWriteTimeUtc && before.Size == info.Length) return before.File;
        var file = new ProgramFile { Name = Path.GetFileNameWithoutExtension(path), Protected = IsProtected(path, childSid) };
        try
        {
            var version = FileVersionInfo.GetVersionInfo(path);
            file.Title = Clean(version.FileDescription) ?? Clean(version.ProductName);
            file.Company = Clean(version.CompanyName) ?? "";
            // Reading a whole file takes time, and for what an administrator installed its name is enough.
            if (!file.Protected || ProgramJudge.FilteredBrowsers.Contains(file.Name, StringComparer.OrdinalIgnoreCase)) file.Id = Identify(path);
        }
        catch (Exception problem) when (problem is IOException or UnauthorizedAccessException or CryptographicException) { }
        file.Id ??= "name:" + file.Name;
        known[path] = (info.LastWriteTimeUtc, info.Exists ? info.Length : 0, file);
        return file;
    }

    static string Clean(string text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    static string Identify(string path)
    {
        var store = Regex.Match(path, @"\\WindowsApps\\([^_\\]+)_[^\\]*__([a-z0-9]+)\\", RegexOptions.IgnoreCase);
        if (store.Success) return $"store:{store.Groups[1].Value}_{store.Groups[2].Value.ToLowerInvariant()}";
        if (Native.HasValidSignature(path))
            return "signer:" + new X509Certificate2(X509Certificate.CreateFromSignedFile(path)).GetNameInfo(X509NameType.SimpleName, false);
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var sha = new SHA256Cng();   // the one in SHA256.Create is several times slower
        return "sha256:" + BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    // Store apps install without a password, so their folder does not count as protected.
    static bool IsProtected(string path, string childSid)
    {
        if (!ProtectedFolders.Any(folder => path.StartsWith(folder, StringComparison.OrdinalIgnoreCase))) return false;
        if (OpenFolders.Any(folder => path.StartsWith(folder, StringComparison.OrdinalIgnoreCase)) || path.IndexOf(@"\WindowsApps\", StringComparison.OrdinalIgnoreCase) >= 0) return false;
        try { return File.GetAccessControl(path).GetOwner(typeof(SecurityIdentifier)).Value != childSid; }
        catch (Exception problem) when (problem is IOException or UnauthorizedAccessException) { return true; }
    }
}

sealed class Account
{
    public string Sid, Name, FullName;
    public bool Enabled, IsAdministrator;
    public string Label => string.IsNullOrEmpty(FullName) || FullName == Name ? Name : $"{FullName} ({Name})";
}

/// <summary>The accounts of this PC.</summary>
static class Accounts
{
    const string Administrators = "S-1-5-32-544", Users = "S-1-5-32-545";
    static List<string> administrators;
    static ulong readAt;

    public static List<string> AdministratorSids()
    {
        if (administrators == null || Native.GetTickCount64() - readAt > 30000) { administrators = Native.MembersOf(Administrators); readAt = Native.GetTickCount64(); }
        return administrators;
    }

    public static List<Account> All()
    {
        using var context = new PrincipalContext(ContextType.Machine);
        using var search = new PrincipalSearcher(new UserPrincipal(context));
        return search.FindAll().OfType<UserPrincipal>().Select(user => new Account
        {
            Sid = user.Sid.Value, Name = user.SamAccountName, FullName = user.DisplayName, Enabled = user.Enabled == true, IsAdministrator = AdministratorSids().Contains(user.Sid.Value),
        }).ToList();
    }

    public static void Demote(string sid)
    {
        Native.ChangeMembership(Users, sid, true);   // first, so that the account is never without a group
        Native.ChangeMembership(Administrators, sid, false);
        administrators = null;
    }

    /// <summary>Creates an administrator and proves that its password works before anything depends on it.</summary>
    public static void CreateAdministrator(string name, string password)
    {
        using var context = new PrincipalContext(ContextType.Machine);
        using var user = new UserPrincipal(context, name, password, true) { DisplayName = name, PasswordNeverExpires = true };
        user.Save();
        Native.ChangeMembership(Users, user.Sid.Value, true);
        Native.ChangeMembership(Administrators, user.Sid.Value, true);
        administrators = null;
        if (Native.TryPassword(name, password) != 0 || !AdministratorSids().Contains(user.Sid.Value)) throw new InvalidOperationException($"Đã tạo tài khoản {name} nhưng không đăng nhập thử được. Chưa có gì khác thay đổi.\nCreated the account {name} but couldn't verify sign-in. Nothing else was changed.");
    }

    /// <summary>Windows refuses an empty password over the network, and by the way it refuses it tells that it was the right one.</summary>
    public static bool HasNoPassword(string name)
    {
        if (!tried.TryGetValue(name, out var open)) tried[name] = open = Native.TryPassword(name, "") is 0 or 1327;
        return open;
    }
    static readonly Dictionary<string, bool> tried = [];   // the setup window asks again with every choice, Windows is asked once
}
