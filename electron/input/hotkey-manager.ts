import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { globalShortcut } from 'electron';

export interface HotkeyCallbacks {
  onPushToTalkDown: () => void;
  onPushToTalkUp: () => void;
  onCancel: () => void;
  onCollisionWarning: (msg: string) => void;
}

interface ParsedChord {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  win: boolean;
  vkCode: number;
}

const KEY_TO_VK: Record<string, number> = {
  space: 0x20,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
  k: 0x4b,
  c: 0x43,
  slash: 0xbf,
  backquote: 0xc0,
};

export function parseHotkeyChord(hotkey: string): ParsedChord | null {
  const parts = hotkey
    .toLowerCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  let ctrl = false;
  let shift = false;
  let alt = false;
  let win = false;
  let vkCode = 0;

  for (const part of parts) {
    if (part === 'control' || part === 'ctrl' || part === 'commandorcontrol') ctrl = true;
    else if (part === 'shift') shift = true;
    else if (part === 'alt' || part === 'option') alt = true;
    else if (part === 'super' || part === 'win' || part === 'meta') win = true;
    else if (KEY_TO_VK[part]) vkCode = KEY_TO_VK[part];
    else if (part.length === 1 && /[a-z0-9]/.test(part)) vkCode = part.toUpperCase().charCodeAt(0);
  }

  if (!vkCode) return null;
  return { ctrl, shift, alt, win, vkCode };
}

/**
 * Manages global push-to-talk with true press-and-hold semantics using a scoped Win32
 * WH_KEYBOARD_LL hook (0% idle polling) and falls back cleanly to globalShortcut if needed.
 * Always unregisters hooks on shutdown.
 */
export class HotkeyManager {
  private hookProcess: ChildProcessWithoutNullStreams | null = null;
  private currentHotkey = 'Control+Shift+Space';
  private cancelRegistered = false;
  private isHeld = false;

  constructor(private readonly callbacks: HotkeyCallbacks) {}

  register(hotkey: string): boolean {
    this.unregister();
    this.currentHotkey = hotkey;

    if (process.platform === 'win32') {
      const chord = parseHotkeyChord(hotkey);
      if (chord) {
        const started = this.startWin32Hook(chord);
        if (started) return true;
      }
    }

    // Fallback: toggle behavior via Electron globalShortcut
    try {
      const ok = globalShortcut.register(hotkey, () => {
        if (!this.isHeld) {
          this.isHeld = true;
          this.callbacks.onPushToTalkDown();
        } else {
          this.isHeld = false;
          this.callbacks.onPushToTalkUp();
        }
      });
      if (!ok) {
        this.callbacks.onCollisionWarning(`Hotkey "${hotkey}" is already in use by another app.`);
      }
      return ok;
    } catch {
      this.callbacks.onCollisionWarning(`Invalid hotkey "${hotkey}".`);
      return false;
    }
  }

  setCancelShortcutActive(active: boolean, cancelHotkey = 'Escape'): void {
    if (active && !this.cancelRegistered) {
      try {
        this.cancelRegistered = globalShortcut.register(cancelHotkey, () => {
          this.callbacks.onCancel();
        });
      } catch {
        this.cancelRegistered = false;
      }
    } else if (!active && this.cancelRegistered) {
      try {
        globalShortcut.unregister(cancelHotkey);
      } catch {
        // ignore
      }
      this.cancelRegistered = false;
    }
  }

  unregister(): void {
    this.setCancelShortcutActive(false);
    if (this.hookProcess) {
      try {
        this.hookProcess.stdin.write('QUIT\n');
        this.hookProcess.kill();
      } catch {
        // ignore
      }
      this.hookProcess = null;
    }
    try {
      globalShortcut.unregister(this.currentHotkey);
    } catch {
      // ignore
    }
    this.isHeld = false;
  }

