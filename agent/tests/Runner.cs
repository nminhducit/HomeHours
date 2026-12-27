using System;
using System.Linq;
using System.Reflection;

namespace HomeHours.Tests;

[AttributeUsage(AttributeTargets.Method)]
sealed class TestAttribute : Attribute { }

/// <summary>Runs every static method marked [Test]. The method name is the sentence that must hold.</summary>
static class Runner
{
    [STAThread]
    static int Main(string[] args)
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        if (args.Length > 0 && args[0] == "live") return LiveRun.Start(args);
        if (args.Length > 0 && args[0] == "companion") return Companion.Run();

        int failed = 0, passed = 0;
        foreach (var method in typeof(Runner).Assembly.GetTypes().OrderBy(t => t.Name)
            .SelectMany(t => t.GetMethods(BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public))
            .Where(m => m.GetCustomAttribute<TestAttribute>() != null))
        {
            var name = method.DeclaringType.Name + ": " + method.Name.Replace('_', ' ');
            try { method.Invoke(null, null); passed++; Console.WriteLine("  ok    " + name); }
            catch (TargetInvocationException e) { failed++; Console.WriteLine("  FAIL  " + name + Environment.NewLine + e.InnerException); }
        }
        Console.WriteLine($"{passed} passed, {failed} failed");
        return failed;
    }
}

static class Check
{
    public static void Equal<T>(T expected, T actual, string what = "")
    {
        if (!Equals(expected, actual)) throw new Exception($"{what} expected <{expected}> but was <{actual}>");
    }
    public static void True(bool condition, string what) { if (!condition) throw new Exception(what); }
}
