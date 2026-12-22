$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class OverlayFocus {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsGUIThread(bool convert);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint caller, uint target, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

    public static string Capture(long overlayHandle) {
        IntPtr foreground = GetForegroundWindow();
        uint process;
        if (foreground == IntPtr.Zero || foreground.ToInt64() == overlayHandle ||
            GetWindowThreadProcessId(foreground, out process) == 0) return "0:0";
        return foreground.ToInt64() + ":" + process;
    }

    public static void Restore(long overlayHandle, long targetHandle, uint targetProcess) {
        IntPtr foreground = GetForegroundWindow();
        if (foreground.ToInt64() != overlayHandle) return;
        IntPtr target = new IntPtr(targetHandle);
        uint process;
        if (GetWindowThreadProcessId(target, out process) == 0 ||
            process != targetProcess || IsIconic(target)) return;
        if (SetForegroundWindow(target)) return;
        uint foregroundThread = GetWindowThreadProcessId(foreground, out process);
        uint caller = GetCurrentThreadId();
        if (!IsGUIThread(true) || !AttachThreadInput(caller, foregroundThread, true)) return;
        try {
            if (GetForegroundWindow() == foreground) SetForegroundWindow(target);
        } finally {
            AttachThreadInput(caller, foregroundThread, false);
        }
    }
}
'@

[Console]::WriteLine('ready')
while ($null -ne ($line = [Console]::ReadLine())) {
    $id, $action, $overlay, $target, $deadline = $line.Split(' ')
    $result = '0:0'
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -le [long]$deadline) {
        if ($action -eq 'capture') {
            $result = [OverlayFocus]::Capture([long]$overlay)
        } elseif ($action -eq 'restore') {
            $handle, $owner = $target.Split(':')
            [OverlayFocus]::Restore([long]$overlay, [long]$handle, [uint32]$owner)
        }
    }
    [Console]::WriteLine("$id $result")
}