  private startWin32Hook(chord: ParsedChord): boolean {
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ClickyKeyHook {
  private const int WH_KEYBOARD_LL = 13;
  private const int WM_KEYDOWN = 0x0100;
  private const int WM_KEYUP = 0x0101;
  private const int WM_SYSKEYDOWN = 0x0104;
  private const int WM_SYSKEYUP = 0x0105;

  private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
  private static LowLevelKeyboardProc _proc = HookCallback;
  private static IntPtr _hookId = IntPtr.Zero;
  private static bool _active = false;
  private static int _targetVk;
  private static bool _reqCtrl, _reqShift, _reqAlt, _reqWin;

  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

  [DllImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool UnhookWindowsHookEx(IntPtr hhk);

  [DllImport("user32.dll")]
  private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

  [DllImport("kernel32.dll", CharSet = CharSet.Auto)]
  private static extern IntPtr GetModuleHandle(string lpModuleName);

  [DllImport("user32.dll")]
  private static extern short GetAsyncKeyState(int vKey);

  private static bool IsDown(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

  public static void Run(int vk, bool ctrl, bool shift, bool alt, bool win) {
    _targetVk = vk;
    _reqCtrl = ctrl;
    _reqShift = shift;
    _reqAlt = alt;
    _reqWin = win;
    using (var curProcess = Process.GetCurrentProcess())
    using (var curModule = curProcess.MainModule) {
      _hookId = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(curModule.ModuleName), 0);
    }
    if (_hookId == IntPtr.Zero) {
      Console.WriteLine("HOOK_FAIL");
      return;
    }
    Console.WriteLine("HOOK_READY");
    Console.Out.Flush();
    Application.Run();
    UnhookWindowsHookEx(_hookId);
    _hookId = IntPtr.Zero;
  }

  public static void Stop() {
    if (_hookId != IntPtr.Zero) {
      UnhookWindowsHookEx(_hookId);
      _hookId = IntPtr.Zero;
    }
    Application.ExitThread();
  }

  private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
    if (nCode >= 0) {
      int msg = wParam.ToInt32();
      int vkCode = Marshal.ReadInt32(lParam);
      bool isKeyDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
      bool isKeyUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);

      if (isKeyDown && vkCode == _targetVk && !_active) {
        bool ctrlOk = !_reqCtrl || IsDown(0x11);
        bool shiftOk = !_reqShift || IsDown(0x10);
        bool altOk = !_reqAlt || IsDown(0x12);
        bool winOk = !_reqWin || IsDown(0x5B) || IsDown(0x5C);
        if (ctrlOk && shiftOk && altOk && winOk) {
          _active = true;
          Console.WriteLine("PTT_DOWN");
          Console.Out.Flush();
          return (IntPtr)1;
        }
      } else if (_active && isKeyUp && (vkCode == _targetVk || (_reqCtrl && (vkCode == 0xA2 || vkCode == 0xA3 || vkCode == 0x11)) || (_reqShift && (vkCode == 0xA0 || vkCode == 0xA1 || vkCode == 0x10)) || (_reqAlt && (vkCode == 0xA4 || vkCode == 0xA5 || vkCode == 0x12)))) {
        _active = false;
        Console.WriteLine("PTT_UP");
        Console.Out.Flush();
      } else if (_active && isKeyDown && vkCode == 0x1B) {
        _active = false;
        Console.WriteLine("PTT_CANCEL");
        Console.Out.Flush();
        return (IntPtr)1;
      }
    }
    return CallNextHookEx(_hookId, nCode, wParam, lParam);
  }
}
"@ -ReferencedAssemblies System.Windows.Forms
[System.Threading.Tasks.Task]::Run([Action]{
  try {
    while ($line = [Console]::In.ReadLine()) {
      if ($line -eq 'QUIT') { [ClickyKeyHook]::Stop(); break }
    }
  } catch { [ClickyKeyHook]::Stop() }
}) | Out-Null
[ClickyKeyHook]::Run(${chord.vkCode}, $${chord.ctrl}, $${chord.shift}, $${chord.alt}, $${chord.win})
`.trim();

    try {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript], {
        windowsHide: true,
      });
      this.hookProcess = child;

      let buffer = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.trim();
          if (line === 'PTT_DOWN' && !this.isHeld) {
            this.isHeld = true;
            this.callbacks.onPushToTalkDown();
          } else if (line === 'PTT_UP' && this.isHeld) {
            this.isHeld = false;
            this.callbacks.onPushToTalkUp();
          } else if (line === 'PTT_CANCEL') {
            this.isHeld = false;
            this.callbacks.onCancel();
          } else if (line === 'HOOK_FAIL') {
            this.callbacks.onCollisionWarning('Low-level keyboard hook could not be attached.');
          }
        }
      });

      child.on('exit', () => {
        if (this.hookProcess === child) {
          this.hookProcess = null;
        }
      });
      return true;
    } catch {
      return false;
    }
  }
}
