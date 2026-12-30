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

    static string Draw(string local, Action<Rules> change = null, params (Mode Mode, int From, int To)[] used)
    {
        var rules = PretendPc.SchoolRules();
        change?.Invoke(rules);
        var time = DateTime.Parse(local);
        var count = new DayCount();
        foreach (var (mode, from, to) in used) { count.Use(mode, from); count.Use(mode, to); if (mode == Mode.Play) count.Play += (to - from) * 60; }
        var day = Schedule.Picture(rules, time, count, Schedule.Decide(rules, time, PretendPc.At(local), count.Play / 60));
        string Lines(System.Collections.Generic.List<DayLine> lines) => string.Join(", ", lines.Select(line => $"{line.At / 60:00}:{line.At % 60:00} {line.What}"));
        return $"{Lines(day.Before)} | {day.LockedAt} {day.Now} {day.Opens?.At} | {Lines(day.After)}";
    }

    [Test] static void The_lock_screen_draws_the_day_as_it_was_and_will_be()
    {
        Check.Equal("17:00 Play | 1080 1085 1140 | 19:00 Study, 21:00 Over", Draw("2026-12-28 18:05", null, (Mode.Play, 1020, 1080)), "the play minutes are gone at 21:00;");
        Check.Equal("17:00 Play | 1050 1060 1140 | 19:00 Study, 21:00 Play", Draw("2026-12-28 17:40", rules => rules.LockUntil = PretendPc.At("2026-12-28 19:00"), (Mode.Play, 1020, 1050)), "and are not here;");
        Check.Equal(" | 0 930 1020 | 17:00 Play, 18:00 Rest", Draw("2026-12-28 15:30"), "nothing is claimed about a PC nobody used;");
        Check.Equal("17:00 Play, 19:00 Study | 1260 1330 1020 | ", Draw("2026-12-28 22:10", null, (Mode.Play, 1020, 1080), (Mode.Study, 1140, 1260)), "tomorrow is told by the large time alone;");
        Check.Equal(" | 0 1380  | ", Draw("2026-12-28 23:00", rules => rules.Dates["2026-12-29"] = new DayPlan()), "no time to draw;");
        Check.True(Schedule.Picture(PretendPc.SchoolRules(), DateTime.Parse("2026-12-28 18:05"), new DayCount(), new Verdict(Mode.Locked, 0, "VPN", canAsk: false)) == null, "a VPN has no end in time");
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

    [Test] static void The_day_goes_on_after_an_update_from_a_version_that_did_not_draw_it()
    {
        var journal = Json.Read<Journal>("{\"Counts\":{\"a\":{\"Day\":\"2026-12-28\",\"Play\":1200,\"Study\":60}}}");
        var count = journal.CountFor("a", "2026-12-28");
        count.Use(Mode.Play, 1030);
        count.Use(Mode.Play, 1050);   // a break is no new line
        count.Use(Mode.Study, 1140);
        count = Json.Read<Journal>(Json.Write(journal)).CountFor("a", "2026-12-28");
        Check.Equal("1200 Play 1030-1050, Study 1140-1140", $"{count.Play} {string.Join(", ", count.Used.Select(used => $"{used.Mode} {used.From}-{used.To}"))}");
    }

    [Test] static void Times_never_run_backwards_at_midnight()
    {
        var journal = new Journal();
        journal.AddUsage("a", DateTime.Parse("2026-12-29 00:00:04"), 10, Mode.Extra, "Word", "");
        Check.Equal("2026-12-29 00:00:00", $"{journal.Usage[0].Day} {journal.Usage[0].Start}");
    }
}
