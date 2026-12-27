using System;
using System.Collections.Generic;
using System.IO;
using System.Web.Script.Serialization;

namespace HomeHours;

/// <summary>One day: periods in minutes since midnight, and the most play minutes.</summary>
public sealed class DayPlan
{
    public int[][] Study = [];
    public int[][] Play = [];
    public int Max;
}

/// <summary>A program from a folder the child can write to. Id is its signer, Store package or hash, see ProgramFile.</summary>
public sealed class KnownProgram
{
    public string Id;
    public string Name;
}

/// <summary>What the parents decided for one child. The server checks every value before it sends them (rules.js).</summary>
public sealed class Rules
{
    public DayPlan[] Days = [];                      // Monday first
    public Dictionary<string, DayPlan> Dates = [];   // "2026-12-28" replaces that weekday
    public string[] StudySites = [];
    public string[] BlockedSites = [];
    public string[] ClosedApps = [];                 // closed during study time
    public string[] BlockedApps = [];                // always closed
    public KnownProgram[] Approved = [];
    public KnownProgram[] Refused = [];
    public bool FilterWeb = true;
    public bool AllowVpn;
    public long ExtraUntil;                          // seconds since 1970, as is LockUntil
    public long LockUntil;
}

public sealed class Child
{
    public string Sid;
    public int Rev;
    public Rules Rules;
}

static class Json
{
    static JavaScriptSerializer Serializer => new() { MaxJsonLength = int.MaxValue };

    public static string Write(object value) => Serializer.Serialize(value);
    public static T Read<T>(string text) => Serializer.Deserialize<T>(text);

    /// <summary>Writes the whole file or nothing, so that a power cut cannot hand the child a fresh day.</summary>
    public static void Save(string path, object value)
    {
        var draft = path + ".new";
        File.WriteAllText(draft, Write(value));
        if (File.Exists(path)) File.Replace(draft, path, null); else File.Move(draft, path);
    }

    public static T Load<T>(string path) where T : new()
    {
        try { return File.Exists(path) ? Read<T>(File.ReadAllText(path)) ?? new T() : new T(); }
        catch (ArgumentException) { return new T(); }   // damaged by a disk error: start again instead of never starting
    }
}
