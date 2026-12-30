using System;
using System.IO.Pipes;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

namespace HomeHours.Tests;

/// <summary>The real lock screen, placed beyond the edge of every monitor.</summary>
static class CompanionTests
{
    static string Answer => Companion.screen.Find<TextBlock>("Answer").Text;
    static WrapPanel Ask => Companion.screen.Find<WrapPanel>("Ask");
    static string Offered => string.Join(" | ", Ask.Children.OfType<FrameworkElement>().Where(part => part.Visibility == Visibility.Visible).Select(part => part switch { Button button => (string)button.Content, TextBlock words => words.Text, _ => "[own]" }));
    static void Click(string words) => Ask.Children.OfType<Button>().Single(button => (string)button.Content == words).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));

    [Test] static void Both_languages_have_every_text()
    {
        foreach (var field in typeof(Strings).GetFields())
            Check.True(field.GetValue(AgentText.Vi) != null && field.GetValue(AgentText.En) != null, field.Name);
        foreach (var text in new[] { AgentText.Vi, AgentText.En })
            Check.Equal("Extra Play Study, Over Play Rest Study", string.Join(", ", new[] { text.Did, text.Will }.Select(words => string.Join(" ", words.Keys.OrderBy(key => key)))), "every line of the day has its word;");
    }

    [Test] static void The_lock_screen_shows_the_answer_and_starts_clean_every_time()
    {
        var name = "HomeHours-test-" + Guid.NewGuid();
        using var service = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 65536, 65536);
        Companion.pipe = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.Asynchronous);
        Companion.pipe.Connect(3000);
        service.WaitForConnection();
        Companion.CreateCovers();
        foreach (var window in Companion.covers) { window.Left = -30000; window.ShowActivated = false; }

        var day = new DayPicture { Now = 1085, LockedAt = 1080, Opens = new Opening { At = 1140, Study = true }, Before = [new DayLine { At = 1020, What = "Play" }], After = [new DayLine { At = 1140, What = "Study" }, new DayLine { At = 1260, What = "Over" }] };
        var locked = new ToCompanion { Mode = "Locked", Reason = "Hết giờ chơi hôm nay", Detail = "Máy mở lại lúc 19:00 để học.", CanAsk = true, Day = day };
        Companion.ShowState(Json.Read<ToCompanion>(Json.Write(locked)));   // as it comes over the pipe
        Check.Equal("Xin thêm | 15 phút | 30 phút | 1 giờ", Offered);
        Click("30 phút");
        Check.Equal("30 phút để | làm bài tập | học online | chơi nốt ván này | [own]", Offered);
        var own = Ask.Children.OfType<TextBox>().Single();
        own.Text = "nộp bài";
        Companion.ShowState(locked);
        Check.True(Ask.Children.Contains(own) && Offered.EndsWith("| Gửi"), "what the child is typing survives the state that comes every two seconds");
        Click("30 phút để");
        Click("1 giờ");
        Click("làm bài tập");
        var ask = Json.Read<FromCompanion>(new System.IO.StreamReader(service).ReadLine()).Ask;
        Check.Equal("time 60 Làm bài tập", $"{ask.Kind} {ask.Minutes} {ask.Reason}");
        Check.Equal("Đã xin thêm 1 giờ. Bố mẹ cho thì máy tự mở.", Offered);

        Companion.ShowToast("Bố mẹ chưa cho thêm giờ lần này.");
        Companion.ShowState(locked);
        Check.Equal("Bố mẹ chưa cho thêm giờ lần này.", Answer, "a no is read on the lock screen, which covers the toast;");
        Check.True(Offered.StartsWith("Xin thêm"), "and the child may ask again");

        Companion.ShowState(new ToCompanion { Mode = "Extra", Left = 30 });
        Check.True(!Companion.covers[0].IsVisible, "extra time takes the lock screen away");
        Companion.ShowState(locked);
        Check.Equal("", Answer, "the next lock knows nothing of the last question;");

        Companion.ShowState(new ToCompanion { Mode = "Locked", Reason = AgentText.Vi.Vpn, Detail = AgentText.Vi.VpnFix, CanAsk = false });
        Check.Equal(Visibility.Collapsed, Ask.Visibility, "extra time would not open it, so it is not offered;");
        Check.Equal("Tắt VPN để dùng tiếp", Companion.screen.Find<TextBlock>("Statement").Text);
        Companion.ShowState(new ToCompanion { Mode = "Play" });
    }

    [Test] static void A_notice_is_set_in_three_sizes_and_loses_nothing()
    {
        string Set(string text) { var (title, more) = Notice.Split(text); var (number, rest) = Notice.TakeNumber(title); return $"{number}/{rest}/{more}"; }
        Check.Equal("5/phút nữa máy khoá/Lưu bài nhé.", Set(AgentText.Vi.WarnLock(5)));
        Check.Equal("5/min until the PC locks/Save your work.", Set(AgentText.En.WarnLock(5)));
        Check.Equal("/Bố mẹ nhắn/Xuống ăn cơm nhé. Nhanh lên!", Set("Bố mẹ nhắn: Xuống ăn cơm nhé. Nhanh lên!"));
        Check.Equal("/Mở lại olm.vn được rồi/", Set("Mở lại olm.vn được rồi."));
        Check.Equal("/Chờ chút.../", Set("Chờ chút..."), "dots that mean something stay;");
    }

    [Test] static void The_setup_window_speaks_one_language_at_a_time()
    {
        var setup = new Setup(installed: true);
        var title = ((StackPanel)setup.Window.FindName("RemovePanel")).Children.OfType<Border>().First();
        string Title() => ((TextBlock)((StackPanel)title.Child).Children[0]).Text;
        ((RadioButton)setup.Window.FindName("English")).IsChecked = true;
        Check.Equal("HomeHours is running on this PC", Title());
        ((RadioButton)setup.Window.FindName("Vietnamese")).IsChecked = true;
        Check.Equal("HomeHours đang chạy trên máy này", Title());
        Check.Equal("only one language", Setup.Pick("only one language", true), "a server's answer;");
        setup.Window.Close();
    }

    [Test] static void The_setup_window_always_has_an_account_chosen()
    {
        var setup = new Setup(installed: false);
        var list = (ListBox)setup.Window.FindName("ChildAccount");
        var chosen = list.SelectedItem;
        list.SelectedItem = null;
        Check.True(chosen != null && list.SelectedItem == chosen, "Ctrl and a click change nothing");
        setup.Window.Close();
    }
}
