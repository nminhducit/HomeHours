using System.Linq;

namespace HomeHours.Tests;

static class GuardTests
{
    [Test] static void A_school_evening()
    {
        var pc = new PretendPc("2026-12-28 17:00");
        pc.LaunchChrome();
        pc.RunUntil("17:01");
        Check.Equal(1, pc.Count("CLOSE chrome"), "the first run restarts the browser so that it reads its rules;");
        pc.LaunchChrome();
        pc.RunUntil("18:00:3");
        Check.Equal(1, pc.Count("SAY 5 phút nữa máy khoá"), "warnings;");
        Check.Equal("Locked 0 Hết giờ chơi hôm nay. Máy mở lại lúc 19:00 để học.", pc.Shown, "the lock screen;");
        Check.Equal("Hết giờ chơi hôm nay", pc.Events("locked"), "the parents read why;");
        Check.True(pc.IsOpen("chrome"), "locking closes nothing");
        pc.RunUntil("18:02");
        Check.Equal(1, pc.Count("LOCK"), "locks after a minute;");

        pc.Seat = new Seat { Session = 1, Sid = PretendPc.An, Unlocked = true };
        pc.RunUntil("18:05");
        Check.Equal(2, pc.Count("LOCK"), "signing in again does not help;");
        Check.Equal(3600.0, pc.Journal.Counts[PretendPc.An].Play, "play seconds;");

        pc.Launch("steam", isProtected: true);
        pc.RunUntil("19:00");
        pc.Seat = new Seat { Session = 1, Sid = PretendPc.An, Unlocked = true };
        pc.RunUntil("19:01");
        Check.True(!pc.IsOpen("chrome") && !pc.IsOpen("steam"), "study time restarts the browser and closes a game that was already open");
        pc.LaunchChrome();
        pc.Launch("steam", isProtected: true);
        pc.RunUntil("19:05");
        Check.True(pc.IsOpen("chrome") && !pc.IsOpen("steam"), "the reopened browser stays, the reopened game does not");

        pc.Sleep(1800);
        var before = pc.Journal.Counts[PretendPc.An].Study;
        pc.Run(4);
        Check.True(pc.Journal.Counts[PretendPc.An].Study - before <= 32, "half an hour of sleep is not half an hour of study");
    }

    [Test] static void Extra_time_opens_at_once_costs_nothing_and_closes_nothing()
    {
        var pc = new PretendPc("2026-12-28 20:00");
        pc.LaunchChrome();
        pc.Run(20);
        pc.LaunchChrome();
        pc.Rules.ExtraUntil = pc.Clock.Now + 1800;
        pc.Run(20);
        Check.Equal("Extra 30", pc.Shown);
        Check.Equal(1, pc.Count("REFRESH"), "the browser rereads its looser rules;");
        Check.True(pc.IsOpen("chrome"), "and stays open");
        Check.Equal(0.0, pc.Journal.Counts[PretendPc.An].Play);
    }

    [Test] static void Asking_for_time_holds_the_lock_back_for_three_minutes()
    {
        var pc = new PretendPc("2026-12-28 23:00");
        pc.Run(30);
        pc.Ask(new AskRow { Kind = "time", Minutes = 30, Reason = "bài văn" });
        pc.Run(120);
        Check.Equal(0, pc.Count("LOCK"));
        Check.Equal("time 30 bài văn", string.Join(",", pc.Journal.Asks.Select(ask => $"{ask.Kind} {ask.Minutes} {ask.Reason}")));
        pc.Run(120);
        Check.Equal(1, pc.Count("LOCK"));
    }

    [Test] static void Ending_the_lock_screen_brings_the_real_lock_sooner()
    {
        var pc = new PretendPc("2026-12-28 23:00");
        pc.Run(10);
        pc.Connected = false;
        pc.Run(12);
        Check.Equal(1, pc.Count("LOCK"));
    }

    [Test] static void An_unknown_program_closes_and_the_parents_are_asked_once()
    {
        var pc = new PretendPc("2026-12-28 17:00");
        for (var i = 0; i < 3; i++) { pc.Launch("free-game", title: "Free Game"); pc.Run(70); }
        Check.Equal(3, pc.Count("CLOSE free-game"));
        Check.Equal("app Free Game (free-game) sha256:free-game", string.Join(",", pc.Journal.Asks.Select(ask => $"{ask.Kind} {ask.Name} {ask.Id}")));
        pc.Launch("setup", title: "Psiphon");
        pc.Run(4);
        Check.Equal("Psiphon (setup)", pc.Events("bypass"));
    }

