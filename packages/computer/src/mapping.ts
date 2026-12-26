/**
 * Coordinate mapping between screenshot pixels, multi-monitor virtual desktop
 * coordinates, and Win32 SendInput ABSOLUTE (0..65535) space.
 */

export interface DisplayGeometry {
  id: number;
  originX: number;
  originY: number;
  widthPx: number;
  heightPx: number;
  scale: number;
}

export interface FrameMapping {
  frameWidth: number;
  frameHeight: number;
  virtualLeft: number;
  virtualTop: number;
  virtualWidth: number;
  virtualHeight: number;
}

export function frameToDesktop(
  x: number,
  y: number,
  mapping: FrameMapping
): { x: number; y: number } {
  const sx = mapping.frameWidth > 0 ? mapping.virtualWidth / mapping.frameWidth : 1;
  const sy = mapping.frameHeight > 0 ? mapping.virtualHeight / mapping.frameHeight : 1;
  return {
    x: Math.round(mapping.virtualLeft + x * sx),
    y: Math.round(mapping.virtualTop + y * sy),
  };
}

/**
 * Convert virtual-screen pixel coordinates to Win32 SendInput MOUSEEVENTF_ABSOLUTE
 * (0..65535) range across the full virtual desktop.
 */
export function normalizeWin32Absolute(
  x: number,
  y: number,
  virtualLeft: number,
  virtualTop: number,
  virtualWidth: number,
  virtualHeight: number
): { dx: number; dy: number } {
  const axis = (val: number, origin: number, span: number): number => {
    if (span <= 1) return 0;
    const scaled = Math.round(((val - origin) * 65535) / (span - 1));
    return Math.max(0, Math.min(65535, scaled));
  };
  return {
    dx: axis(x, virtualLeft, virtualWidth),
    dy: axis(y, virtualTop, virtualHeight),
  };
}
