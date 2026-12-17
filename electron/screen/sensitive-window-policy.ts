import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ActiveWindowInfo {
  title: string;
  processName: string;
}

export interface SensitiveCheckResult {
  blocked: boolean;
  matchedPattern?: string;
  windowInfo: ActiveWindowInfo;
}

export function evaluateSensitiveWindow(
  windowInfo: ActiveWindowInfo,
  blockedPatterns: string[],
): SensitiveCheckResult {
  const haystack = `${windowInfo.title} ${windowInfo.processName}`.toLowerCase();
  for (const rawPattern of blockedPatterns) {
    const pattern = rawPattern.trim().toLowerCase();
    if (!pattern) continue;
    if (haystack.includes(pattern)) {
      return {
        blocked: true,
        matchedPattern: rawPattern,
        windowInfo,
      };
    }
  }
  return {
    blocked: false,
    windowInfo,
  };
}

export async function getActiveWindowsInfo(): Promise<ActiveWindowInfo> {
  if (process.platform !== 'win32') {
    return { title: '', processName: '' };
  }

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ClickyWinInfo {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
"@
$h = [ClickyWinInfo]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 512
[void][ClickyWinInfo]::GetWindowText($h, $sb, $sb.Capacity)
[uint32]$procId = 0
[void][ClickyWinInfo]::GetWindowThreadProcessId($h, [ref]$procId)
$procName = ''
if ($procId -gt 0) {
  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
  if ($p) { $procName = $p.ProcessName }
}
@{ title = $sb.ToString(); processName = $procName } | ConvertTo-Json -Compress
`.trim();

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 2500 },
    );
    const parsed = JSON.parse(stdout.trim()) as Partial<ActiveWindowInfo>;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      processName: typeof parsed.processName === 'string' ? parsed.processName : '',
    };
  } catch {
    return { title: '', processName: '' };
  }
}
