using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;

namespace HomeHours;

/// <summary>The only window a parent sees on the PC: install, or remove.</summary>
sealed class Setup
{
    readonly Window window;

    public static int Run()
    {
        if (!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
        {
            try { Process.Start(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location) { UseShellExecute = true, Verb = "runas" }); }
            catch (Win32Exception) { MessageBox.Show("HomeHours cần quyền quản trị. Chạy lại rồi bấm Có (Yes) nhé.\nHomeHours needs administrator rights. Run it again and click Yes.", "HomeHours"); }
            return 0;
        }
        return new Application().Run(new Setup(Installer.IsInstalled).window);
    }

    public Setup(bool installed)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Setup.xaml");
        window = (Window)XamlReader.Load(stream);
        // An English Windows is common in Vietnam, its clock tells more.
        vietnamese = CultureInfo.CurrentCulture.TwoLetterISOLanguageName == "vi" || TimeZoneInfo.Local.Id == "SE Asia Standard Time";
        Find<RadioButton>(vietnamese ? "Vietnamese" : "English").IsChecked = true;
        Find<RadioButton>("Vietnamese").Checked += (_, _) => Speak(true);
        Find<RadioButton>("English").Checked += (_, _) => Speak(false);
        Show(installed ? "RemovePanel" : "InstallPanel");
        if (installed) PrepareRemoval(); else PrepareInstall();
        Speak(vietnamese);
    }

    // ----- Two languages, one at a time. The family's choice in Telegram is not known here yet. -----

    bool vietnamese;

    void Speak(bool inVietnamese) { vietnamese = inVietnamese; Translate(window); }

    void Translate(FrameworkElement part)
    {
        if (part.Tag is string both)
        {
            if (part is TextBlock block) block.Text = Pick(both, vietnamese);
            else if (part is ContentControl control) control.Content = Pick(both, vietnamese);
        }
        foreach (var child in LogicalTreeHelper.GetChildren(part).OfType<FrameworkElement>()) Translate(child);
    }

    /// <summary>Texts come as "Vietnamese\nEnglish". What a server says comes in one language already.</summary>
    public static string Pick(string both, bool vietnamese)
    {
        var lines = both.Split('\n');
        return lines.Length == 2 ? lines[vietnamese ? 0 : 1].Trim() : both;
    }

    void Put(string name, string both) { Find<TextBlock>(name).Tag = both; Translate(Find<TextBlock>(name)); }

    public Window Window => window;
    T Find<T>(string name) where T : class => (T)window.FindName(name);
    void Show(string panel) { foreach (var name in new[] { "InstallPanel", "RemovePanel", "DonePanel" }) Find<StackPanel>(name).Visibility = name == panel ? Visibility.Visible : Visibility.Collapsed; }
    void Say(string text, bool bad = false) { Put("Status", text); Find<TextBlock>("Status").Foreground = (Brush)new BrushConverter().ConvertFromString(bad ? "#9c2f21" : "#48616b"); }

    // ----- Install -----

    void PrepareInstall()
    {
        Find<TextBox>("Address").Text = AddressAtTheEnd(File.ReadAllBytes(Assembly.GetExecutingAssembly().Location));
        var accounts = Accounts.All().Where(account => account.Enabled).ToList();
        var list = Find<ListBox>("ChildAccount");
        list.ItemsSource = accounts;
        list.DisplayMemberPath = "Label";
        list.SelectionChanged += (_, change) =>
        {
            // Ctrl and a click would leave no account chosen.
            if (list.SelectedItem is Account child) Explain(child, accounts); else if (change.RemovedItems.Count > 0) list.SelectedItem = change.RemovedItems[0];
        };
        // Most families have one account, or the child's is the standard one.
        list.SelectedItem = accounts.FirstOrDefault(account => !account.IsAdministrator) ?? accounts.FirstOrDefault(account => account.Name.Equals(Environment.UserName, StringComparison.OrdinalIgnoreCase)) ?? accounts.FirstOrDefault();
        Find<Button>("InstallButton").Click += async (_, _) => await Try(Install);
    }

    bool needsParent;

    void Explain(Account child, System.Collections.Generic.List<Account> accounts)
    {
        var others = accounts.Where(account => account.IsAdministrator && account != child).ToList();
        needsParent = child.IsAdministrator && others.Count == 0;
        Find<StackPanel>("ParentPanel").Visibility = needsParent ? Visibility.Visible : Visibility.Collapsed;
        var open = others.FirstOrDefault(account => Accounts.HasNoPassword(account.Name));
        Put("AccountNote", needsParent ? $"{child.Name} đang là quản trị viên, nên con gỡ được mọi thứ. HomeHours sẽ tạo một tài khoản quản trị cho bố mẹ và đổi {child.Name} thành tài khoản thường. File và phần mềm của con giữ nguyên.\n{child.Name} is an administrator, so your child could remove everything. HomeHours will create a parent administrator account and change {child.Name} to a standard account. Your child's files and apps are kept."
            : child.IsAdministrator ? $"{child.Name} sẽ được đổi thành tài khoản thường. Bố mẹ quản trị máy bằng tài khoản {others[0].Name}.\n{child.Name} will be changed to a standard account. Parents manage the PC with the {others[0].Name} account."
            : open != null ? $"Tài khoản quản trị {open.Name} chưa có mật khẩu. Đặt mật khẩu cho nó, nếu không con đăng nhập vào đó thì không bị giới hạn gì.\nThe administrator account {open.Name} has no password. Set one, or your child can sign in there with no limits." : "");
    }

    /// <summary>The server wrote its address and a code behind the program, see index.js.</summary>
    public static string AddressAtTheEnd(byte[] file)
    {
        var tail = Encoding.UTF8.GetString(file, Math.Max(0, file.Length - 300), Math.Min(300, file.Length));
        var note = Regex.Match(tail, @"\nHomeHours\|(https?://[^|\s]+)\|([A-Z0-9]{8})$");
        return note.Success ? $"{note.Groups[1].Value}/s/{note.Groups[2].Value}" : "";
    }

    async Task Install()
    {
        var address = Regex.Match(Find<TextBox>("Address").Text.Trim(), @"^((?:https?://)?[^/\s]+)/s/([A-Za-z0-9]{8})/?$");
        if (!address.Success) throw new InvalidOperationException("Địa chỉ kết nối chưa đúng. Nhắn \"thêm máy\" cho bot để lấy, ví dụ homehours.ten.workers.dev/s/K7Q2M9XD.\nThat connection address isn't right. Send \"/pair\" to the bot to get one, e.g. homehours.ten.workers.dev/s/K7Q2M9XD.");
        var choice = new SetupChoice
        {
            Server = address.Groups[1].Value.StartsWith("http") ? address.Groups[1].Value : "https://" + address.Groups[1].Value,
            Code = address.Groups[2].Value.ToUpperInvariant(), Child = (Account)Find<ListBox>("ChildAccount").SelectedItem,
        };
        if (needsParent)
        {
            choice.ParentName = Find<TextBox>("ParentName").Text.Trim();
            choice.ParentPassword = Find<PasswordBox>("Password").Password;
            if (!Regex.IsMatch(choice.ParentName, @"^[^""/\\\[\]:;|=,+*?<>@]{1,20}$")) throw new InvalidOperationException("Tên tài khoản của bố mẹ chưa hợp lệ.\nThe parent account name isn't valid.");
            if (Accounts.All().Any(account => account.Name.Equals(choice.ParentName, StringComparison.OrdinalIgnoreCase))) throw new InvalidOperationException($"Máy đã có tài khoản {choice.ParentName}. Chọn tên khác nhé.\nThis PC already has an account named {choice.ParentName}. Choose another name.");
            if (choice.ParentPassword.Length < 6) throw new InvalidOperationException("Mật khẩu của bố mẹ cần ít nhất 6 ký tự.\nThe parent password needs at least 6 characters.");
            if (choice.ParentPassword != Find<PasswordBox>("PasswordAgain").Password) throw new InvalidOperationException("Hai lần nhập mật khẩu chưa giống nhau.\nThe two passwords don't match.");
        }
        await Task.Run(() => Installer.Install(choice, text => window.Dispatcher.Invoke(() => Say(text))));
        Say("");
        Show("DonePanel");
        Put("DoneText", choice.Child.IsAdministrator
            ? $"Khởi động lại máy để {choice.Child.Name} thành tài khoản thường.{(needsParent ? $" Từ giờ bố mẹ đăng nhập bằng {choice.ParentName}." : "")} Mọi thứ còn lại chỉnh trong Telegram.\nRestart the PC so {choice.Child.Name} becomes a standard account.{(needsParent ? $" From now on, parents sign in with {choice.ParentName}." : "")} Everything else is managed in Telegram."
            : "HomeHours đang chạy. Mọi thứ còn lại chỉnh trong Telegram.\nHomeHours is running. Everything else is managed in Telegram.");
        Find<Button>("RestartButton").Visibility = choice.Child.IsAdministrator ? Visibility.Visible : Visibility.Collapsed;
        Find<Button>("RestartButton").Click += (_, _) => Command.Start("shutdown.exe", "/r /t 3");
        Find<Button>("CloseButton").Click += (_, _) => window.Close();
    }

    // ----- Remove -----

    void PrepareRemoval() => Find<Button>("RemoveButton").Click += async (_, _) => await Try(async () =>
    {
        var key = Find<TextBox>("RemoveKey").Text;
        if (!Installer.IsRemoveKey(key)) throw new InvalidOperationException("Mã chưa đúng. Mã nằm trong tin nhắn lúc kết nối máy, và ở trang quản lý, mục Cài đặt.\nThat key isn't right. It's in the message from when the PC was connected, and on the management page under Settings.");
        Say("Đang gỡ...\nRemoving...");
        var gone = await Task.Run(() => { Installer.RequestRemoval(key); return Installer.WaitRemoved(TimeSpan.FromSeconds(60)); });
        Say("");
        Show("DonePanel");
        Put("DoneTitle", gone ? "Đã gỡ HomeHours\nHomeHours is removed" : "Đang gỡ HomeHours\nRemoving HomeHours");
        Put("DoneText", gone
            ? "Trình duyệt và các cài đặt của Windows đã trở lại như cũ, riêng DNS được đặt về tự động. Tài khoản của con vẫn là tài khoản thường.\nThe browser and Windows settings are back to normal, with DNS set to automatic. Your child's account stays a standard account."
            : "Đã nhận lệnh gỡ. Nếu chưa xong, khởi động lại máy là hoàn tất.\nThe removal request was received. If it hasn't finished, restart the PC to complete it.");
        Find<Button>("CloseButton").Click += (_, _) => window.Close();
    });

    async Task Try(Func<Task> action)
    {
        window.Cursor = System.Windows.Input.Cursors.Wait;
        Find<StackPanel>("InstallPanel").IsEnabled = Find<StackPanel>("RemovePanel").IsEnabled = false;
        try { await action(); }
        catch (Exception problem) when (problem is HttpRequestException { InnerException: not null } or TaskCanceledException)   // no answer at all; what the server says has no inner one
        {
            Say("Không kết nối được tới máy chủ. Kiểm tra mạng và địa chỉ kết nối.\nCouldn't reach the server. Check the internet and the connection address.", bad: true);
        }
        catch (Exception problem) { Say(problem.InnerException?.Message is { } inner && problem is AggregateException ? inner : problem.Message, bad: true); }
        finally { window.Cursor = null; Find<StackPanel>("InstallPanel").IsEnabled = Find<StackPanel>("RemovePanel").IsEnabled = true; }
    }
}
