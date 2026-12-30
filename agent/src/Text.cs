using System;
using System.Collections.Generic;

namespace HomeHours;

/// <summary>Every string the agent shows the child - the lock screen, the toasts, the ask-for-time buttons - and the
/// weak-spot checks the parents read. The family picks one language in Telegram; it arrives in the sync answer and,
/// for the companion in the child's session, over the pipe. Until then it is Vietnamese.</summary>
sealed class Strings
{
    // What the child reads avoids "con" and "bạn": the program speaks, not the parents. What the parents read calls the child "con".

    // The lock screen: a title without a full stop, then what comes next. The title also goes into the "locked" event the parents see.
    public string LockedByParent, PlayedOut, NotYet, DoneToday, SafeMode, SafeModeFix, Vpn, VpnFix;
    public Func<string, bool, bool, string> ReopenAt;   // "hh:mm", tomorrow, for studying

    // Toasts the service sends the child (Guard). The first sentence is the title; a number in front of it is shown large (Notice).
    public string StudyBrowsers, FilterBrowsers, BrowserNotFiltered, AskedAlready, UnknownApp;
    public Func<int, string> WarnLock, WarnStudy;
    public Func<string, string> Bypass, Refused, ClosedStudy, UnknownClosed;

    // The companion's own UI (LockScreen, Toast.xaml, the desktop label).
    public string HomeScreen, Close, Hour, Minute;
    public Func<bool, string> OpensIn, OpensTomorrow;   // for studying; goes under "55 min" and under "17:00"
    public Dictionary<string, string> Did, Will;        // the lines of the day, by DayLine.What
    public string AskMore, AskOther, AskSend;
    public string[] AskReasons;
    public Func<int, string> AskTime, AskFor, AskSent;  // minutes

    // Weak-spot checks (Agent.TakeCare) the parents read on the web page.
    public Func<string, string> NoPassword, Unwatched;

    // One event detail the agent builds in words (ServerLink.CheckClock); the rest are names or numbers.
    public Func<long, string> Drift;          // seconds off
    public Func<long, bool, string> Gap;      // minutes the PC ran without us, and whether in Safe Mode
}

/// <summary>The strings for the family's language. <see cref="Lang"/> is set from the server; "vi" until it is.</summary>
static class AgentText
{
    public static string Lang = "vi";
    public static Strings T => Lang == "en" ? En : Vi;

    public static readonly Strings Vi = new()
    {
        LockedByParent = "Bố mẹ đã khoá máy",
        PlayedOut = "Hết giờ chơi hôm nay",
        NotYet = "Chưa tới giờ dùng máy",
        DoneToday = "Hết giờ dùng máy hôm nay",
        SafeMode = "Máy đang ở Safe Mode",
        SafeModeFix = "Khởi động lại máy để dùng tiếp. Khởi động như bình thường, không vào Safe Mode.",
        Vpn = "Máy đang dùng VPN hoặc mạng lạ",
        VpnFix = "Tắt VPN để dùng tiếp. Hoặc nhờ bố mẹ mở giúp.",
        ReopenAt = (time, tomorrow, study) => $"Máy mở lại lúc {time}{(tomorrow ? " ngày mai" : "")}{(study ? " để học" : "")}.",

        StudyBrowsers = "Tới giờ học rồi. Mở lại trình duyệt để vào các trang học nhé.",
        FilterBrowsers = "Trình duyệt vừa được bật bộ lọc. Mở lại để dùng tiếp nhé.",
        BrowserNotFiltered = "Trình duyệt này không lọc được trang xấu. Dùng Chrome hoặc Edge nhé.",
        AskedAlready = "Vừa gửi rồi. Một phút nữa mới gửi lại được nhé.",   // also right when the answer is there already
        UnknownApp = "(không rõ)",
        WarnLock = minutes => $"{minutes} phút nữa máy khoá. Lưu bài nhé.",
        WarnStudy = minutes => $"{minutes} phút nữa tới giờ học. Game sẽ đóng, trình duyệt chỉ mở trang học.",
        Bypass = name => $"{name} không dùng được trên máy này.",
        Refused = name => $"{name} hiện không mở được trên máy này.",
        ClosedStudy = name => $"Đang giờ học nên {name} đã được đóng.",
        UnknownClosed = name => $"{name} chưa mở được trên máy này. Chờ một chút nhé.",

        HomeScreen = "Màn hình chính",
        Close = "Đóng",
        Hour = "giờ",
        Minute = "phút",
        OpensIn = study => study ? "nữa mở lại để học" : "nữa mở lại",
        OpensTomorrow = study => study ? "ngày mai mở lại để học" : "ngày mai mở lại",
        Did = new() { ["Play"] = "Đã chơi", ["Study"] = "Đã học", ["Extra"] = "Đã dùng giờ được cho thêm" },
        Will = new() { ["Play"] = "Chơi", ["Study"] = "Học", ["Rest"] = "Nghỉ", ["Over"] = "Hết giờ" },
        AskMore = "Xin thêm",
        AskOther = "lý do khác",
        AskSend = "Gửi",
        AskReasons = ["Làm bài tập", "Học online", "Chơi nốt ván này"],
        AskTime = n => n < 60 ? $"{n} phút" : "1 giờ",
        AskFor = n => n < 60 ? $"{n} phút để" : "1 giờ để",
        AskSent = n => $"Đã xin thêm {(n < 60 ? $"{n} phút" : "1 giờ")}. Bố mẹ cho thì máy tự mở.",

        NoPassword = name => $"Tài khoản quản trị \"{name}\" chưa có mật khẩu. Con đăng nhập vào đó thì không bị giới hạn gì. Đặt mật khẩu cho nó trong Cài đặt Windows.",
        Unwatched = name => $"HomeHours chưa quản lý tài khoản \"{name}\". Con đăng nhập được vào đó thì không bị giới hạn gì.",

        Drift = off => off < 7200 ? $"{off / 60} phút" : off < 172800 ? $"{off / 3600} giờ" : $"{off / 86400} ngày",
        Gap = (mins, safe) => $"khoảng {mins} phút{(safe ? ", ở Safe Mode" : "")}",
    };

