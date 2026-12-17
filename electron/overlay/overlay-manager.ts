import path from 'node:path';
import { BrowserWindow, screen } from 'electron';
import { DisplayDescriptor, OverlayStatePayload } from '../../shared/types';
import { DisplayCatalog } from '../screen/display-catalog';

export class OverlayManager {
  private overlayWin: BrowserWindow | null = null;
  private targetDisplay: DisplayDescriptor | null = null;
  private cursorTicker: NodeJS.Timeout | null = null;

  constructor(
    private readonly preloadPath: string,
    private readonly devUrl: string | null,
    private readonly distHtmlPath: string,
    private readonly onTickCursor: () => void,
  ) {}

  ensureCreated(): BrowserWindow {
    if (this.overlayWin && !this.overlayWin.isDestroyed()) {
      return this.overlayWin;
    }

    const display = DisplayCatalog.listDisplays()[0] ?? {
      displayId: 'DISPLAY-1',
      numericId: screen.getPrimaryDisplay().id,
      label: 'Primary',
      bounds: screen.getPrimaryDisplay().bounds,
      pixelSize: screen.getPrimaryDisplay().size,
      scaleFactor: screen.getPrimaryDisplay().scaleFactor,
      isPrimary: true,
    };
    this.targetDisplay = display;

    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    win.setIgnoreMouseEvents(true, { forward: true });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    if (this.devUrl) {
      void win.loadURL(`${this.devUrl}#overlay`);
    } else {
      void win.loadFile(this.distHtmlPath, { hash: 'overlay' });
    }

    this.overlayWin = win;
    return win;
  }

  positionOnDisplay(displayId?: string): void {
    const displays = DisplayCatalog.listDisplays();
    const target =
      (displayId && displayId !== 'active' ? displays.find((d) => d.displayId === displayId) : undefined) ??
      DisplayCatalog.resolveTargetDisplay('active') ??
      displays[0];
    if (!target) return;

    this.targetDisplay = target;
    const win = this.ensureCreated();
    win.setBounds(target.bounds);
  }

  sendState(payload: OverlayStatePayload, selectedDisplayId?: string): void {
    const shouldShow =
      payload.sessionState !== 'IDLE' ||
      payload.annotations.points.length > 0 ||
      payload.annotations.arrows.length > 0 ||
      payload.annotations.boxes.length > 0 ||
      payload.annotations.drawings.length > 0 ||
      payload.annotations.stickyNotes.length > 0 ||
      payload.annotations.diagrams.length > 0 ||
      payload.annotations.vectorDiagrams.length > 0 ||
      payload.agentTask !== null ||
      payload.errorMessage !== null;

    if (!shouldShow) {
      this.hide();
      return;
    }

    this.positionOnDisplay(selectedDisplayId);
    const win = this.ensureCreated();

    // Transform virtual-desktop cursor DIP to display-local coordinates
    const bounds = this.targetDisplay?.bounds ?? { x: 0, y: 0, width: 1920, height: 1080 };
    const localCursor = {
      x: payload.cursorDip.x - bounds.x,
      y: payload.cursorDip.y - bounds.y,
    };

    if (!win.isVisible()) {
      win.showInactive();
    }

    win.webContents.send('overlay:state', {
      ...payload,
      cursorDip: localCursor,
      displayBounds: bounds,
    });

    this.startCursorTicker();
  }

  private startCursorTicker(): void {
    if (this.cursorTicker) return;
    this.cursorTicker = setInterval(() => {
      this.onTickCursor();
    }, 33);
  }

  private stopCursorTicker(): void {
    if (this.cursorTicker) {
      clearInterval(this.cursorTicker);
      this.cursorTicker = null;
    }
  }

  hide(): void {
    this.stopCursorTicker();
    if (this.overlayWin && !this.overlayWin.isDestroyed() && this.overlayWin.isVisible()) {
      this.overlayWin.hide();
    }
  }

  destroy(): void {
    this.stopCursorTicker();
    if (this.overlayWin && !this.overlayWin.isDestroyed()) {
      this.overlayWin.destroy();
    }
    this.overlayWin = null;
  }
}

export function resolveDistHtmlPath(baseDir: string): string {
  return path.join(baseDir, '..', '..', 'dist', 'index.html');
}
