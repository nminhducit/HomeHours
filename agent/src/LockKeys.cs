using System;
using System.Runtime.InteropServices;

namespace HomeHours;

/// <summary>While the lock cover is up, swallows the keys a child uses to slip past it: Alt+Tab, the Windows key
/// (so Win+Tab, Win+D and the rest never fire), Ctrl/Alt+Esc, Task Manager's Ctrl+Shift+Esc, and Alt+F4.
/// Ctrl+Alt+Del is handled by Windows itself and cannot be blocked here, but the guard relocks the PC when the
/// companion is ended, so killing it from there buys nothing.</summary>
static class LockKeys
{
    const int WH_KEYBOARD_LL = 13, HC_ACTION = 0, WM_KEYDOWN = 0x100, WM_SYSKEYDOWN = 0x104;
    const int VK_TAB = 0x09, VK_ESCAPE = 0x1B, VK_F4 = 0x73, VK_LWIN = 0x5B, VK_RWIN = 0x5C, VK_CONTROL = 0x11;
    const uint LLKHF_ALTDOWN = 0x20;

    [StructLayout(LayoutKind.Sequential)]
    struct KbdHook { public uint VkCode, ScanCode, Flags, Time; public IntPtr Extra; }
    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);

    [DllImport("user32", SetLastError = true)] static extern IntPtr SetWindowsHookExW(int id, HookProc proc, IntPtr module, uint thread);
    [DllImport("user32", SetLastError = true)] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32")] static extern short GetAsyncKeyState(int key);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandleW(string name);

    static IntPtr hook;
    static HookProc proc;   // held in a field so the GC does not collect the callback the OS still calls

    public static void On()
    {
        if (hook != IntPtr.Zero) return;
        proc = Filter;
        hook = SetWindowsHookExW(WH_KEYBOARD_LL, proc, GetModuleHandleW(null), 0);
    }

    public static void Off()
    {
        if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook);
        hook = IntPtr.Zero;
        proc = null;
    }

    static bool Down(int key) => (GetAsyncKeyState(key) & 0x8000) != 0;

    static IntPtr Filter(int code, IntPtr wParam, IntPtr lParam)
    {
        if (code == HC_ACTION && (wParam == (IntPtr)WM_KEYDOWN || wParam == (IntPtr)WM_SYSKEYDOWN))
        {
            var key = (KbdHook)Marshal.PtrToStructure(lParam, typeof(KbdHook));
            if (Blocked((int)key.VkCode, (key.Flags & LLKHF_ALTDOWN) != 0)) return (IntPtr)1;
        }
        return CallNextHookEx(hook, code, wParam, lParam);
    }

    static bool Blocked(int vk, bool alt)
    {
        if (vk == VK_LWIN || vk == VK_RWIN) return true;                 // Start menu, Win+Tab, Win+D, ...
        if (vk == VK_TAB && alt) return true;                            // Alt+Tab
        if (vk == VK_ESCAPE && (alt || Down(VK_CONTROL))) return true;   // Alt+Esc, Ctrl+Esc, Ctrl+Shift+Esc (Task Manager)
        if (vk == VK_F4 && alt) return true;                             // Alt+F4
        return false;
    }
}
