using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;

namespace HomeHours;

/// <summary>The Windows calls that .NET has no class for.</summary>
static class Native
{
    // ----- Sessions -----

    [DllImport("kernel32")] static extern int WTSGetActiveConsoleSessionId();
    [DllImport("wtsapi32", CharSet = CharSet.Unicode)] static extern bool WTSQuerySessionInformationW(IntPtr server, int session, int infoClass, out IntPtr buffer, out int bytes);
    [DllImport("wtsapi32")] static extern void WTSFreeMemory(IntPtr buffer);
    [DllImport("wtsapi32")] static extern bool WTSDisconnectSession(IntPtr server, int session, bool wait);
    [DllImport("kernel32")] public static extern ulong GetTickCount64();

    /// <summary>The account at the screen and whether the screen is unlocked. The offsets are those of WTSINFOEXW, info class 25.</summary>
    public static (int Session, string Account, bool Unlocked)? ConsoleSession()
    {
        var session = WTSGetActiveConsoleSessionId();
        if (session == -1 || !WTSQuerySessionInformationW(IntPtr.Zero, session, 25, out var buffer, out _)) return null;
        try
        {
            var account = Marshal.PtrToStringUni(IntPtr.Add(buffer, 86));
            return account == "" ? null : (session, account, Marshal.ReadInt32(buffer, 16) == 1);
        }
        finally { WTSFreeMemory(buffer); }
    }

    /// <summary>Shows the sign-in screen. Every app stays open, so no homework is lost.</summary>
    public static void Disconnect(int session) { if (!WTSDisconnectSession(IntPtr.Zero, session, false)) throw new Win32Exception(); }

    // ----- Processes -----

    [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public int Session, Id; public IntPtr Name, Sid; }
    [DllImport("wtsapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WTSEnumerateProcessesW(IntPtr server, int reserved, int version, out IntPtr list, out int count);
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr OpenProcess(int access, bool inherit, int id);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr process, int flags, StringBuilder path, ref int length);
    [DllImport("kernel32")] static extern bool TerminateProcess(IntPtr process, int exitCode);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);

    public static List<(int Id, string OwnerSid)> ProcessesIn(int session)
    {
        var found = new List<(int, string)>();
        if (!WTSEnumerateProcessesW(IntPtr.Zero, 0, 1, out var list, out var count)) return found;
        try
        {
            for (var i = 0; i < count; i++)
            {
                var info = Marshal.PtrToStructure<ProcessInfo>(IntPtr.Add(list, i * Marshal.SizeOf<ProcessInfo>()));
                if (info.Session == session && info.Sid != IntPtr.Zero) found.Add((info.Id, new SecurityIdentifier(info.Sid).Value));
            }
        }
        finally { WTSFreeMemory(list); }
        return found;
    }

    public static string PathOf(int processId)
    {
        var process = OpenProcess(0x1000, false, processId);   // query limited information
        if (process == IntPtr.Zero) return null;
        try
        {
            var path = new StringBuilder(1024);
            var length = path.Capacity;
            return QueryFullProcessImageNameW(process, 0, path, ref length) ? path.ToString() : null;
        }
        finally { CloseHandle(process); }
    }

