using System;
using Microsoft.Win32;
using System.Linq;
using System.Text;

namespace HomeHours.Tests;

static class JudgeTests
{
    static Ruling Judge(string name, string id, bool isProtected = false, string title = "", bool study = false, Action<Rules> change = null)
    {
        var rules = PretendPc.SchoolRules();
        change?.Invoke(rules);
        return ProgramJudge.Judge(new ProgramFile { Name = name, Title = title, Id = id, Protected = isProtected }, rules, study);
    }

    [Test] static void Only_the_real_Chrome_and_Edge_may_browse()
    {
        Check.Equal(Ruling.Allow, Judge("chrome", "signer:Google LLC", true));
        Check.Equal(Ruling.Allow, Judge("msedge", "signer:Microsoft Corporation", true));
        Check.Equal(Ruling.CloseBrowser, Judge("chrome", "sha256:1", false, "Chromium"), "another program called chrome.exe");
        Check.Equal(Ruling.CloseBrowser, Judge("firefox", "signer:Mozilla Corporation", true, "Firefox"));
        Check.Equal(Ruling.CloseBrowser, Judge("firefox", "store:Mozilla.Firefox_n80bbvh6b1yt2"));
        Check.Equal(Ruling.CloseBrowser, Judge("browser", "signer:COC COC COMPANY LIMITED", true, "Cốc Cốc"));
    }

    [Test] static void Tools_to_get_around_the_filter_are_known_by_what_they_are_not_by_their_file_name()
    {
        Check.Equal(Ruling.CloseBypass, Judge("baitap", "sha256:2", false, "Psiphon"));
        Check.Equal(Ruling.CloseBypass, Judge("NordVPN", "signer:nordvpn s.a.", true));
        Check.Equal(Ruling.CloseBypass, Judge("tor", "sha256:3"));
        Check.Equal(Ruling.Allow, Judge("NordVPN", "signer:nordvpn s.a.", true, "", false, rules => rules.AllowVpn = true));
        Check.Equal(Ruling.CloseTool, Judge("powershell", "signer:Microsoft Windows", true));
        Check.Equal(Ruling.Allow, Judge("Monitor", "signer:Dell Inc", true, "Display Monitor"), "a word inside another word is no VPN");
        Check.Equal(Ruling.Allow, Judge("OperationsCenter", "signer:Dell Inc", true, "Operations Center"));
    }

    [Test] static void Unknown_programs_wait_for_a_parent_and_known_ones_run()
    {
        Check.Equal(Ruling.CloseUnknown, Judge("game", "sha256:4"));
        Check.Equal(Ruling.Allow, Judge("game", "sha256:4", false, "", false, rules => rules.Approved = [new KnownProgram { Id = "sha256:4" }]));
        Check.Equal(Ruling.CloseRefused, Judge("game", "sha256:4", false, "", false, rules => rules.Refused = [new KnownProgram { Id = "sha256:4" }]));
        Check.Equal(Ruling.Allow, Judge("OneDrive", "signer:Microsoft Corporation"));
        Check.Equal(Ruling.Allow, Judge("Calculator", "store:Microsoft.WindowsCalculator_8wekyb3d8bbwe"));
        Check.Equal(Ruling.CloseUnknown, Judge("Netflix", "store:4DF9E0F8.Netflix_mcm4njqhnhss8"));
        Check.Equal(Ruling.Allow, Judge("WINWORD", "signer:Microsoft Corporation", true));
    }

    [Test] static void Games_close_in_study_time_only()
    {
        Check.Equal(Ruling.CloseStudy, Judge("Steam", "signer:Valve Corp.", true, "", study: true));
        Check.Equal(Ruling.Allow, Judge("Steam", "signer:Valve Corp.", true));
        Check.Equal(Ruling.CloseRefused, Judge("Steam", "signer:Valve Corp.", true, "", false, rules => rules.BlockedApps = ["steam"]));
    }

    [Test] static void Real_files_are_recognised()
    {
        var notepad = ProgramReader.Read(Environment.SystemDirectory + @"\notepad.exe", "S-1-5-21-1");
        Check.True(notepad.Protected && notepad.Name == "notepad", "notepad lies in the Windows folder");
        var self = ProgramReader.Read(System.Reflection.Assembly.GetExecutingAssembly().Location, "S-1-5-21-1");
        Check.True(!self.Protected && self.Id.StartsWith("sha256:") && self.Id.Length == 71, "this unsigned test program gets a hash, not " + self.Id);
        var edge = @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe";
        if (System.IO.File.Exists(edge)) Check.Equal("signer:Microsoft Corporation", ProgramReader.Read(edge, "S-1-5-21-1").Id);
    }

    [Test] static void Browser_rules_are_written_once_changed_when_needed_and_removed_completely()
    {
        var path = @"Software\HomeHoursTests-" + System.Diagnostics.Process.GetCurrentProcess().Id;
        try
        {
            using var policies = Registry.CurrentUser.CreateSubKey(path);
            using (var others = policies.CreateSubKey(@"Google\Chrome")) others.SetValue("SomeoneElses", "kept");
            var rules = PretendPc.SchoolRules();
            rules.BlockedSites = ["facebook.com"];
            Check.Equal("None", BrowserPolicy.Apply(policies, rules, false));
            Check.Equal(null, BrowserPolicy.Apply(policies, rules, false), "the same again");
            string[] list(string key) { using var opened = policies.OpenSubKey(key); return opened.GetValueNames().Select(name => (string)opened.GetValue(name)).ToArray(); }
            Check.True(list(@"Google\Chrome\URLBlocklist").Contains("facebook.com") && list(@"Google\Chrome\URLBlocklist").Contains("nordvpn.com"), "the parents' sites and the VPN makers");
            using (var edge = policies.OpenSubKey(@"Microsoft\Edge")) Check.Equal("secure 0", $"{edge.GetValue("DnsOverHttpsMode")} {edge.GetValue("BrowserSignin")}");
            Check.Equal("Play", BrowserPolicy.Apply(policies, rules, true));
            Check.Equal("* / olm.vn", $"{list(@"Microsoft\Edge\URLBlocklist").Single()} / {list(@"Microsoft\Edge\URLAllowlist")[0]}");
            rules.FilterWeb = false;
            BrowserPolicy.Apply(policies, rules, true);
            using (var edge = policies.OpenSubKey(@"Microsoft\Edge")) Check.Equal(null, edge.GetValue("DnsOverHttpsMode"));
            BrowserPolicy.Clear(policies);
            Check.Equal("Google", string.Join(" ", policies.GetSubKeyNames()));
            Check.Equal("kept", list(@"Google\Chrome").Single());
        }
        finally { Registry.CurrentUser.DeleteSubKeyTree(path, false); }
    }

    [Test] static void The_program_finds_the_address_the_server_wrote_behind_it()
    {
        var file = new byte[500].Concat(Encoding.UTF8.GetBytes("\nHomeHours|https://hours.test|K7Q2M9XD")).ToArray();
        Check.Equal("https://hours.test/s/K7Q2M9XD", Setup.AddressAtTheEnd(file));
        Check.Equal("", Setup.AddressAtTheEnd(new byte[10]));
    }

    [Test] static void Page_titles_lose_what_the_browser_adds()
    {
        Check.Equal("Toán lớp 5 - YouTube", Companion.PageTitle("(3) Toán lớp 5 - YouTube - Google Chrome"));
        Check.Equal("Toán lớp 5 - OLM", Companion.PageTitle("Toán lớp 5 - OLM and 2 more pages - Personal - Microsoft\u200b Edge"));
    }
}
