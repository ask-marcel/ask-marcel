using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Notes each window of the desktop that is visible now and was not at Start(). It looks some hundred times a second, and
// Windows also tells it each window that is shown, so a window that is there for one moment only is not missed.
public static class Watch {
  delegate bool EnumProc(IntPtr window, IntPtr more);
  delegate void EventProc(IntPtr hook, uint what, IntPtr window, int item, int child, uint thread, uint time);
  [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr Window; public uint What; public IntPtr W, L; public uint Time; public int X, Y; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint which);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint from, uint to, IntPtr module, EventProc call, uint process, uint thread, uint flags);
  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
  [DllImport("user32.dll")] static extern bool PeekMessage(out Message message, IntPtr window, uint from, uint to, uint remove);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Message message);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int which, out int value, int size);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
  [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint ms);

  class Seen { public string Name = ""; public int Width, Height; public long First, Last; public bool InFront, Cloaked; }
  static readonly HashSet<IntPtr> before = new HashSet<IntPtr>();
  static readonly Dictionary<IntPtr, Seen> found = new Dictionary<IntPtr, Seen>();
  static int looks;
  static volatile bool stop;
  static Thread thread;

  static string NameOf(IntPtr window) {
    var text = new StringBuilder(256);
    GetClassName(window, text, 256);
    uint id;
    GetWindowThreadProcessId(window, out id);
    string program;
    try { program = Process.GetProcessById((int)id).ProcessName; } catch (Exception) { program = "gone"; }
    return text + " of " + program;
  }

  static void Note(IntPtr window, long now) {
    if (before.Contains(window)) return;
    Seen seen;
    if (!found.TryGetValue(window, out seen)) {
      seen = new Seen { Name = NameOf(window), First = now };
      found[window] = seen;
    }
    Box box;
    if (GetWindowRect(window, out box)) {
      seen.Width = Math.Max(seen.Width, box.Right - box.Left);
      seen.Height = Math.Max(seen.Height, box.Bottom - box.Top);
    }
    int cloaked;
    seen.Cloaked = DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0;
    seen.InFront |= GetForegroundWindow() == window;
    seen.Last = now;
  }

  public static void Start() {
    before.Clear();
    found.Clear();
    looks = 0;
    stop = false;
    EnumWindows((window, more) => { if (IsWindowVisible(window)) before.Add(window); return true; }, IntPtr.Zero);
    var ready = new ManualResetEvent(false);
    thread = new Thread(() => {
      var clock = Stopwatch.StartNew();
      EventProc call = (hook, what, window, item, child, from, time) => {
        if (item == 0 && window != IntPtr.Zero && GetAncestor(window, 2) == window && IsWindowVisible(window)) Note(window, clock.ElapsedMilliseconds);
      };
      var shown = SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, call, 0, 0, 0);
      timeBeginPeriod(1);
      ready.Set();
      while (!stop) {
        Message message;
        while (PeekMessage(out message, IntPtr.Zero, 0, 0, 1)) DispatchMessage(ref message);
        EnumWindows((window, more) => { if (IsWindowVisible(window)) Note(window, clock.ElapsedMilliseconds); return true; }, IntPtr.Zero);
        looks++;
        Thread.Sleep(2);
      }
      timeEndPeriod(1);
      UnhookWinEvent(shown);
      GC.KeepAlive(call);
    });
    thread.Start();
    ready.WaitOne();
  }

  // One line for each new window. A window with no size, or one that the desktop does not draw, is no window for a person.
  public static string[] Stop() {
    stop = true;
    thread.Join();
    var lines = new List<string>();
    foreach (var seen in found.Values) {
      var kind = seen.Width > 0 && seen.Height > 0 && !seen.Cloaked ? "WINDOW" : "not drawn";
      lines.Add(kind + ": " + seen.Name + ", " + seen.Width + "x" + seen.Height + ", for " + (seen.Last - seen.First) + " ms" + (seen.InFront ? ", took the keyboard" : ""));
    }
    return lines.ToArray();
  }

  public static int Looks { get { return looks; } }
}
