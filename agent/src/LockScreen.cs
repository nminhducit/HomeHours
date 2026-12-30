using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;

namespace HomeHours;

/// <summary>
/// What covers the screen while the PC is locked: one column that says why, how long, and lets the child ask for more time,
/// beside the line of the day with a ring at the present minute. Asking is two taps: how long, then what for.
/// </summary>
sealed class LockScreen
{
    const double Wide = 1600, LeastHigh = 860, HoursAt = 104, LineAt = 261, WordsAt = 296, Row = 83;
    static readonly int[] AskMinutes = [15, 30, 60];
    static readonly Brush Ink = Brush("#16303b"), Soft = Brush("#48616b"), Faint = Brush("#9fb4bc"), BandColor = Brush("#cbdce3");
    static Brush Brush(string color) => (Brush)new BrushConverter().ConvertFromString(color);

    public readonly Window Window;
    readonly Action<int, string> send;
    ToCompanion state = new();
    int wanted, sent, looked;   // minutes: chosen but without a reason yet, on its way to the parents, under the mouse

    public LockScreen(Window window, Action<int, string> send)
    {
        Window = window;
        this.send = send;
        window.SizeChanged += (_, _) => Draw();
        window.KeyDown += (_, key) => { if (key.Key == Key.Escape && wanted > 0) Choose(0); };
    }

    internal T Find<T>(string name) where T : class => (T)Window.FindName(name);

    /// <summary>Every lock starts without the last question and its answer.</summary>
    public void Clean()
    {
        wanted = sent = looked = 0;
        Answer("");
    }

    public void Show(ToCompanion now)
    {
        // It comes every two seconds. The buttons stay as they are, or the child's click and typing would be lost.
        var asked = state.CanAsk != now.CanAsk || Find<WrapPanel>("Ask").Children.Count == 0;
        state = now;
        Speak();
        if (asked) Offer();
        Draw();
    }

    /// <summary>The parents' words. A question that was on its way is answered by them, so the child may ask again.</summary>
    public void Answer(string text)
    {
        sent = 0;
        Find<TextBlock>("Answer").Text = text;
        Find<TextBlock>("Answer").Visibility = text == "" ? Visibility.Collapsed : Visibility.Visible;
        Offer();
        Draw();
    }

    void Speak()
    {
        var t = AgentText.T;
        var opens = state.Day?.Opens;
        var (title, more) = Notice.Split(state.Detail ?? "");
        Find<TextBlock>("Reason").Text = state.Reason;
        // Without a time to wait for, the large words are what to do about it, or that today is over.
        Find<TextBlock>("Statement").Text = opens != null ? "" : title != "" ? title : state.Reason;
        Find<TextBlock>("Reason").Visibility = opens == null && title == "" ? Visibility.Collapsed : Visibility.Visible;
        Find<TextBlock>("Statement").Visibility = opens != null ? Visibility.Collapsed : Visibility.Visible;
        Find<TextBlock>("Then").Text = opens == null ? more : opens.Tomorrow ? t.OpensTomorrow(opens.Study) : t.OpensIn(opens.Study);
        Find<TextBlock>("Then").Visibility = Find<TextBlock>("Then").Text == "" ? Visibility.Collapsed : Visibility.Visible;

        var number = Find<TextBlock>("Number");
        number.Visibility = opens == null ? Visibility.Collapsed : Visibility.Visible;
        number.Inlines.Clear();
        if (opens == null) return;
        AutomationProperties.SetName(number, state.Detail);
        void Large(string text) => number.Inlines.Add(new Run(text));
        void Small(string text) => number.Inlines.Add(new Run(text) { FontSize = 58, FontWeight = FontWeights.Normal });
        var wait = Math.Max(1, opens.At - state.Day.Now);
        if (opens.Tomorrow) Large(Clock(opens.At));
        else if (wait < 60) { Large($"{wait}"); Small($" {t.Minute}"); }
        else { Large($"{wait / 60}"); Small($" {t.Hour} "); if (wait % 60 > 0) Large($"{wait % 60:00}"); }
    }

    static string Clock(int minute) => TimeSpan.FromMinutes(minute % 1440).ToString(@"hh\:mm");

    // ----- Asking -----

    void Choose(int minutes) { wanted = minutes; looked = 0; Offer(); Draw(); Find<WrapPanel>("Ask").Children.OfType<Button>().Skip(minutes > 0 ? 1 : 0).FirstOrDefault()?.Focus(); }

    void SendAsk(string reason)
    {
        (sent, wanted) = (wanted, 0);
        Find<TextBlock>("Answer").Visibility = Visibility.Collapsed;
        send(sent, reason);
        Offer();
        Draw();
    }

    void Offer()
    {
        var t = AgentText.T;
        var ask = Find<WrapPanel>("Ask");
        ask.Children.Clear();
        ask.Visibility = state.CanAsk ? Visibility.Visible : Visibility.Collapsed;
        if (!state.CanAsk) return;
        if (sent > 0)
        {
            var told = Words(t.AskSent(sent), Ink);
            AutomationProperties.SetLiveSetting(told, AutomationLiveSetting.Polite);
            ask.Children.Add(told);
        }
        else if (wanted == 0)
        {
            ask.Children.Add(Words(t.AskMore, Soft));
            foreach (var minutes in AskMinutes)
            {
                var button = Tap("Pick", t.AskTime(minutes), () => Choose(minutes));
                button.MouseEnter += (_, _) => Look(minutes);
                button.MouseLeave += (_, _) => Look(0);
                button.GotKeyboardFocus += (_, _) => Look(minutes);
                button.LostKeyboardFocus += (_, _) => Look(0);
                ask.Children.Add(button);
            }
        }
        else
        {
            ask.Children.Add(Tap("Back", t.AskFor(wanted), () => Choose(0)));
            foreach (var reason in t.AskReasons) ask.Children.Add(Tap("Pick", char.ToLower(reason[0]) + reason.Substring(1), () => SendAsk(reason)));
            var own = new TextBox { Style = (Style)Window.FindResource("Own"), Tag = t.AskOther, MaxLength = 200 };
            AutomationProperties.SetName(own, t.AskOther);
            var go = Tap("Pick", t.AskSend, () => SendAsk(own.Text.Trim()));
            go.Visibility = Visibility.Collapsed;
            own.TextChanged += (_, _) => go.Visibility = own.Text.Trim() == "" ? Visibility.Collapsed : Visibility.Visible;
            own.KeyDown += (_, key) => { if (key.Key == Key.Enter && own.Text.Trim() != "") SendAsk(own.Text.Trim()); };
            ask.Children.Add(own);
            ask.Children.Add(go);
        }
    }

