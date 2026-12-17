import { app } from 'electron';

export function applyStartupSetting(enabled: boolean): void {
  if (!app.isPackaged && process.platform === 'win32') {
    // In unpackaged dev mode, avoid registering electron.exe directly without app path;
    // when packaged, register user-level login item cleanly.
    try {
      app.setLoginItemSettings({
        openAtLogin: enabled,
        path: process.execPath,
        args: ['--launch-hidden'],
      });
    } catch {
      // Ignore if OS blocks dev login item
    }
    return;
  }

  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      args: ['--launch-hidden'],
    });
  } catch {
    // Ignore login item error
  }
}
