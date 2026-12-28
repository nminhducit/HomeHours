using System;
using System.IO.Pipes;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

namespace HomeHours.Tests;

/// <summary>The real lock screen, placed beyond the edge of every monitor.</summary>
static class CompanionTests
{
    static string Status => Companion.Find<TextBlock>("Status").Text;
    static void Click(string button) => Companion.Find<Button>(button).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));

    [Test] static void Both_languages_have_every_text()
    {
        foreach (var field in typeof(Strings).GetFields())
            Check.True(field.GetValue(AgentText.Vi) != null && field.GetValue(AgentText.En) != null, field.Name);
        Check.Equal(AgentText.Vi.CoverReasons.Length, AgentText.En.CoverReasons.Length);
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

        var locked = new ToCompanion { Mode = "Locked", Reason = "Hết giờ chơi hôm nay", Detail = "", CanAsk = true };
        Companion.ShowState(locked);
        Click("Why0");
        Click("Ask30");
        var ask = Json.Read<FromCompanion>(new System.IO.StreamReader(service).ReadLine()).Ask;
        Check.Equal("time 30 Làm bài tập", $"{ask.Kind} {ask.Minutes} {ask.Reason}", "one tap fills in the reason;");
        Check.Equal(AgentText.Vi.AskSent, Status);

        Companion.ShowToast("Bố mẹ chưa cho thêm giờ lần này.");
        Companion.ShowState(locked);
        Check.Equal("Bố mẹ chưa cho thêm giờ lần này.", Status, "a no is read on the lock screen, which covers the toast;");

        Companion.ShowState(new ToCompanion { Mode = "Extra", Left = 30 });
        Check.True(!Companion.covers[0].IsVisible, "extra time takes the lock screen away");
        Companion.ShowState(locked);
        Check.Equal("", Status + Companion.Find<TextBox>("Why").Text, "the next lock knows nothing of the last question;");

        Companion.ShowState(new ToCompanion { Mode = "Locked", Reason = "VPN", Detail = "", CanAsk = false });
        Check.Equal(Visibility.Collapsed, Companion.Find<StackPanel>("AskPanel").Visibility, "extra time would not open it, so it is not offered;");
        Companion.ShowState(new ToCompanion { Mode = "Play" });
    }
}
