using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace HomeHours;

/// <summary>What the service tells the companion: the state of things, or a sentence to show.</summary>
public sealed class ToCompanion { public string Mode, Reason, Detail, Say, Lang; public int Left; public bool CanAsk; }

/// <summary>What the companion tells the service: the window in front, or a question for the parents.</summary>
public sealed class FromCompanion { public string App, Page; public AskRow Ask; }

/// <summary>The service's end of the pipe. The child's programs can reach the pipe, so only our own program is let in.</summary>
sealed class CompanionLink : ICompanion
{
    readonly Queue<AskRow> asks = new();
    volatile NamedPipeServerStream pipe;
    volatile string app, page;
    ulong heardAt;
    Task writing = Task.CompletedTask;

    /// <summary>The companion speaks every two seconds. One that is silent was ended or frozen by the child.</summary>
    public bool Connected => pipe != null && Native.GetTickCount64() - heardAt < 10000;
    public string App => app;
    public string Page => page;

    public void Listen() => new Thread(() =>
    {
        while (true)
        {
            try { Serve(); }
            catch (Exception problem) when (problem is IOException or ObjectDisposedException or UnauthorizedAccessException or ArgumentException) { }
            pipe = null;
            app = page = null;
            Thread.Sleep(200);
        }
    }) { IsBackground = true, Name = "pipe" }.Start();

    void Serve()
    {
        var security = new PipeSecurity();
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.InteractiveSid, null), PipeAccessRights.ReadWrite, AccessControlType.Allow));
        using var server = new NamedPipeServerStream("HomeHours", PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 65536, 65536, security);
        server.WaitForConnection();
        var client = Native.PathOfPipeClient(server.SafePipeHandle);
        if (!string.Equals(client, Assembly.GetExecutingAssembly().Location, StringComparison.OrdinalIgnoreCase)) return;
        heardAt = Native.GetTickCount64();
        pipe = server;
        using var reader = new StreamReader(server, Encoding.UTF8);
        while (reader.ReadLine() is { } line)
        {
            heardAt = Native.GetTickCount64();
            var message = Json.Read<FromCompanion>(line);
            if (message.Ask != null) lock (asks) asks.Enqueue(message.Ask);
            else { app = Clean(message.App); page = Clean(message.Page); }
        }
    }

    // Page titles come from the internet.
    static string Clean(string text) { text = Regex.Replace(text ?? "", @"[\x00-\x1f]", " ").Trim(); return text.Length > 150 ? text.Substring(0, 150) : text; }

    public IEnumerable<AskRow> TakeAsks() { lock (asks) { var all = asks.ToList(); asks.Clear(); return all; } }
    public void Show(Verdict verdict) => Send(new ToCompanion { Mode = verdict.Mode.ToString(), Left = (int)Math.Ceiling(verdict.MinutesLeft), Reason = verdict.Reason, Detail = verdict.Detail, CanAsk = verdict.CanAsk });
    public void Say(string text) => Send(new ToCompanion { Say = text });

    void Send(ToCompanion message)
    {
        message.Lang = AgentText.Lang;
        var bytes = Encoding.UTF8.GetBytes(Json.Write(message) + "\n");
        // Never wait here: a child can freeze the companion, and a guard that waits for it no longer guards.
        if (!writing.IsCompleted) return;
        try { writing = pipe?.WriteAsync(bytes, 0, bytes.Length) ?? Task.CompletedTask; }
        catch (Exception problem) when (problem is IOException or ObjectDisposedException or InvalidOperationException) { }   // it was ended just now, and comes back
    }
}

/// <summary>Runs in the child's session: the clock by the taskbar, the lock screen, short messages, and questions to the parents.</summary>
static class Companion
{
    internal static NamedPipeClientStream pipe;
    internal static readonly List<Window> covers = [];
    static Window cover;
    internal static T Find<T>(string name) where T : class => (T)cover.FindName(name);

    public static int Run()
    {
        using var single = new Mutex(true, "HomeHoursCompanion", out var first);
        if (!first) return 0;
        var application = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        pipe = new NamedPipeClientStream(".", "HomeHours", PipeDirection.InOut, PipeOptions.Asynchronous);
        try { pipe.Connect(10000); } catch (TimeoutException) { return 1; }

        // No tray icon or menu: the companion stays out of sight. It only draws the lock cover and shows the notices the parents send.
        new Thread(Listen) { IsBackground = true }.Start();
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
        timer.Tick += (_, _) => ReportFront();
        timer.Start();
        application.Run();
        return 0;
    }

    static void Listen()
    {
        try
        {
            using var reader = new StreamReader(pipe, Encoding.UTF8);
            while (reader.ReadLine() is { } line)
            {
                var message = Json.Read<ToCompanion>(line);
                Application.Current.Dispatcher.Invoke(() => { if (message.Lang != null) AgentText.Lang = message.Lang; if (message.Say != null) ShowToast(message.Say); else ShowState(message); });
            }
        }
        catch (IOException) { }
        Environment.Exit(0);   // the service is gone or was updated, and starts a new companion
    }

    static void Send(FromCompanion message)
    {
        var bytes = Encoding.UTF8.GetBytes(Json.Write(message) + "\n");
        try { pipe.Write(bytes, 0, bytes.Length); pipe.Flush(); } catch (IOException) { }
    }

