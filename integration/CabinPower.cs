// Loaded by Windows PowerShell in a child process of the local cabin server.
using System;
using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class CabinPower
{
    // Match the structured fields, never the localized message or event 566.
    public const string Filter = "*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=507]" +
        " and EventData[Data[@Name='Reason']='6' and Data[@Name='PowerStateAc']='true']]";
    const uint Continuous = 0x80000000, SystemRequired = 1, DisplayRequired = 2;

    [DllImport("kernel32.dll")]
    static extern uint SetThreadExecutionState(uint flags);

    static bool OnAC()
    {
        return SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Online;
    }

    // A request belongs to its calling thread. Only this loop sets or clears it.
    static void Listen(Process parent, AutoResetEvent burst, ManualResetEvent fault)
    {
        var timer = new Stopwatch();
        var signals = new WaitHandle[] { fault, burst };
        try {
            while (!parent.HasExited) {
                int signal = WaitHandle.WaitAny(signals, timer.IsRunning ? 250 : 2000);
                if (signal == 0) throw new InvalidOperationException("Event subscription stopped");
                if (parent.HasExited) break;
                if (signal == 1 && OnAC() && !timer.IsRunning) {
                    if (SetThreadExecutionState(Continuous | SystemRequired | DisplayRequired) == 0)
                        throw new InvalidOperationException("Power request failed");
                    timer.Start();
                    Console.WriteLine("holding");
                }
                if (timer.IsRunning && (timer.ElapsedMilliseconds >= 60000 || !OnAC())) {
                    if (SetThreadExecutionState(Continuous) == 0)
                        throw new InvalidOperationException("Power release failed");
                    timer.Reset();
                    Console.WriteLine("released");
                }
            }
        } finally {
            if (timer.IsRunning) SetThreadExecutionState(Continuous);
        }
    }

    public static void Run(int parentId)
    {
        using (var parent = Process.GetProcessById(parentId))
        using (var burst = new AutoResetEvent(false))
        using (var fault = new ManualResetEvent(false))
        using (var watcher = new EventLogWatcher(new EventLogQuery("System", PathType.LogName, Filter))) {
            watcher.EventRecordWritten += (sender, e) => {
                try {
                    using (var record = e.EventRecord) {
                        if (e.EventException != null || record == null) { fault.Set(); return; }
                        // Do not light the display again on delayed delivery after a resume.
                        if (!record.TimeCreated.HasValue) return;
                        var age = DateTime.UtcNow - record.TimeCreated.Value.ToUniversalTime();
                        if (age.TotalSeconds >= -1 && age.TotalSeconds < 20) burst.Set();
                    }
                } catch (ObjectDisposedException) { /* shutting down */ }
            };
            watcher.Enabled = true; // Future records only.
            Console.WriteLine("ready");
            Listen(parent, burst, fault);
        }
    }
}
