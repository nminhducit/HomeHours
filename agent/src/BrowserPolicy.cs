using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Win32;

namespace HomeHours;

/// <summary>
/// Rules for Chrome and Edge, written as Windows policies under the child's own account. Windows lets a standard user
/// read that key but not change it, and the parents' browser on the same PC never sees it.
/// </summary>
static class BrowserPolicy
{
    const string Marker = "HomeHours";   // remembers what was written, so that removal takes out exactly that

    /// <summary>
    /// DNS filters, in order of use. Measured from a Vietnamese network on 2026-12-27: the first blocked 13 of 13 adult sites,
    /// 23 of 25 gambling sites and none of 32 study sites, while the better-known ones let nearly all gambling through.
    /// </summary>
    public static readonly string[] DnsFilters = ["https://freedns.controld.com/no-gambling-malware-porn-typo", "https://family.cloudflare-dns.com/dns-query"];

    /// <summary>Web proxies and VPN makers. The filters above do not block them.</summary>
    static readonly string[] BypassSites =
    [
        "4everproxy.com", "blockaway.net", "croxy.network", "croxy.org", "croxyproxy.com", "croxyproxy.net", "filterbypass.me", "hide.me", "hidester.com",
        "kproxy.com", "proxyium.com", "proxyorb.com", "proxysite.com", "translate.goog", "zalmos.com", "torproject.org",
        "nordvpn.com", "expressvpn.com", "protonvpn.com", "surfshark.com", "windscribe.com", "tunnelbear.com", "hotspotshield.com", "psiphon.ca", "psiphon3.com",
        "ultrasurf.us", "openvpn.net", "vpngate.net", "vpnbook.com", "urban-vpn.com", "hola.org", "touchvpn.net", "betternet.co", "getlantern.org", "mullvad.net",
        "one.one.one.one", "getoutline.org", "hidemyass.com", "cyberghostvpn.com", "privateinternetaccess.com",
    ];

    sealed record Entry(string Key, string Name, object Value);

    static IEnumerable<Entry> Entries(Rules rules, bool study)
    {
        var lists = new SortedDictionary<string, IEnumerable<string>> { ["ExtensionInstallBlocklist"] = ["*"] };   // a VPN extension would undo the filter
        if (study)
        {
            lists["URLBlocklist"] = ["*"];
            lists["URLAllowlist"] = rules.StudySites.Concat(["chrome://*", "edge://*", "ntp.msn.com"]);   // keep new tabs working
        }
        else lists["URLBlocklist"] = BypassSites.Concat(rules.BlockedSites);

        var shared = new Dictionary<string, object>
        {
            ["BrowserGuestModeEnabled"] = 0, ["ForceGoogleSafeSearch"] = 1, ["ForceYouTubeRestrict"] = 1, ["ProxySettings"] = "{\"ProxyMode\":\"direct\"}",
        };
        if (rules.FilterWeb)
        {
            shared["DnsOverHttpsMode"] = "secure";   // no way back to the unfiltered DNS of the network
            shared["DnsOverHttpsTemplates"] = string.Join(" ", DnsFilters);
        }
        var chrome = new Dictionary<string, object>(shared) { ["IncognitoModeAvailability"] = 1, ["BrowserAddPersonEnabled"] = 0 };
        var edge = new Dictionary<string, object>(shared)
        {
            ["InPrivateModeAvailability"] = 1, ["BrowserAddProfileEnabled"] = 0, ["ForceBingSafeSearch"] = 2, ["InternetExplorerIntegrationLevel"] = 0, ["HubsSidebarEnabled"] = 0,
            ["BrowserSignin"] = 0,   // Edge ignores URLBlocklist in a profile signed in with a personal Microsoft account
        };
        foreach (var (key, values) in new[] { (@"Google\Chrome", chrome), ("Chromium", chrome), (@"Microsoft\Edge", edge) })
        {
            foreach (var value in values.OrderBy(value => value.Key, StringComparer.Ordinal)) yield return new Entry(key, value.Key, value.Value);
            foreach (var list in lists)
                foreach (var item in list.Value.Select((text, index) => new Entry($@"{key}\{list.Key}", (index + 1).ToString(), text))) yield return item;
        }
    }

    /// <summary>Returns "Study" or "Play", whichever was in force, "None" the first time, or null when nothing had to change.</summary>
    public static string Apply(RegistryKey policies, Rules rules, bool study)
    {
        var entries = Entries(rules, study).ToList();
        var written = string.Join("\n", entries.Select(entry => $"{entry.Key}|{entry.Name}|{entry.Value}"));
        string before;
        using (var marker = policies.OpenSubKey(Marker))
        {
            if (written.Equals(marker?.GetValue("Entries"))) return null;
            before = marker?.GetValue("Mode") as string ?? "None";
        }
        Clear(policies);
        foreach (var group in entries.GroupBy(entry => entry.Key))
        {
            using var key = policies.CreateSubKey(group.Key);
            foreach (var entry in group) key.SetValue(entry.Name, entry.Value, entry.Value is int ? RegistryValueKind.DWord : RegistryValueKind.String);
        }
        using var note = policies.CreateSubKey(Marker);
        note.SetValue("Entries", written);
        note.SetValue("Mode", study ? "Study" : "Play");
        return before;
    }

    /// <summary>Removes exactly what Apply noted, then the keys this left empty.</summary>
    public static void Clear(RegistryKey policies)
    {
        string written;
        using (var marker = policies.OpenSubKey(Marker)) written = marker?.GetValue("Entries") as string;
        if (written == null) return;
        var keys = new HashSet<string> { "Google", "Microsoft" };
        foreach (var line in written.Split('\n'))
        {
            var parts = line.Split(['|'], 3);
            keys.Add(parts[0]);
            using var key = policies.OpenSubKey(parts[0], true);
            key?.DeleteValue(parts[1], false);
        }
        policies.DeleteSubKeyTree(Marker, false);
        foreach (var name in keys.OrderByDescending(key => key.Length))   // deepest first
        {
            bool empty;
            using (var key = policies.OpenSubKey(name)) empty = key is { ValueCount: 0, SubKeyCount: 0 };
            if (empty) policies.DeleteSubKey(name, false);
        }
    }
}
