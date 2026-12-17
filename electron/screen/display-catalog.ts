import { screen } from 'electron';
import { DisplayDescriptor } from '../../shared/types';

export class DisplayCatalog {
  static listDisplays(): DisplayDescriptor[] {
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, index) => ({
      displayId: `DISPLAY-${index + 1}`,
      numericId: d.id,
      label: d.id === primaryId ? `Display ${index + 1} (Primary)` : `Display ${index + 1}`,
      bounds: { ...d.bounds },
      pixelSize: {
        width: Math.max(1, Math.round(d.bounds.width * d.scaleFactor)),
        height: Math.max(1, Math.round(d.bounds.height * d.scaleFactor)),
      },
      scaleFactor: d.scaleFactor,
      isPrimary: d.id === primaryId,
    }));
  }

  static resolveTargetDisplay(selectedDisplayId: string): DisplayDescriptor | undefined {
    const displays = DisplayCatalog.listDisplays();
    if (displays.length === 0) return undefined;
    if (selectedDisplayId && selectedDisplayId !== 'active') {
      const explicit = displays.find((d) => d.displayId === selectedDisplayId);
      if (explicit) return explicit;
    }
    const cursorPt = screen.getCursorScreenPoint();
    const hovered = screen.getDisplayNearestPoint(cursorPt);
    return displays.find((d) => d.numericId === hovered.id) ?? displays.find((d) => d.isPrimary) ?? displays[0];
  }
}