    Button Tap(string style, string text, Action act)
    {
        var button = new Button { Style = (Style)Window.FindResource(style), Content = text };
        button.Click += (_, _) => act();
        return button;
    }

    static TextBlock Words(string text, Brush color) => new() { Text = text, Foreground = color, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 28, 0) };

    void Look(int minutes) { looked = minutes; Draw(); }

    // ----- The line of the day -----

    void Draw()
    {
        if (Window.ActualWidth < 1) return;
        var scale = Math.Min(Window.ActualWidth / Wide, Window.ActualHeight / LeastHigh);
        var sheet = Find<Grid>("Sheet");
        sheet.LayoutTransform = new ScaleTransform(scale, scale);
        double high = Window.ActualHeight / scale;

        var canvas = Find<Canvas>("Day");
        canvas.Children.Clear();
        var day = state.Day;
        // Long words from the parents need the room of the lines.
        var roomy = Find<TextBlock>("Answer").Text.Length <= 160;
        List<DayLine> before = roomy ? day?.Before ?? [] : [], after = roomy ? day?.After ?? [] : [];
        double top = before.Count == 0 ? 0 : before.Count * Row + 22, bottom = high - (after.Count == 0 ? 0 : after.Count * Row + 10);
        Find<Border>("Band").Margin = new Thickness(0, top, 0, high - bottom);
        if (day == null) return;

        var opens = day.Opens == null ? 0 : day.Opens.At + (day.Opens.Tomorrow ? 1440 : 0);
        var share = opens > day.LockedAt ? Math.Max(0, Math.Min(1, (double)(day.Now - day.LockedAt) / (opens - day.LockedAt))) : 0;
        var here = Math.Max(top + 54, Math.Min(bottom - 54, top + share * (bottom - top)));

        Stroke(canvas, 0, high, Faint, 1);
        Stroke(canvas, 0, here, Ink, 3.2);
        double there = -1000;
        var minutes = sent + wanted > 0 ? sent + wanted : looked;
        if (minutes > 0)
        {
            there = Math.Min(high - 28, Math.Max(here + 50, PlaceOf(day.Now + minutes)));
            Stroke(canvas, here, there, Ink, 3.2, dotted: true);
            Ring(canvas, there, 15, 3.2);
            Hour(canvas, there, Clock(day.Now + minutes), Ink);
        }
        for (var i = 0; i < before.Count; i++) Line(22 + i * Row + Row / 2, before[i], AgentText.T.Did, Soft);
        for (var i = 0; i < after.Count; i++) Line(bottom + i * Row + Row / 2, after[i], AgentText.T.Will, i == 0 ? Ink : Soft);
        Ring(canvas, here, 24, 5.8);
        Hour(canvas, here, Clock(day.Now), Ink, FontWeights.SemiBold);

        void Line(double y, DayLine line, Dictionary<string, string> words, Brush color)
        {
            if (Math.Abs(y - there) > 46) Hour(canvas, y, Clock(line.At), color);
            Place(canvas, WordsAt, y, new TextBlock { Text = words.TryGetValue(line.What, out var text) ? text : "", Foreground = color });
        }
        double PlaceOf(int minute)
        {
            if (opens == 0 || minute <= opens) return opens <= day.LockedAt ? here : top + (double)(minute - day.LockedAt) / (opens - day.LockedAt) * (bottom - top);
            if (after.Count < 2) return high;
            return bottom + Math.Min(1, (double)(minute - after[0].At) / (after[1].At - after[0].At)) * Row;
        }
    }

    static void Stroke(Canvas canvas, double from, double to, Brush color, double thickness, bool dotted = false) => canvas.Children.Add(new Line
    {
        X1 = LineAt, X2 = LineAt, Y1 = from, Y2 = to, Stroke = color, StrokeThickness = thickness, StrokeDashArray = dotted ? [1.2, 2.2] : null,
    });

    static void Ring(Canvas canvas, double y, double size, double thickness)
    {
        var ring = new Ellipse { Width = size, Height = size, Stroke = Ink, StrokeThickness = thickness, Fill = BandColor };
        Canvas.SetLeft(ring, LineAt - size / 2);
        Canvas.SetTop(ring, y - size / 2);
        canvas.Children.Add(ring);
    }

    static void Hour(Canvas canvas, double y, string text, Brush color, FontWeight? weight = null) =>
        Place(canvas, HoursAt, y, new TextBlock { Text = text, Foreground = color, FontWeight = weight ?? FontWeights.Normal });

    static void Place(Canvas canvas, double x, double y, TextBlock text)
    {
        text.LineHeight = 32;
        text.LineStackingStrategy = LineStackingStrategy.BlockLineHeight;
        Canvas.SetLeft(text, x);
        Canvas.SetTop(text, y - 16);
        canvas.Children.Add(text);
    }
}
