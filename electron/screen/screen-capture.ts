import { desktopCapturer } from 'electron';
import { AppSettings, DisplayDescriptor, ScreenshotContext } from '../../shared/types';
import { DisplayCatalog } from './display-catalog';
import { evaluateSensitiveWindow, getActiveWindowsInfo } from './sensitive-window-policy';

export interface IScreenCapture {
  captureOnce(settings: AppSettings): Promise<{
    screenshot: ScreenshotContext;
    display: DisplayDescriptor;
  }>;
}

export class WindowsScreenCapture implements IScreenCapture {
  async captureOnce(settings: AppSettings): Promise<{
    screenshot: ScreenshotContext;
    display: DisplayDescriptor;
  }> {
    const targetDisplay = DisplayCatalog.resolveTargetDisplay(settings.selectedDisplayId);
    if (!targetDisplay) {
      throw new Error('No display available for capture.');
    }

    const activeWin = await getActiveWindowsInfo();
    const policy = evaluateSensitiveWindow(activeWin, settings.blockedAppPatterns);
    if (policy.blocked) {
      return {
        display: targetDisplay,
        screenshot: {
          displayId: targetDisplay.displayId,
          widthPx: targetDisplay.pixelSize.width,
          heightPx: targetDisplay.pixelSize.height,
          capturedAt: new Date().toISOString(),
          mimeType: 'image/png',
          base64Data: '',
          activeWindowTitle: activeWin.title,
          activeProcessName: activeWin.processName,
          redacted: true,
          redactionReason: `Active window matched privacy blocklist (${policy.matchedPattern})`,
        },
      };
    }

    // Cap capture size to keep memory and upload latency bounded on 8GB laptops while preserving aspect ratio
    const maxDim = 1600;
    const scale = Math.min(
      1,
      maxDim / Math.max(targetDisplay.pixelSize.width, targetDisplay.pixelSize.height),
    );
    const thumbW = Math.max(320, Math.round(targetDisplay.pixelSize.width * scale));
    const thumbH = Math.max(180, Math.round(targetDisplay.pixelSize.height * scale));

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: thumbW, height: thumbH },
      fetchWindowIcons: false,
    });

    const match =
      sources.find((s) => s.display_id === String(targetDisplay.numericId)) ??
      sources[0];

    if (!match) {
      throw new Error('Screen capture returned no display sources.');
    }

    const jpegBuffer = match.thumbnail.toJPEG(82);
    const size = match.thumbnail.getSize();

    return {
      display: targetDisplay,
      screenshot: {
        displayId: targetDisplay.displayId,
        widthPx: size.width,
        heightPx: size.height,
        capturedAt: new Date().toISOString(),
        mimeType: 'image/jpeg',
        base64Data: jpegBuffer.toString('base64'),
        activeWindowTitle: activeWin.title,
        activeProcessName: activeWin.processName,
        redacted: false,
      },
    };
  }
}