    static void ReportFront()
    {
        var (id, title) = Native.ForegroundWindow();
        string name = "explorer", label = AgentText.T.HomeScreen, page = "";
        try
        {
            using var process = Process.GetProcessById(id);
            name = process.ProcessName;
            label = Native.PathOf(id) is { } path ? FileVersionInfo.GetVersionInfo(path).FileDescription : name;
        }
        catch (Exception problem) when (problem is ArgumentException or InvalidOperationException or FileNotFoundException) { }
        // Only browsers get a title: the title of a chat or a document says more than a parent needs.
        if (ProgramJudge.FilteredBrowsers.Contains(name, StringComparer.OrdinalIgnoreCase)) page = PageTitle(title);
        else if (name == "ApplicationFrameHost") label = title;   // Store apps share this process
        Send(new FromCompanion { App = string.IsNullOrWhiteSpace(label) || label == name ? name : $"{label.Trim()} ({name})", Page = page });
    }

    /// <summary>"(3) Bài 5 - YouTube and 2 more pages - Personal - Microsoft Edge" becomes "Bài 5 - YouTube".</summary>
    public static string PageTitle(string title)
    {
        title = Regex.Replace(title, @"^\(\d+\+?\)\s*", "");
        title = Regex.Replace(title, " - Google Chrome$", "");
        return Regex.Replace(title, @"( and \d+ more pages?| và \d+ trang khác)?( - [^-]*)? - Microsoft\W*Edge$", "");
    }

    internal static void ShowState(ToCompanion state)
    {
        if (state.Mode != "Locked") { foreach (var window in covers) window.Hide(); return; }
        if (cover == null) CreateCovers();
        if (!cover.IsVisible) CleanCover();
        Find<TextBlock>("Reason").Text = state.Reason;
        Find<TextBlock>("Detail").Text = state.Detail;
        Find<StackPanel>("AskPanel").Visibility = state.CanAsk ? Visibility.Visible : Visibility.Collapsed;
        foreach (var window in covers) { if (!window.IsVisible) window.Show(); window.Topmost = false; window.Topmost = true; }
    }

    /// <summary>Every lock starts without the last question and its answer, in the language the family uses now.</summary>
    static void CleanCover()
    {
        Find<TextBlock>("Status").Text = Find<TextBox>("Why").Text = "";
        Find<TextBlock>("Note").Text = AgentText.T.CoverNote;
        Find<Label>("WhyLabel").Content = AgentText.T.CoverWhy;
        for (var i = 0; i < AgentText.T.CoverReasons.Length; i++) Find<Button>("Why" + i).Content = AgentText.T.CoverReasons[i];
        foreach (var minutes in AskMinutes) Find<Button>("Ask" + minutes).Content = AgentText.T.CoverAsk(minutes);
    }
    static readonly int[] AskMinutes = [15, 30, 60];

    static Window Load(string name)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        return (Window)XamlReader.Load(stream);
    }

    // One window per screen covers everything. Only the main one has text.
    internal static void CreateCovers()
    {
        cover = Load("Cover.xaml");
        var scale = SystemParameters.PrimaryScreenWidth / Forms.Screen.PrimaryScreen.Bounds.Width;   // Windows counts pixels, WPF counts 1/96 inch
        foreach (var screen in Forms.Screen.AllScreens)
        {
            var window = screen.Primary ? cover : new Window { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = false, Background = cover.Background };
            window.WindowStartupLocation = WindowStartupLocation.Manual;
            window.Left = screen.Bounds.Left * scale; window.Top = screen.Bounds.Top * scale; window.Width = screen.Bounds.Width * scale; window.Height = screen.Bounds.Height * scale;
            window.Topmost = true;
            window.Closing += (_, closing) => closing.Cancel = true;
            covers.Add(window);
        }
        for (var i = 0; i < AgentText.T.CoverReasons.Length; i++)
        {
            var reason = Find<Button>("Why" + i);
            reason.Click += (_, _) => Find<TextBox>("Why").Text = (string)reason.Content;
        }
        foreach (var minutes in AskMinutes)
            Find<Button>("Ask" + minutes).Click += (_, _) =>
            {
                Send(new FromCompanion { Ask = new AskRow { Kind = "time", Minutes = minutes, Reason = Find<TextBox>("Why").Text } });
                Find<TextBlock>("Status").Text = AgentText.T.AskSent;
            };
    }

    static Window toast;
    internal static void ShowToast(string text)
    {
        // The lock screen goes back on top every two seconds and covers the toast, so it shows the parents' answer itself.
        // The toast still comes, for when that answer opened the PC.
        if (cover?.IsVisible == true) Find<TextBlock>("Status").Text = text;
        toast?.Close();
        var window = toast = Load("Toast.xaml");
        ((TextBlock)window.FindName("Text")).Text = text;
        var close = (Button)window.FindName("CloseButton");
        close.Content = AgentText.T.Close;
        close.Click += (_, _) => window.Close();
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(20) };
        timer.Tick += (_, _) => { timer.Stop(); window.Close(); };
        window.Closed += (_, _) => { timer.Stop(); if (toast == window) toast = null; };
        window.Loaded += (_, _) => { window.Left = SystemParameters.WorkArea.Right - window.ActualWidth - 16; window.Top = SystemParameters.WorkArea.Bottom - window.ActualHeight - 16; };
        window.Show();
        timer.Start();
    }
}