    [Test] static void Ending_the_companion_again_and_again_locks_the_PC()
    {
        var pc = new PretendPc("2026-12-28 17:00") { Connected = false };
        pc.Run(4);
        Check.Equal(1, pc.Count("START COMPANION"), "it comes back at once;");
        pc.Run(40);
        Check.Equal(1, pc.Count("LOCK"));
        Check.Equal(1, pc.Journal.Events.Count(row => row.Kind == "companion"));
    }

    [Test] static void A_VPN_is_cut_and_one_that_only_the_server_sees_locks_the_PC()
    {
        var pc = new PretendPc("2026-12-28 17:00") { Vpn = { "WireGuard Tunnel" } };
        pc.Run(10);
        Check.Equal("WireGuard Tunnel", pc.Events("vpn"));
        pc.Guard.NetworkOk = false;
        pc.Run(4);
        Check.True(pc.Shown.StartsWith("Locked 0 Máy đang dùng VPN") && !pc.Guard.Current.CanAsk, pc.Shown);
        pc.Rules.AllowVpn = true;
        pc.Run(4);
        Check.True(pc.Shown.StartsWith("Play"), pc.Shown);
    }

    [Test] static void Safe_mode_stays_locked() { var pc = new PretendPc("2026-12-28 17:00"); pc.Guard.SafeMode = true; pc.Run(4); Check.True(pc.Shown.Contains("Safe Mode"), pc.Shown); }

    [Test] static void The_parents_are_not_limited_but_the_child_using_their_account_is_noticed()
    {
        var pc = new PretendPc("2026-12-28 23:00") { Seat = new Seat { Session = 1, Sid = "S-ADMIN", Account = "BoMe", Unlocked = true } };
        pc.LaunchChrome();
        pc.Run(120);
        Check.Equal(0, pc.Notes.Count);
        Check.Equal("BoMe", pc.Events("admin_signin"));
        pc.Seat = new Seat { Session = 1, Sid = PretendPc.An, Unlocked = true };
        pc.Launch("installer", title: "Some Setup", elevated: true);
        pc.Run(4);
        Check.Equal("Some Setup (installer)", pc.Events("elevated"));
    }

    [Test] static void Questions_and_messages_pass_between_the_companion_and_the_service()
    {
        var link = new CompanionLink();
        link.Listen();
        using var pipe = new System.IO.Pipes.NamedPipeClientStream(".", "HomeHours", System.IO.Pipes.PipeDirection.InOut, System.IO.Pipes.PipeOptions.Asynchronous);
        pipe.Connect(3000);
        void wait(System.Func<bool> until) { for (var i = 0; i < 100 && !until(); i++) System.Threading.Thread.Sleep(20); }
        var bytes = System.Text.Encoding.UTF8.GetBytes("{\"App\":\"Word (WINWORD)\",\"Page\":\"\"}\n{\"Ask\":{\"Kind\":\"time\",\"Minutes\":15,\"Reason\":\"bài văn\"}}\n");
        pipe.Write(bytes, 0, bytes.Length);
        AskRow ask = null;
        wait(() => (ask = link.TakeAsks().FirstOrDefault()) != null);
        Check.Equal("time 15 bài văn, Word (WINWORD)", $"{ask?.Kind} {ask?.Minutes} {ask?.Reason}, {link.App}");
        link.Say("Còn 5 phút");
        Check.True(Json.Read<ToCompanion>(new System.IO.StreamReader(pipe).ReadLine()).Say == "Còn 5 phút", "the message arrives");
        var time = System.Diagnostics.Stopwatch.StartNew();
        for (var i = 0; i < 20000; i++) link.Show(new Verdict(Mode.Play, i), null);   // nobody reads: a frozen companion
        Check.True(time.ElapsedMilliseconds < 3000, "a frozen companion does not stop the guard");
        pipe.Dispose();
        wait(() => !link.Connected);
        Check.True(!link.Connected, "the service notices when the companion is ended");
    }

    [Test] static void A_page_that_did_not_open_is_looked_into_once()
    {
        var pc = new PretendPc("2026-12-28 17:00");
        var asked = "";
        pc.Guard.CheckSite = (host, _) => asked += host + " ";
        foreach (var title in new[] { "bet365.com", "Toán lớp 5 - OLM", "olm.vn" }) { pc.Page = title; pc.Run(title == "olm.vn" ? 2 : 10); }
        Check.Equal("bet365.com ", asked, "a page that is still loading shows its address for a moment;");
    }
}
