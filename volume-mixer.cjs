const { execFile } = require('node:child_process')
const { join } = require('node:path')
const { promisify } = require('node:util')

const run = promisify(execFile)
const interop = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class Enumerator {}
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevices {
    void Slot();
    void GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevice {
    void Activate(ref Guid iid, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEndpoint {
    void Slot1(); void Slot2(); void Slot3(); void Slot4();
    void SetScalar(float value, ref Guid context);
    void Slot6();
    void GetScalar(out float value);
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessions {
    void Slot1(); void Slot2();
    void GetSessionEnumerator(out ISessionList sessions);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessionList {
    void GetCount(out int count);
    void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISession {
    void GetState(out int state);
    void GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    void Slot3(); void Slot4(); void Slot5(); void Slot6(); void Slot7(); void Slot8(); void Slot9();
    void Slot10();
    void GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    void GetProcessId(out uint pid);
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IVolume {
    void SetMasterVolume(float value, ref Guid context);
    void GetMasterVolume(out float value);
}
public class MixerChannel {
    public MixerChannel() { available = true; }
    public string id { get; set; }
    public string name { get; set; }
    public int volume { get; set; }
    public bool available { get; set; }
}
public static class AfterglowMixer {
    static T Activate<T>(IDevice device) {
        Guid guid = typeof(T).GUID;
        object result;
        device.Activate(ref guid, 23, IntPtr.Zero, out result);
        return (T)result;
    }
    static bool FileResource(string name) {
        return String.IsNullOrWhiteSpace(name) || name.StartsWith("@");
    }
    public static List<MixerChannel> Read(string id, int volume) {
        IDevice device;
        ((IDevices)new Enumerator()).GetDefaultAudioEndpoint(0, 1, out device);
        Guid context = Guid.Empty;
        IEndpoint endpoint = Activate<IEndpoint>(device);
        float level;
        if (id == "master") endpoint.SetScalar(volume / 100f, ref context);
        endpoint.GetScalar(out level);
        var channels = new List<MixerChannel>();
        channels.Add(new MixerChannel { id = "master", name = "Master", volume = (int)Math.Round(level * 100) });
        bool found = id == "" || id == "master";
        ISessionList sessions;
        Activate<ISessions>(device).GetSessionEnumerator(out sessions);
        int count;
        sessions.GetCount(out count);
        bool chatGptSession = false;
        for (int i = 0; i < count; i++) {
            object sessionObject;
            sessions.GetSession(i, out sessionObject);
            try {
                ISession session = (ISession)sessionObject;
                int state;
                session.GetState(out state);
                if (state == 2) continue;
                string sessionId, name;
                uint pid;
                session.GetSessionInstanceIdentifier(out sessionId);
                session.GetDisplayName(out name);
                session.GetProcessId(out pid);
                if ((name ?? "").IndexOf("ChatGPT", StringComparison.OrdinalIgnoreCase) >= 0) chatGptSession = true;
                if (FileResource(name)) {
                    name = "System sounds";
                    if (pid != 0) {
                        try { using (var process = Process.GetProcessById((int)pid)) {
                            name = process.ProcessName;
                            if (name.Equals("ChatGPT", StringComparison.OrdinalIgnoreCase)) chatGptSession = true;
                        } }
                        catch (ArgumentException) { continue; }
                    }
                }
                IVolume control = (IVolume)session;
                if (id == sessionId) {
                    control.SetMasterVolume(volume / 100f, ref context);
                    found = true;
                }
                control.GetMasterVolume(out level);
                channels.Add(new MixerChannel { id = sessionId, name = name, volume = (int)Math.Round(level * 100) });
            } catch (COMException) {
                // A session can close while the mixer is enumerating it.
            } finally {
                Marshal.ReleaseComObject(sessionObject);
            }
        }
        // Windows creates per-app audio sessions only after an app opens an audio stream.
        // Keep ChatGPT visible while it is running so the mixer explains the missing session.
        if (!chatGptSession && Process.GetProcessesByName("ChatGPT").Length > 0) {
            channels.Add(new MixerChannel { id = "chatgpt-pending", name = "ChatGPT (no audio session)", volume = 100, available = false });
        }
        if (!found) throw new InvalidOperationException("The audio session is no longer active.");
        return channels;
    }
}
`

let pending = Promise.resolve()

function readVolumeMixer(update) {
  if (process.platform !== 'win32') throw new Error('Volume Mixer requires Windows.')
  if (update !== undefined && (typeof update?.id !== 'string' || !update.id || update.id.length > 2048 ||
      !Number.isInteger(update.volume) || update.volume < 0 || update.volume > 100)) throw new Error('Invalid mixer channel or volume.')
  const target = Buffer.from(update?.id || '', 'utf8').toString('base64')
  const script = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
${interop}
'@
$id = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${target}'))
ConvertTo-Json -Compress -InputObject @([AfterglowMixer]::Read($id, ${update?.volume ?? 0}))
`
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const command = Buffer.from(script, 'utf16le').toString('base64')
  const request = pending.then(async () => {
    try {
      const { stdout } = await run(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
        windowsHide: true, timeout: 8000, maxBuffer: 256 * 1024,
      })
      return JSON.parse(stdout)
    } catch (error) {
      if (String(error.stderr).includes('audio session is no longer active')) throw new Error('That audio session has closed. Refresh the mixer.')
      throw new Error('Could not read the Windows volume mixer.')
    }
  })
  pending = request.catch(() => {})
  return request
}

module.exports = { readVolumeMixer }
