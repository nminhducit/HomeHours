using System;
using System.ServiceProcess;

namespace HomeHours;

/// <summary>One file, three jobs: the installer, the Windows service, and the companion in the child's session.</summary>
static class Program
{
    public const string Version = "1.4.0";

    [STAThread]
    static int Main(string[] args)
    {
        switch (args.Length > 0 ? args[0] : "")
        {
            case "service":
                ServiceBase.Run(new GuardService());
                return 0;
            case "companion":
                return Companion.Run();
            default:
                return Setup.Run();
        }
    }
}
