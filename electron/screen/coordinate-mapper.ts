import { DisplayDescriptor, MappedDisplayPoint, Rect } from '../../shared/types';

export interface CoordinateValidationResult {
  valid: boolean;
  reason?: string;
}

export function isValidNormalizedUnit(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

export class CoordinateMapper {
  /**
   * Maps normalized display coordinates [0.0, 1.0] against the captured display
   * into capture image pixels, virtual-desktop logical DIPs, and display-local DIPs.
   * Rejects NaN, Infinity, out-of-range coordinates, or missing displays.
   */
  static mapPoint(
    displays: DisplayDescriptor[],
    displayId: string,
    xNorm: number,
    yNorm: number,
    capturedWidthPx?: number,
    capturedHeightPx?: number,
  ): { ok: true; mapped: MappedDisplayPoint } | { ok: false; reason: string } {
    if (!Number.isFinite(xNorm) || !Number.isFinite(yNorm)) {
      return { ok: false, reason: 'Non-finite normalized coordinates rejected' };
    }
    if (xNorm < 0 || xNorm > 1 || yNorm < 0 || yNorm > 1) {
      return { ok: false, reason: `Out-of-range normalized coordinates (${xNorm}, ${yNorm}) rejected` };
    }

    const display = displays.find((d) => d.displayId === displayId);
    if (!display) {
      return { ok: false, reason: `Display ${displayId} not found in current display catalog` };
    }

    const pxW = Math.max(1, capturedWidthPx ?? display.pixelSize.width);
    const pxH = Math.max(1, capturedHeightPx ?? display.pixelSize.height);

    const capturePixelX = Math.min(pxW - 1, Math.max(0, Math.round(xNorm * (pxW - 1))));
    const capturePixelY = Math.min(pxH - 1, Math.max(0, Math.round(yNorm * (pxH - 1))));

    const localDipX = Math.min(
      Math.max(0, display.bounds.width - 1),
      Math.max(0, Math.round(xNorm * Math.max(1, display.bounds.width - 1))),
    );
    const localDipY = Math.min(
      Math.max(0, display.bounds.height - 1),
      Math.max(0, Math.round(yNorm * Math.max(1, display.bounds.height - 1))),
    );

    const desktopDipX = display.bounds.x + localDipX;
    const desktopDipY = display.bounds.y + localDipY;

    return {
      ok: true,
      mapped: {
        displayId: display.displayId,
        capturePixelX,
        capturePixelY,
        desktopDipX,
        desktopDipY,
        localDipX,
        localDipY,
      },
    };
  }

  /**
   * Maps a normalized box [x, y, width, height] into display-local DIPs clamped within bounds.
   */
  static mapBox(
    displays: DisplayDescriptor[],
    displayId: string,
    xNorm: number,
    yNorm: number,
    widthNorm: number,
    heightNorm: number,
  ): { ok: true; localRect: Rect } | { ok: false; reason: string } {
    if (
      !isValidNormalizedUnit(xNorm) ||
      !isValidNormalizedUnit(yNorm) ||
      !Number.isFinite(widthNorm) ||
      !Number.isFinite(heightNorm) ||
      widthNorm <= 0 ||
      heightNorm <= 0
    ) {
      return { ok: false, reason: 'Invalid normalized box dimensions' };
    }

    const display = displays.find((d) => d.displayId === displayId);
    if (!display) {
      return { ok: false, reason: `Display ${displayId} not found` };
    }

    const x = Math.round(xNorm * display.bounds.width);
    const y = Math.round(yNorm * display.bounds.height);
    const maxW = Math.max(1, display.bounds.width - x);
    const maxH = Math.max(1, display.bounds.height - y);
    const width = Math.min(maxW, Math.max(8, Math.round(clampNormalized(widthNorm) * display.bounds.width)));
    const height = Math.min(maxH, Math.max(8, Math.round(clampNormalized(heightNorm) * display.bounds.height)));

    return {
      ok: true,
      localRect: { x, y, width, height },
    };
  }

  static findDisplayAtDipPoint(displays: DisplayDescriptor[], dipX: number, dipY: number): DisplayDescriptor | undefined {
    return (
      displays.find(
        (d) =>
          dipX >= d.bounds.x &&
          dipX < d.bounds.x + d.bounds.width &&
          dipY >= d.bounds.y &&
          dipY < d.bounds.y + d.bounds.height,
      ) ?? displays.find((d) => d.isPrimary) ?? displays[0]
    );
  }
}
