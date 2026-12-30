using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace HomeHours;

/// <summary>What the parent chose in the setup window.</summary>
sealed class SetupChoice
{
    public string Server, Code;
    public Account Child;
    public string ParentName, ParentPassword;   // only when the PC needs an administrator who is not the child
}

/// <summary>Puts HomeHours on this PC and takes it off again. Every step can run twice without harm.</summary>
static class Installer
{
    const string ServiceName = "HomeHours";
    const string UninstallKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\HomeHours";
    static readonly string[] SafeModeKeys = [@"SYSTEM\CurrentControlSet\Control\SafeBoot\Minimal\HomeHours", @"SYSTEM\CurrentControlSet\Control\SafeBoot\Network\HomeHours"];

    public static readonly string Folder = Path.Combine(Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "HomeHours");
    static readonly string Program = Path.Combine(Folder, "HomeHours.exe");
    static readonly string Data = Path.Combine(Folder, "data");
    static readonly string StateFile = Path.Combine(Data, "agent.json");
    static readonly string RemoveRequest = Path.Combine(Data, "remove.request");

    public static bool IsInstalled => ServiceController.GetServices().Any(service => service.ServiceName == ServiceName);

    sealed class PairAnswer { public string Device, Secret, RemoveHash; public List<Child> Children = []; }

    public static void Install(SetupChoice choice, Action<string> progress)
    {
        progress("Đang chép chương trình...\nCopying the program...");
        StopService();
        // Inside Program Files a standard user can neither create nor change anything. The data is closed to them as well.
        Directory.CreateDirectory(Data);
        var rights = new DirectorySecurity();
        rights.SetAccessRuleProtection(true, false);
        foreach (var owner in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid })
            rights.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(owner, null), FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        Directory.SetAccessControl(Data, rights);
        var self = Assembly.GetExecutingAssembly().Location;
        if (!self.Equals(Program, StringComparison.OrdinalIgnoreCase)) File.Copy(self, Program, true);

        progress("Đang kết nối với Telegram của bố mẹ...\nConnecting to the parents' Telegram...");
        var state = Json.Load<AgentState>(StateFile);
        if (state.Secret == null)
        {
            var answer = ServerLink.Post<PairAnswer>($"{choice.Server}/agent/pair", new
            {
                code = choice.Code, pc = Environment.MachineName, version = HomeHours.Program.Version, offset = (int)TimeZoneInfo.Local.GetUtcOffset(DateTime.UtcNow).TotalMinutes,
                accounts = new[] { new { sid = choice.Child.Sid, name = string.IsNullOrEmpty(choice.Child.FullName) ? choice.Child.Name : choice.Child.FullName, programs = ProgramsInUse(choice.Child) } },
            });
            state = new AgentState
            {
                Server = choice.Server, Device = answer.Device, Secret = answer.Secret, RemoveHash = answer.RemoveHash, Children = answer.Children, TimeZone = TimeZoneInfo.Local.Id,
                DialUp = NetworkInterface.GetAllNetworkInterfaces().Any(adapter => adapter.NetworkInterfaceType == NetworkInterfaceType.Ppp && adapter.OperationalStatus == OperationalStatus.Up),
            };
            Json.Save(StateFile, state);
        }

        if (choice.Child.IsAdministrator)
        {
            progress("Đang tách tài khoản của bố mẹ và của con...\nSeparating the parent and child accounts...");
            if (choice.ParentPassword != null) Accounts.CreateAdministrator(choice.ParentName, choice.ParentPassword);
            Accounts.Demote(choice.Child.Sid);
        }

