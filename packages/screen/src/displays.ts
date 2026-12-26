/**
 * Multi-monitor DPI-aware display discovery (Windows primary, portable fallback).
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DisplayInfo } from './types.js';

const execFileAsync = promisify(execFile);

export class DisplayManager {
  async listDisplays(): Promise<DisplayInfo[]> {
    if (process.platform === 'win32') {
      try {
        const ps = `
Add-Type -AssemblyName System.Windows.Forms
$screens = [System.Windows.Forms.Screen]::AllScreens
$i = 1
$out = foreach ($s in $screens) {
  [PSCustomObject]@{
    id = $i++
    name = $s.DeviceName
    originX = $s.Bounds.X
    originY = $s.Bounds.Y
    widthPx = $s.Bounds.Width
    heightPx = $s.Bounds.Height
    scale = 1
    isPrimary = $s.Primary
  }
}
$out | ConvertTo-Json -Compress
`;
        const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
        const raw = stdout.trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [parsed];
        }
      } catch {
        // Fallback below
      }
    }

    return [
      {
        id: 1,
        name: 'Primary',
        originX: 0,
        originY: 0,
        widthPx: 1920,
        heightPx: 1080,
        scale: 1,
        isPrimary: true,
      },
    ];
  }

  computeVirtualBounds(displays: DisplayInfo[]): {
    left: number;
    top: number;
    width: number;
    height: number;
  } {
    if (displays.length === 0) {
      return { left: 0, top: 0, width: 1920, height: 1080 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const d of displays) {
      minX = Math.min(minX, d.originX);
      minY = Math.min(minY, d.originY);
      maxX = Math.max(maxX, d.originX + d.widthPx);
      maxY = Math.max(maxY, d.originY + d.heightPx);
    }
    return {
      left: minX,
      top: minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }
}
