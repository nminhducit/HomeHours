using System;
using System.Linq;

namespace HomeHours.Tests;

static class ScheduleTests
{
    static string See(string local, double played = 0, Action<Rules> change = null, Verdict danger = null)
    {
        var rules = PretendPc.SchoolRules();
        change?.Invoke(rules);
        return PretendPc.Read(Schedule.Decide(rules, DateTime.Parse(local), PretendPc.At(local), played, danger));
    }

    [Test] static void The_day_is_followed()   // 2026-12-28 is a Monday
    {
        Check.Equal("Play 60", See("2026-12-28 17:00"));
        Check.Equal("Play 10", See("2026-12-28 18:00", 50));
        Check.Equal("Play 10", See("2026-12-28 18:50"));
        Check.Equal("Study 120", See("2026-12-28 19:00", 60), "study time opens when the play minutes are gone");
        Check.Equal("Study 60", See("2026-12-27 09:00"), "Sunday uses the last row");
    }

    [Test] static void The_lock_screen_says_when_the_PC_opens_and_for_what()
    {
        Check.Equal("Locked 0 Hết giờ chơi hôm nay. Máy mở lại lúc 19:00 để học.", See("2026-12-28 18:00", 60));
        Check.Equal("Locked 0 Chưa tới giờ dùng máy. Máy mở lại lúc 17:00.", See("2026-12-28 08:00"));
        Check.Equal("Locked 0 Hết giờ dùng máy hôm nay. Máy mở lại lúc 17:00 ngày mai.", See("2026-12-28 23:00", 60), "tomorrow has its own play minutes;");
        Check.Equal("Locked 0 Hết giờ dùng máy hôm nay. Máy mở lại lúc 08:00 ngày mai để học.", See("2027-01-01 23:00"), "Saturday starts with study;");
        Check.Equal("Locked 0 Hết giờ dùng máy hôm nay", See("2026-12-28 23:00", 0, rules => rules.Dates["2026-12-29"] = new DayPlan()), "no promise for a day without a time;");
    }

    [Test] static void One_date_replaces_its_weekday() =>
        Check.Equal("Play 180", See("2026-12-28 14:00", 0, rules => rules.Dates["2026-12-28"] = new DayPlan { Play = [[840, 1020]], Max = 180 }));

    [Test] static void The_parents_lock_beats_everything_and_extra_time_beats_the_schedule()
    {
        var evening = PretendPc.At("2026-12-28 23:00");
        Check.Equal("Extra 30", See("2026-12-28 23:00", 60, rules => rules.ExtraUntil = evening + 1800));
        Check.Equal("Locked 0 VPN", See("2026-12-28 23:00", 60, rules => rules.ExtraUntil = evening + 1800, new Verdict(Mode.Locked, 0, "VPN")));
        Check.Equal("Locked 0 Bố mẹ đã khoá máy. Máy mở lại lúc 18:30.", See("2026-12-28 17:30", 0, rules => rules.LockUntil = PretendPc.At("2026-12-28 18:30")), "play time is still on then;");
        Check.Equal("Locked 0 Bố mẹ đã khoá máy. Máy mở lại lúc 17:00 ngày mai.", See("2026-12-28 17:30", 0, rules => rules.LockUntil = PretendPc.At("2026-12-29 00:00")));
    }

    [Test] static void The_clock_cannot_be_turned_back()
    {
        ulong ticks = 5000;
        var clock = new TrustedClock(() => ticks, PretendPc.Hanoi);
        long yesterday = PretendPc.At("2026-12-27 20:00"), today = PretendPc.At("2026-12-28 21:00");
        clock.Start(yesterday, today);   // the BIOS clock was set back while the PC was off
        Check.Equal(today, clock.Now);
        ticks += 60000;
        Check.Equal(today + 60, clock.Now);
        clock.Set(today + 3600);         // the server knows better
        Check.Equal("22:00", clock.Local(clock.Now).ToString("HH:mm"));
        Check.Equal(420, clock.OffsetMinutes);
    }

    [Test] static void The_journal_keeps_what_the_server_has_not_confirmed()
    {
        var journal = new Journal();
        var time = DateTime.Parse("2026-12-28 17:00:00");
        journal.AddUsage("a", time, 0, Mode.Play, "Roblox", "");
        journal.AddUsage("a", time.AddSeconds(10), 10, Mode.Play, "Roblox", "");
        journal.AddUsage("a", time.AddSeconds(20), 10, Mode.Play, "Word", "");
        Check.Equal("17:00:00-17:00:10, 17:00:10-17:00:20", string.Join(", ", journal.Usage.Select(row => $"{row.Start}-{row.Stop}")));
        var sent = journal.UnsentUsage.Select(row => (row.Seq, row.Stop)).ToList();
        journal.AddUsage("a", time.AddSeconds(30), 10, Mode.Play, "Word", "");   // grew while the call was under way
        journal.Confirm(sent, [], []);
        Check.Equal("Word 17:00:30", string.Join(", ", journal.UnsentUsage.Select(row => $"{row.App} {row.Stop}")));
        Check.Equal("17:00:10", Json.Read<Journal>(Json.Write(journal)).Usage.Single().Start, "after a restart");
    }

    [Test] static void Times_never_run_backwards_at_midnight()
    {
        var journal = new Journal();
        journal.AddUsage("a", DateTime.Parse("2026-12-29 00:00:04"), 10, Mode.Extra, "Word", "");
        Check.Equal("2026-12-29 00:00:00", $"{journal.Usage[0].Day} {journal.Usage[0].Start}");
    }
}
