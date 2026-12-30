using System.Text.RegularExpressions;

namespace HomeHours;

/// <summary>How a sentence for the child is set: its number large, its first sentence as the title, the rest below. Nothing is left out.</summary>
static class Notice
{
    /// <summary>"Tới giờ học. Mở lại trình duyệt." becomes a title without its full stop, and the rest.</summary>
    public static (string Title, string More) Split(string text)
    {
        var parts = Regex.Match(text.Trim(), @"^(.{3,90}?)(?:\.\s+|:\s+)(\S.*)$", RegexOptions.Singleline);
        return parts.Success ? (parts.Groups[1].Value, parts.Groups[2].Value) : (Regex.Replace(text.Trim(), @"(?<!\.)\.$", ""), "");
    }

    /// <summary>"5 phút nữa máy khoá" becomes "5" and "phút nữa máy khoá".</summary>
    public static (string Number, string Words) TakeNumber(string title)
    {
        var parts = Regex.Match(title, @"^(\d{1,3}) (\p{L}.*)$", RegexOptions.Singleline);
        return parts.Success ? (parts.Groups[1].Value, parts.Groups[2].Value) : ("", title);
    }
}
