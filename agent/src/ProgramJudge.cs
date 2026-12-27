using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace HomeHours;

/// <summary>What is known about a program file. The file name alone proves nothing, so Id comes from what is inside it.</summary>
sealed class ProgramFile
{
    public string Name;        // process name without .exe
    public string Title;       // what it calls itself, such as "Google Chrome"
    public string Company = "";
    public string Id;          // "signer:Google LLC", "store:Mozilla.Firefox_n80bbvh6b1yt2" or "sha256:..."
    public bool Protected;     // lies where only an administrator can put files

    public string Label => string.IsNullOrEmpty(Title) || Title == Name ? Name : $"{Title} ({Name})";
}

enum Ruling { Allow, CloseBypass, CloseBrowser, CloseTool, CloseRefused, CloseStudy, CloseUnknown }

static class ProgramJudge
{
    /// <summary>The two browsers that obey the filter, and who must have signed them.</summary>
    public static readonly string[] FilteredBrowsers = ["chrome", "msedge"];
    static readonly string[] BrowserSigners = ["signer:Google LLC", "signer:Microsoft Corporation"];

    // Whole words only: "tor.exe" is also the end of "calculator.exe", and "opera" the start of "operation".
    static readonly Regex OtherBrowsers = new(@"\b(firefox|mozilla|opera|brave|coccoc|coc coc|yandex|vivaldi|duckduckgo|librewolf|waterfox|pale ?moon|maxthon|uc ?browser"
        + @"|naver whale|thorium|floorp|zen browser|arc\.exe|browser\.exe|tor browser|chromium)\b|cốc cốc");

    /// <summary>Names of VPNs, proxies and tunnels, in the file name, the title or the company.</summary>
    static readonly Regex BypassTools = new(@"vpn|\b(psiphon\d?|ultrasurf|wireguard|windscribe|tunnelbear|hotspot ?shield|shadowsocks|v2ray\w*|xray|clash (for windows|verge|meta)"
        + @"|clash-verge|sing-box|hiddify\w*|lantern|proxifier|freegate|zerotier|tailscale|hamachi|softether|cloudflare warp|warp-cli|outline-client|surfshark|mullvad"
        + @"|betternet|tor\.exe|torbrowser)\b");

    /// <summary>Parts of Windows that run any script a child finds on the internet.</summary>
    static readonly string[] ScriptTools = ["powershell", "powershell_ise", "pwsh", "wscript", "cscript", "mshta"];

    /// <summary>Makers whose per-user programs, such as OneDrive or Chrome itself, need no question.</summary>
    static readonly string[] TrustedMakers = ["signer:Microsoft Corporation", "signer:Microsoft Windows", "signer:Google LLC"];
    static readonly string[] MicrosoftStoreMakers = ["_8wekyb3d8bbwe", "_cw5n1h2txyewy"];

    public static Ruling Judge(ProgramFile program, Rules rules, bool study)
    {
        if (Has(rules.BlockedApps, program.Name) || rules.Refused.Any(known => known.Id == program.Id)) return Ruling.CloseRefused;
        if (study && Has(rules.ClosedApps, program.Name)) return Ruling.CloseStudy;
        if (Has(FilteredBrowsers, program.Name) && Has(BrowserSigners, program.Id)) return Ruling.Allow;

        var words = $"{program.Name}.exe {program.Title} {program.Company} {program.Id}".ToLowerInvariant();
        if (!rules.AllowVpn && BypassTools.IsMatch(words)) return Ruling.CloseBypass;
        if (Has(FilteredBrowsers, program.Name) || OtherBrowsers.IsMatch(words)) return Ruling.CloseBrowser;

        if (program.Protected) return Has(ScriptTools, program.Name) ? Ruling.CloseTool : Ruling.Allow;
        if (IsTrustedMaker(program) || rules.Approved.Any(known => known.Id == program.Id)) return Ruling.Allow;
        return Ruling.CloseUnknown;
    }

    static bool IsTrustedMaker(ProgramFile program) =>
        Has(TrustedMakers, program.Id) || program.Id.StartsWith("store:") && MicrosoftStoreMakers.Any(program.Id.EndsWith);

    static bool Has(string[] list, string value) => list.Contains(value, StringComparer.OrdinalIgnoreCase);
}