    public static void Kill(int processId)
    {
        var process = OpenProcess(1, false, processId);   // terminate
        if (process == IntPtr.Zero) return;
        TerminateProcess(process, 1);
        CloseHandle(process);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StartupInfo
    {
        public int Size; public string Reserved, Desktop, Title; public int X, Y, Width, Height, CharsX, CharsY, Fill, Flags;
        public short Show, ReservedBytes; public IntPtr ReservedData, Input, Output, Error;
    }
    [StructLayout(LayoutKind.Sequential)] struct NewProcess { public IntPtr Process, Thread; public int ProcessId, ThreadId; }
    [DllImport("wtsapi32", SetLastError = true)] static extern bool WTSQueryUserToken(int session, out IntPtr token);
    [DllImport("userenv", SetLastError = true)] static extern bool CreateEnvironmentBlock(out IntPtr environment, IntPtr token, bool inherit);
    [DllImport("userenv")] static extern bool DestroyEnvironmentBlock(IntPtr environment);
    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CreateProcessAsUserW(IntPtr token, string program, StringBuilder commandLine, IntPtr processSecurity, IntPtr threadSecurity, bool inherit,
        int flags, IntPtr environment, string folder, ref StartupInfo startup, out NewProcess created);

    /// <summary>Starts a program on the desktop of a session, with the rights of the person signed in there.</summary>
    public static void StartInSession(int session, string program, string arguments)
    {
        if (!WTSQueryUserToken(session, out var token)) throw new Win32Exception();
        try
        {
            if (!CreateEnvironmentBlock(out var environment, token, false)) throw new Win32Exception();
            try
            {
                var startup = new StartupInfo { Size = Marshal.SizeOf<StartupInfo>(), Desktop = @"winsta0\default" };
                if (!CreateProcessAsUserW(token, program, new StringBuilder($"\"{program}\" {arguments}"), IntPtr.Zero, IntPtr.Zero, false,
                    0x400, environment, null, ref startup, out var created)) throw new Win32Exception();   // 0x400: the environment is Unicode
                CloseHandle(created.Process);
                CloseHandle(created.Thread);
            }
            finally { DestroyEnvironmentBlock(environment); }
        }
        finally { CloseHandle(token); }
    }

    [DllImport("kernel32", SetLastError = true)] static extern bool GetNamedPipeClientProcessId(SafeHandle pipe, out int processId);
    public static string PathOfPipeClient(SafeHandle pipe) => GetNamedPipeClientProcessId(pipe, out var id) ? PathOf(id) : null;

    // ----- The window in front -----

    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32")] static extern int GetWindowThreadProcessId(IntPtr window, out int processId);

    public static (int ProcessId, string Title) ForegroundWindow()
    {
        var window = GetForegroundWindow();
        GetWindowThreadProcessId(window, out var processId);
        var title = new StringBuilder(300);
        GetWindowTextW(window, title, title.Capacity);
        return (processId, title.ToString());
    }

    // ----- Digital signatures -----

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct TrustFile { public int Size; public string Path; public IntPtr File, Subject; }
    [StructLayout(LayoutKind.Sequential)]
    struct TrustData
    {
        public int Size; public IntPtr Policy, Sip; public int Ui, Revocation, Union; public IntPtr File; public int State;
        public IntPtr StateData, Url; public int Flags, Context; public IntPtr Settings;
    }
    [DllImport("wintrust")] static extern int WinVerifyTrust(IntPtr window, ref Guid action, ref TrustData data);

    /// <summary>True when the file carries a signature that Windows trusts and nothing in it was changed since.</summary>
    public static bool HasValidSignature(string path)
    {
        var action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");   // generic verify
        var file = new TrustFile { Size = Marshal.SizeOf<TrustFile>(), Path = path };
        var pointer = Marshal.AllocHGlobal(file.Size);
        try
        {
            Marshal.StructureToPtr(file, pointer, false);
            var data = new TrustData { Size = Marshal.SizeOf<TrustData>(), Ui = 2, Union = 1, File = pointer, Flags = 0x1000 };   // no window, cached lists only
            return WinVerifyTrust(new IntPtr(-1), ref action, ref data) == 0;
        }
        finally { Marshal.DestroyStructure<TrustFile>(pointer); Marshal.FreeHGlobal(pointer); }
    }

    // ----- Accounts -----

    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern int NetLocalGroupGetMembers(string server, string group, int level, out IntPtr members, int preferred, out int read, out int total, IntPtr resume);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern int NetLocalGroupAddMembers(string server, string group, int level, ref IntPtr sid, int count);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern int NetLocalGroupDelMembers(string server, string group, int level, ref IntPtr sid, int count);
    [DllImport("netapi32")] static extern int NetApiBufferFree(IntPtr buffer);
    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool LogonUserW(string account, string domain, string password, int type, int provider, out IntPtr token);

    static string GroupName(string sid) => ((NTAccount)new SecurityIdentifier(sid).Translate(typeof(NTAccount))).Value.Split('\\')[1];   // localized

    public static List<string> MembersOf(string groupSid)
    {
        var sids = new List<string>();
        if (NetLocalGroupGetMembers(null, GroupName(groupSid), 0, out var members, -1, out var read, out _, IntPtr.Zero) != 0) return sids;
        for (var i = 0; i < read; i++) sids.Add(new SecurityIdentifier(Marshal.ReadIntPtr(members, i * IntPtr.Size)).Value);
        NetApiBufferFree(members);
        return sids;
    }

    public static void ChangeMembership(string groupSid, string accountSid, bool member)
    {
        var sid = new SecurityIdentifier(accountSid);
        var bytes = new byte[sid.BinaryLength];
        sid.GetBinaryForm(bytes, 0);
        var pinned = GCHandle.Alloc(bytes, GCHandleType.Pinned);
        try
        {
            var pointer = pinned.AddrOfPinnedObject();
            var error = member ? NetLocalGroupAddMembers(null, GroupName(groupSid), 0, ref pointer, 1) : NetLocalGroupDelMembers(null, GroupName(groupSid), 0, ref pointer, 1);
            if (error is not (0 or 1377 or 1378)) throw new Win32Exception(error);   // already out, already in
        }
        finally { pinned.Free(); }
    }

    /// <summary>0 when the password is right, otherwise the Windows error.</summary>
    public static int TryPassword(string account, string password)
    {
        if (!LogonUserW(account, ".", password, 3, 0, out var token)) return Marshal.GetLastWin32Error();   // 3: like a network logon, no session
        CloseHandle(token);
        return 0;
    }
}
