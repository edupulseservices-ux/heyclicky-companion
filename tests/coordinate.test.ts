import { describe, expect, it } from 'vitest';
import { DisplayDescriptor } from '../shared/types';
import { CoordinateMapper } from '../electron/screen/coordinate-mapper';

const DISPLAYS: DisplayDescriptor[] = [
  {
    displayId: 'DISPLAY-1',
    numericId: 1,
    label: 'Primary 150%',
    bounds: { x: 0, y: 0, width: 1280, height: 720 },
    pixelSize: { width: 1920, height: 1080 },
    scaleFactor: 1.5,
    isPrimary: true,
  },
  {
    displayId: 'DISPLAY-2',
    numericId: 2,
    label: 'Left Monitor 100%',
    bounds: { x: -1920, y: -120, width: 1920, height: 1080 },
    pixelSize: { width: 1920, height: 1080 },
    scaleFactor: 1,
    isPrimary: false,
  },
];

describe('CoordinateMapper', () => {
  it('maps normalized [0,1] bounds accurately on high-DPI display', () => {
    const origin = CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', 0, 0);
    expect(origin.ok).toBe(true);
    if (origin.ok) {
      expect(origin.mapped.capturePixelX).toBe(0);
      expect(origin.mapped.capturePixelY).toBe(0);
      expect(origin.mapped.desktopDipX).toBe(0);
      expect(origin.mapped.desktopDipY).toBe(0);
    }

    const bottomRight = CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', 1, 1);
    expect(bottomRight.ok).toBe(true);
    if (bottomRight.ok) {
      expect(bottomRight.mapped.capturePixelX).toBe(1919);
      expect(bottomRight.mapped.capturePixelY).toBe(1079);
      expect(bottomRight.mapped.desktopDipX).toBe(1279);
      expect(bottomRight.mapped.desktopDipY).toBe(719);
    }
  });

  it('maps negative-origin secondary displays properly', () => {
    const mid = CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-2', 0.5, 0.5);
    expect(mid.ok).toBe(true);
    if (mid.ok) {
      expect(mid.mapped.desktopDipX).toBe(-1920 + Math.round(0.5 * 1919));
      expect(mid.mapped.desktopDipY).toBe(-120 + Math.round(0.5 * 1079));
    }
  });

  it('rejects NaN, Infinity, out-of-range coordinates, and unknown displays', () => {
    expect(CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', Number.NaN, 0.5).ok).toBe(false);
    expect(CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', 0.5, Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', -0.01, 0.5).ok).toBe(false);
    expect(CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-1', 0.5, 1.05).ok).toBe(false);
    expect(CoordinateMapper.mapPoint(DISPLAYS, 'DISPLAY-99', 0.5, 0.5).ok).toBe(false);
  });

  it('maps and clamps boxes inside display bounds', () => {
    const box = CoordinateMapper.mapBox(DISPLAYS, 'DISPLAY-1', 0.8, 0.8, 0.5, 0.5);
    expect(box.ok).toBe(true);
    if (box.ok) {
      expect(box.localRect.x + box.localRect.width).toBeLessThanOrEqual(1280);
      expect(box.localRect.y + box.localRect.height).toBeLessThanOrEqual(720);
    }
  });

  it('resolves display containing negative DIP point', () => {
    const d = CoordinateMapper.findDisplayAtDipPoint(DISPLAYS, -500, 100);
    expect(d?.displayId).toBe('DISPLAY-2');
  });
});
