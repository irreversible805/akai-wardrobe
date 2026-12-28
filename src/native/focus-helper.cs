using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class FocusHelper
{
    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    private static readonly HashSet<string> IgnoredClasses = new HashSet<string>
    {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow", "MSCTFIME UI", "IME", "SysShadow",
        "ForegroundStaging", "TaskListThumbnailWnd"
    };

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")]
    private static extern int DwmGetWindowRectAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")]
    private static extern int DwmGetIntAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    private static string Escape(string value)
    {
        if (value == null) return "";
        StringBuilder sb = new StringBuilder(value.Length + 16);
        foreach (char c in value)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\b': sb.Append("\\b"); break;
                case '\f': sb.Append("\\f"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 32) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        return sb.ToString();
    }

    private static string ReadTitle(IntPtr hWnd)
    {
        int length = GetWindowTextLength(hWnd);
        StringBuilder sb = new StringBuilder(Math.Max(length + 2, 256));
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static string CollectWindows()
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"windows\":[");
        bool first = true;
        try
        {
            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                try
                {
                    if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
                    StringBuilder cls = new StringBuilder(128);
                    GetClassName(hWnd, cls, cls.Capacity);
                    string className = cls.ToString();
                    if (IgnoredClasses.Contains(className)) return true;

                    int cloaked = 0;
                    try
                    {
                        if (DwmGetIntAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
                    }
                    catch { }

                    RECT rect = new RECT();
                    bool got = false;
                    try
                    {
                        got = DwmGetWindowRectAttribute(hWnd, 9, out rect, Marshal.SizeOf(typeof(RECT))) == 0;
                    }
                    catch { got = false; }
                    if (!got && !GetWindowRect(hWnd, out rect)) return true;

                    int w = rect.Right - rect.Left;
                    int h = rect.Bottom - rect.Top;
                    if (w < 100 || h < 60) return true;

                    uint pid = 0;
                    GetWindowThreadProcessId(hWnd, out pid);
                    string procName = "";
                    if (pid != 0)
                    {
                        try
                        {
                            using (Process proc = Process.GetProcessById((int)pid))
                            {
                                procName = proc.ProcessName;
                            }
                        }
                        catch { procName = ""; }
                    }

                    if (!first) sb.Append(",");
                    first = false;
                    sb.Append("{\"x\":").Append(rect.Left)
                      .Append(",\"y\":").Append(rect.Top)
                      .Append(",\"w\":").Append(w)
                      .Append(",\"h\":").Append(h)
                      .Append(",\"pid\":").Append(pid)
                      .Append(",\"process\":\"").Append(Escape(procName)).Append("\"")
                      .Append(",\"cls\":\"").Append(Escape(className)).Append("\"}");
                }
                catch { }
                return true;
            }, IntPtr.Zero);
        }
        catch { }
        sb.Append("]}");
        return sb.ToString();
    }

    private static int Main(string[] args)
    {
        StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        output.AutoFlush = true;

        if (args.Length >= 1 && args[0] == "windows")
        {
            output.WriteLine(CollectWindows());
            return 0;
        }

        if (args.Length >= 2 && args[0] == "close")
        {
            long raw;
            if (!Int64.TryParse(args[1], out raw))
            {
                output.WriteLine("{\"ok\":false,\"error\":\"bad-hwnd\"}");
                return 2;
            }
            IntPtr handle = new IntPtr(raw);
            bool posted = false;
            if (IsWindow(handle))
            {
                posted = PostMessage(handle, 0x0010, IntPtr.Zero, IntPtr.Zero);
            }
            output.WriteLine(posted ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"not-closable\"}");
            return 0;
        }

        IntPtr previousHandle = IntPtr.Zero;
        string previousProcess = null;
        string previousTitle = null;

        while (true)
        {
            IntPtr handle = GetForegroundWindow();
            string processName = "";
            string title = "";
            uint pid = 0;

            if (handle != IntPtr.Zero)
            {
                try
                {
                    GetWindowThreadProcessId(handle, out pid);
                    if (pid != 0)
                    {
                        using (Process process = Process.GetProcessById((int)pid))
                        {
                            processName = process.ProcessName;
                        }
                    }
                }
                catch
                {
                    processName = "";
                }
                try { title = ReadTitle(handle); }
                catch { title = ""; }
            }

            if (handle != previousHandle || processName != previousProcess || title != previousTitle)
            {
                output.WriteLine("{\"hwnd\":\"" + handle.ToInt64().ToString() + "\",\"pid\":" + pid +
                    ",\"process\":\"" + Escape(processName) + "\",\"title\":\"" + Escape(title) + "\"}");
                previousHandle = handle;
                previousProcess = processName;
                previousTitle = title;
            }

            Thread.Sleep(350);
        }
    }
}