        progress("Đang bật bảo vệ...\nTurning on protection...");
        foreach (var name in SafeModeKeys) using (var key = Registry.LocalMachine.CreateSubKey(name)) key.SetValue("", "Service");
        var command = $"\\\"{Program}\\\" service";
        Check(IsInstalled ? Command.Run("sc.exe", $"config {ServiceName} binPath= \"{command}\" start= auto") : Command.Run("sc.exe", $"create {ServiceName} binPath= \"{command}\" start= auto DisplayName= HomeHours"), "tạo dịch vụ", "create the service");
        Command.Run("sc.exe", $"description {ServiceName} \"Giờ học, giờ chơi và lọc web cho tài khoản của con. Study time, play time and web filtering for your child's account.\"");
        Check(Command.Run("sc.exe", $"failure {ServiceName} reset= 86400 actions= restart/1000/restart/1000/restart/5000"), "đặt tự khởi động lại", "set auto-restart");
        using (var key = Registry.LocalMachine.CreateSubKey(UninstallKey))
        {
            key.SetValue("DisplayName", "HomeHours");
            key.SetValue("DisplayVersion", HomeHours.Program.Version);
            key.SetValue("Publisher", "HomeHours");
            key.SetValue("DisplayIcon", Program);
            key.SetValue("UninstallString", $"\"{Program}\"");
            key.SetValue("NoModify", 1);
            key.SetValue("NoRepair", 1);
        }
        using var service = new ServiceController(ServiceName);
        service.Start();
        service.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
    }

    // Only SYSTEM may stop or remove the service; administrators may start and read it, everyone else may read its status.
    // The service sets this on every start, so an older install locks itself down after it updates. SYSTEM keeps WRITE_DAC, so it can set it again.
    const string ServiceRights = "D:(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;SY)(A;;CCLCSWRPLORC;;;BA)(A;;CCLCSWLORC;;;AU)";
    public static void LockService() { try { Command.Run("sc.exe", $"sdset {ServiceName} {ServiceRights}"); } catch (Exception) { } }

    // After an update the list of installed programs would still show the version that was installed first.
    public static void ShowVersion() { try { using var key = Registry.LocalMachine.OpenSubKey(UninstallKey, true); key?.SetValue("DisplayVersion", HomeHours.Program.Version); } catch (Exception) { } }

    static void Check(int exitCode, string viStep, string enStep) { if (exitCode != 0) throw new InvalidOperationException($"Không {viStep} được (mã {exitCode}).\nCould not {enStep} (code {exitCode})."); }

    static void StopService()
    {
        if (!IsInstalled) return;
        using var service = new ServiceController(ServiceName);
        if (service.Status == ServiceControllerStatus.Stopped) return;
        service.Stop();
        service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
        foreach (var companion in Process.GetProcessesByName("HomeHours").Where(process => process.Id != Process.GetCurrentProcess().Id)) try { companion.Kill(); } catch (Exception) { }   // they end by themselves too
    }

    /// <summary>
    /// Programs the child already uses from folders of their own, such as Zalo or a Vietnamese keyboard. They are accepted from the start,
    /// except browsers without a filter and everything made to get around one.
    /// </summary>
    static List<object> ProgramsInUse(Account child)
    {
        var paths = new List<string>();
        if (Native.ConsoleSession() is { } console) paths.AddRange(Native.ProcessesIn(console.Session).Where(process => process.OwnerSid == child.Sid).Select(process => Native.PathOf(process.Id)));
        using (var run = Registry.Users.OpenSubKey(child.Sid + @"\Software\Microsoft\Windows\CurrentVersion\Run"))
            if (run != null) paths.AddRange(run.GetValueNames().Select(name => Regex.Match(run.GetValue(name)?.ToString() ?? "", "^\"?(.+?\\.exe)", RegexOptions.IgnoreCase).Groups[1].Value));
        if (ProfileOf(child.Sid) is { } home)
        {
            var shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach (var folder in new[] { @"Desktop", @"AppData\Roaming\Microsoft\Windows\Start Menu\Programs" }.Select(name => Path.Combine(home, name)).Where(Directory.Exists))
                foreach (var shortcut in Directory.GetFiles(folder, "*.lnk", SearchOption.AllDirectories))
                {
                    var link = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, [shortcut]);
                    paths.Add(link.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, link, null) as string);
                }
        }
        return paths.Where(path => !string.IsNullOrEmpty(path) && path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && File.Exists(path)).Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(path => ProgramReader.Read(path, child.Sid)).Where(file => ProgramJudge.Judge(file, new Rules(), false) == Ruling.CloseUnknown)
            .GroupBy(file => file.Id).Select(group => (object)new { id = group.Key, name = group.First().Label }).ToList();
    }

    static string ProfileOf(string sid)
    {
        using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\" + sid);
        return key?.GetValue("ProfileImagePath") as string;
    }

    // ----- Taking it off -----

    public static bool IsRemoveKey(string typed)
    {
        var text = Regex.Replace(typed.ToUpperInvariant(), "[^A-Z0-9]", "");
        using var sha = SHA256.Create();
        return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(text))).Replace("-", "").ToLowerInvariant() == Json.Load<AgentState>(StateFile).RemoveHash;
    }

    /// <summary>The parent (an administrator) asks for removal. The service is locked so only SYSTEM can take it off, so the key is left for the service to check.</summary>
    public static void RequestRemoval(string key) => File.WriteAllText(RemoveRequest, key);

    public static string PendingRemovalKey() => File.Exists(RemoveRequest) ? File.ReadAllText(RemoveRequest) : null;
    public static void CancelRemoval() { try { File.Delete(RemoveRequest); } catch (Exception) { } }

    /// <summary>For the setup window: waits until the service has taken itself off.</summary>
    public static bool WaitRemoved(TimeSpan within)
    {
        for (var until = DateTime.UtcNow + within; DateTime.UtcNow < until && IsInstalled;) System.Threading.Thread.Sleep(1000);
        return !IsInstalled;
    }

    /// <summary>Runs inside the service (SYSTEM), the only context that may stop and delete the locked service. Ends the process.</summary>
    public static void PerformRemoval()
    {
        var state = Json.Load<AgentState>(StateFile);
        try { ServerLink.Post<Dictionary<string, object>>($"{state.Server}/agent/sync", new { goodbye = "removed" }, $"{state.Device}.{state.Secret}"); } catch (Exception) { }   // also without internet
        Command.Run("sc.exe", $"failure {ServiceName} reset= 0 actions= \"\"");   // so that exiting does not bring it back
        foreach (var child in state.Children) ClearBrowserRules(child.Sid);
        VpnService.Allow(true, state);
        SystemDns.Enforce(false);
        foreach (var name in SafeModeKeys) Registry.LocalMachine.DeleteSubKey(name, false);
        Registry.LocalMachine.DeleteSubKey(UninstallKey, false);
        Command.Run("sc.exe", $"delete {ServiceName}");
        try { Directory.Delete(Data, true); } catch (Exception) { }
        // This program runs from there, so the folder goes once the process ends.
        Command.Start("cmd.exe", $"/c for /l %i in (1,1,200) do (rmdir /s /q \"{Folder}\" 2>nul & if not exist \"{Folder}\" exit & ping -n 4 127.0.0.1 >nul)");
        Environment.Exit(0);
    }

    static void ClearBrowserRules(string sid)
    {
        var loaded = false;
        using (var hive = Registry.Users.OpenSubKey(sid))
            if (hive == null)   // the child is not signed in
            {
                if (ProfileOf(sid) is not { } home || !File.Exists(Path.Combine(home, "NTUSER.DAT"))) return;
                loaded = Command.Run("reg.exe", $"load \"HKU\\{sid}\" \"{Path.Combine(home, "NTUSER.DAT")}\"") == 0;
            }
        using (var policies = Registry.Users.OpenSubKey(sid + @"\Software\Policies", true)) if (policies != null) BrowserPolicy.Clear(policies);
        if (loaded) Command.Run("reg.exe", $"unload \"HKU\\{sid}\"");
    }
}

/// <summary>The service behind every VPN that comes with Windows. Without it none of them connects.</summary>
static class VpnService
{
    const string Key = @"SYSTEM\CurrentControlSet\Services\RasMan";
    static readonly Dictionary<int, string> StartNames = new() { [2] = "auto", [3] = "demand", [4] = "disabled" };

    public static void Allow(bool allow, AgentState state)
    {
        using var key = Registry.LocalMachine.OpenSubKey(Key);
        if (key == null || !StartNames.TryGetValue((int)key.GetValue("Start", 3), out var start)) return;
        if (allow && start == "disabled" && state.VpnServiceStart != null)
        {
            Command.Run("sc.exe", $"config RasMan start= {state.VpnServiceStart}");
            state.VpnServiceStart = null;
        }
        else if (!allow && start != "disabled" && !state.DialUp)
        {
            state.VpnServiceStart = start;
            Command.Run("sc.exe", "config RasMan start= disabled");
            Command.Run("sc.exe", "stop RasMan");
        }
    }
}
