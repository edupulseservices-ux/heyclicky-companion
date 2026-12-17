import { Menu, Tray, nativeImage } from 'electron';
import { AppSettings, SessionState } from '../../shared/types';

export interface TrayCallbacks {
  onOpenControlCenter: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onCancelActive: () => void;
  onTriggerQuickAsk: () => void;
  onQuit: () => void;
}

/**
 * Generates a crisp 16x16 / 32x32 BMP-backed nativeImage icon of Clicky's zigzag ^v^ mark
 * so the Windows system tray icon works cleanly with zero external binary assets.
 */
function buildClickyTrayIcon(active: boolean, paused: boolean): Electron.NativeImage {
  const size = 16;
  const rgba = Buffer.alloc(size * size * 4, 0);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    // Electron NativeImage createFromBitmap uses BGRA on Windows
    rgba[idx] = b;
    rgba[idx + 1] = g;
    rgba[idx + 2] = r;
    rgba[idx + 3] = a;
  };

  // Rounded badge background
  const bgR = paused ? 100 : active ? 249 : 24;
  const bgG = paused ? 116 : active ? 115 : 24;
  const bgB = paused ? 139 : active ? 22 : 27;

  for (let y = 1; y < 15; y++) {
    for (let x = 1; x < 15; x++) {
      const corner = (x === 1 || x === 14) && (y === 1 || y === 14);
      if (!corner) setPixel(x, y, bgR, bgG, bgB, 255);
    }
  }

  // Draw crisp white ^ v ^ mark
  const markCoords: Array<[number, number]> = [
    [3, 9], [4, 7], [5, 6], [6, 7], [7, 9],
    [8, 10], [9, 9], [10, 7], [11, 6], [12, 7], [13, 9],
  ];
  for (const [x, y] of markCoords) {
    setPixel(x, y, 255, 255, 255, 255);
    setPixel(x, y - 1, 255, 255, 255, 255);
  }

  return nativeImage.createFromBitmap(rgba, { width: size, height: size });
}

export class TrayIconController {
  private tray: Tray | null = null;

  constructor(private readonly callbacks: TrayCallbacks) {}

  init(settings: AppSettings, state: SessionState): void {
    if (this.tray) return;
    const icon = buildClickyTrayIcon(state !== 'IDLE', settings.paused);
    this.tray = new Tray(icon);
    this.tray.setToolTip('Clicky Companion — Idle');
    this.tray.on('click', () => {
      this.callbacks.onOpenControlCenter();
    });
    this.update(settings, state);
  }

  update(settings: AppSettings, state: SessionState): void {
    if (!this.tray) return;
    const active = state !== 'IDLE';
    this.tray.setImage(buildClickyTrayIcon(active, settings.paused));
    const statusLabel = settings.paused
      ? 'Paused'
      : active
      ? `Active: ${state}`
      : `Ready (${settings.hotkey})`;
    this.tray.setToolTip(`Clicky Companion — ${statusLabel}`);

    const menu = Menu.buildFromTemplate([
      { label: `Clicky Companion (${statusLabel})`, enabled: false },
      { type: 'separator' },
      { label: 'Open Control Center', click: () => this.callbacks.onOpenControlCenter() },
      { label: 'Quick Ask (Capture & Prompt)', click: () => this.callbacks.onTriggerQuickAsk() },
      { label: 'Cancel Active Session', enabled: active, click: () => this.callbacks.onCancelActive() },
      { type: 'separator' },
      {
        label: settings.paused ? 'Resume Listening' : 'Pause Hotkey Listening',
        click: () => this.callbacks.onTogglePause(),
      },
      {
        label: settings.muted ? 'Unmute Voice Output' : 'Mute Voice Output',
        click: () => this.callbacks.onToggleMute(),
      },
      { type: 'separator' },
      { label: 'Quit Clicky Companion', click: () => this.callbacks.onQuit() },
    ]);
    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
