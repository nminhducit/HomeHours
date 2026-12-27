using System;

namespace HomeHours;

/// <summary>Every string the agent shows the child — the lock screen, the toasts, the ask-for-time buttons — and the
/// weak-spot checks the parents read. The family picks one language in Telegram; it arrives in the sync answer and,
/// for the companion in the child's session, over the pipe. Until then it is Vietnamese.</summary>
sealed class Strings
{
    // Lock-screen reasons (Schedule.Decide). Also stored as the "locked" event the parents see.
    public string LockedByParent, NotYet, SeeTomorrow, SafeMode, VpnDanger;
    public Func<int, string> PlayedOut;       // played out the day's play minutes
    public Func<string, string> ReopenAt;     // leading space; takes "hh:mm"

    // Toasts the service sends the child (Guard).
    public string StudyBrowsers, FilterBrowsers, BrowserNotFiltered, AskedAlready, AskSent, UnknownApp;
    public Func<int, string> WarnLock, WarnStudy;
    public Func<string, string> Bypass, Refused, ClosedStudy, UnknownClosed;

    // The companion's own UI (Cover.xaml, Toast.xaml, the desktop label).
    public string HomeScreen, CoverStill, CoverWhy, CoverSent, Close;
    public Func<int, string> CoverAsk;        // 15/30 -> minutes, 60 -> one hour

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
        LockedByParent = "Bố mẹ đã khoá máy.",
        NotYet = "Chưa tới giờ dùng máy.",
        SeeTomorrow = " Hẹn con ngày mai.",
        SafeMode = "Máy đang ở chế độ Safe Mode. Con khởi động lại máy bình thường nhé.",
        VpnDanger = "Máy đang đi qua VPN hoặc mạng lạ. Con tắt VPN đi để dùng tiếp nhé.",
        PlayedOut = max => $"Con đã dùng hết {max} phút chơi hôm nay.",
        ReopenAt = time => $" Máy mở lại lúc {time}.",

        StudyBrowsers = "Tới giờ học rồi. Con mở lại trình duyệt để vào các trang học nhé.",
        FilterBrowsers = "Trình duyệt vừa được bật bộ lọc. Con mở lại nhé.",
        BrowserNotFiltered = "Trình duyệt này không lọc được trang xấu. Con dùng Chrome hoặc Edge nhé.",
        AskedAlready = "Con vừa hỏi rồi, chờ bố mẹ trả lời nhé.",
        AskSent = "Đã gửi cho bố mẹ.",
        UnknownApp = "(không rõ)",
        WarnLock = minutes => $"Còn {minutes} phút nữa máy khoá. Con lưu bài nhé.",
        WarnStudy = minutes => $"Còn {minutes} phút nữa tới giờ học. Game sẽ đóng, trình duyệt chỉ mở trang học.",
        Bypass = name => $"{name} không dùng được trên máy này.",
        Refused = name => $"{name} hiện không mở được trên máy này.",
        ClosedStudy = name => $"Đang giờ học nên {name} đã được đóng.",
        UnknownClosed = name => $"{name} chưa mở được trên máy này, con chờ một chút nhé.",

        HomeScreen = "Màn hình chính",
        CoverStill = "Bài con đang làm vẫn còn nguyên. Một lát nữa máy sẽ về màn hình đăng nhập.",
        CoverWhy = "Cần thêm giờ? Nói với bố mẹ lý do",
        CoverSent = "Đã gửi cho bố mẹ. Được cho thêm thì màn hình này tự mở.",
        Close = "Đóng",
        CoverAsk = n => n < 60 ? $"Xin {n} phút" : "Xin 1 giờ",

        NoPassword = name => $"Tài khoản quản trị \"{name}\" chưa có mật khẩu. Con đăng nhập vào đó là gỡ được HomeHours.",
        Unwatched = name => $"Tài khoản \"{name}\" không được trông. Con đăng nhập vào đó thì không có giới hạn nào.",

        Drift = off => off < 7200 ? $"{off / 60} phút" : off < 172800 ? $"{off / 3600} giờ" : $"{off / 86400} ngày",
        Gap = (mins, safe) => $"khoảng {mins} phút{(safe ? ", ở Safe Mode" : "")}",
    };

    public static readonly Strings En = new()
    {
        LockedByParent = "Your parents locked the PC.",
        NotYet = "It's not time to use the PC yet.",
        SeeTomorrow = " See you tomorrow.",
        SafeMode = "The PC is in Safe Mode. Please restart it normally.",
        VpnDanger = "The PC is on a VPN or an unknown network. Turn the VPN off to keep using it.",
        PlayedOut = max => $"You've used up all {max} play minutes for today.",
        ReopenAt = time => $" The PC reopens at {time}.",

        StudyBrowsers = "Study time has started. Reopen your browser to visit study sites.",
        FilterBrowsers = "The browser filter just turned on. Please reopen the browser.",
        BrowserNotFiltered = "This browser can't filter bad sites. Please use Chrome or Edge.",
        AskedAlready = "You just asked — wait for your parents to reply.",
        AskSent = "Sent to your parents.",
        UnknownApp = "(unknown)",
        WarnLock = minutes => $"{minutes} min until the PC locks. Save your work.",
        WarnStudy = minutes => $"{minutes} min until study time. Games will close and the browser will open study sites only.",
        Bypass = name => $"{name} can't be used on this PC.",
        Refused = name => $"{name} can't be opened on this PC right now.",
        ClosedStudy = name => $"It's study time, so {name} was closed.",
        UnknownClosed = name => $"{name} can't open on this PC yet — hang on a moment.",

        HomeScreen = "Home screen",
        CoverStill = "Your work is still there. In a moment the PC will return to the sign-in screen.",
        CoverWhy = "Need more time? Tell your parents why",
        CoverSent = "Sent to your parents. If they grant more time, this screen opens by itself.",
        Close = "Close",
        CoverAsk = n => n < 60 ? $"Ask {n} min" : "Ask 1 hour",

        NoPassword = name => $"Administrator account \"{name}\" has no password. Your child can sign in there and remove HomeHours.",
        Unwatched = name => $"Account \"{name}\" isn't watched. Your child can sign in there with no limits.",

        Drift = off => off < 7200 ? $"{off / 60} min" : off < 172800 ? $"{off / 3600}h" : $"{off / 86400} days",
        Gap = (mins, safe) => $"about {mins} min{(safe ? ", in Safe Mode" : "")}",
    };
}