    public static readonly Strings En = new()
    {
        LockedByParent = "Your parents locked the PC",
        PlayedOut = "Play time is over for today",
        NotYet = "It's not PC time yet",
        DoneToday = "PC time is over for today",
        SafeMode = "The PC is in Safe Mode",
        SafeModeFix = "Restart the PC to keep using it. Start it normally, not in Safe Mode.",
        Vpn = "VPN or unknown network",
        VpnFix = "Turn the VPN off to keep using the PC. Or ask your parents to allow this network.",
        ReopenAt = (time, tomorrow, study) => $"It opens again at {time}{(tomorrow ? " tomorrow" : "")}{(study ? " for studying" : "")}.",

        StudyBrowsers = "Study time has started. Reopen your browser to visit study sites.",
        FilterBrowsers = "The browser filter just turned on. Please reopen the browser.",
        BrowserNotFiltered = "This browser can't filter bad sites. Please use Chrome or Edge.",
        AskedAlready = "Just sent. You can send again in a minute.",
        UnknownApp = "(unknown)",
        WarnLock = minutes => $"{minutes} min until the PC locks. Save your work.",
        WarnStudy = minutes => $"{minutes} min until study time. Games will close and the browser will open study sites only.",
        Bypass = name => $"{name} can't be used on this PC.",
        Refused = name => $"{name} can't be opened on this PC right now.",
        ClosedStudy = name => $"It's study time, so {name} was closed.",
        UnknownClosed = name => $"{name} can't open on this PC yet. Hang on a moment.",

        HomeScreen = "Home screen",
        Close = "Close",
        Hour = "h",
        Minute = "min",
        OpensIn = study => study ? "until it opens for studying" : "until it opens",
        OpensTomorrow = study => study ? "tomorrow it opens for studying" : "tomorrow it opens again",
        Did = new() { ["Play"] = "Played", ["Study"] = "Studied", ["Extra"] = "Used bonus time" },
        Will = new() { ["Play"] = "Play time", ["Study"] = "Study time", ["Rest"] = "Break", ["Over"] = "Done for the day" },
        AskMore = "Ask for",
        AskOther = "another reason",
        AskSend = "Send",
        AskReasons = ["Homework", "An online class", "Finishing this round"],
        AskTime = n => n < 60 ? $"{n} min" : "1 hour",
        AskFor = n => n < 60 ? $"{n} min for" : "1 hour for",
        AskSent = n => $"Asked for {(n < 60 ? $"{n} min" : "1 hour")}. If your parents say yes, the PC opens by itself.",

        NoPassword = name => $"Administrator account \"{name}\" has no password. If your child signs in there, nothing is limited. Set a password for it in Windows Settings.",
        Unwatched = name => $"HomeHours doesn't manage account \"{name}\". If your child can sign in there, nothing is limited.",

        Drift = off => off < 7200 ? $"{off / 60} min" : off < 172800 ? $"{off / 3600}h" : $"{off / 86400} days",
        Gap = (mins, safe) => $"about {mins} min{(safe ? ", in Safe Mode" : "")}",
    };
}
