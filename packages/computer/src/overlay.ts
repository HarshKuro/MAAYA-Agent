/**
 * Guide Overlay renderer and state manager.
 * Enforces protocol v1 client drawing caps (24 on screen, 8 kept, 6s fade),
 * blocks drawing over secure password fields (`draw_secure_field`),
 * supports `draw_paused` and Esc-once clear, and renders native Windows
 * transparent click-through overlays when enabled.
 */

import { spawn } from 'node:child_process';
import { ParsedCommand } from './commands.js';
import { DRAW_LIMITS, DrawOptions } from './draw.js';
import { UIElement } from './elements.js';

export interface ActiveDrawing {
  id: string;
  verb: string;
  args: Record<string, unknown>;
  keep: boolean;
  createdAt: number;
  expiresAt: number | null;
}

export interface OverlayApplyResult {
  ok: boolean;
  observedVia: 'overlay';
  error?: 'draw_limit' | 'draw_secure_field' | 'draw_paused';
  drawingId?: string;
}

export class GuideOverlayRenderer {
  private drawings: ActiveDrawing[] = [];
  private paused = false;
  private counter = 0;
  readonly nativeRender: boolean;

  constructor(options: { nativeRender?: boolean } = {}) {
    this.nativeRender = options.nativeRender ?? false;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  pruneExpired(nowMs = Date.now()): void {
    this.drawings = this.drawings.filter((d) => d.expiresAt === null || d.expiresAt > nowMs);
  }

  list(nowMs = Date.now()): ActiveDrawing[] {
    this.pruneExpired(nowMs);
    return [...this.drawings];
  }

  clear(): void {
    this.drawings = [];
  }

  apply(cmd: ParsedCommand, nowMs = Date.now()): OverlayApplyResult {
    this.pruneExpired(nowMs);

    if (cmd.verb === 'clear') {
      this.clear();
      return { ok: true, observedVia: 'overlay' };
    }

    if (this.paused) {
      return { ok: false, observedVia: 'overlay', error: 'draw_paused' };
    }

    const el = cmd.args.element as UIElement | undefined;
    if (el?.isPassword) {
      return { ok: false, observedVia: 'overlay', error: 'draw_secure_field' };
    }

    if (cmd.verb === 'erase') {
      const targetId = cmd.args.targetId as string | undefined;
      if (targetId) {
        this.drawings = this.drawings.filter((d) => d.id !== targetId);
      } else {
        const x = Number(cmd.args.x ?? 0);
        const y = Number(cmd.args.y ?? 0);
        const w = Number(cmd.args.width ?? 0);
        const h = Number(cmd.args.height ?? 0);
        this.drawings = this.drawings.filter((d) => {
          const dx = Number(d.args.x ?? d.args.x1 ?? -9999);
          const dy = Number(d.args.y ?? d.args.y1 ?? -9999);
          return !(dx >= x && dx <= x + w && dy >= y && dy <= y + h);
        });
      }
      return { ok: true, observedVia: 'overlay' };
    }

    const opts = (cmd.args.options as DrawOptions | undefined) ?? {};
    const id = opts.id || `draw_${++this.counter}`;
    const keep = Boolean(opts.keep);

    const existingIdx = this.drawings.findIndex((d) => d.id === id);
    if (existingIdx !== -1) {
      this.drawings.splice(existingIdx, 1);
    }

    const keptCount = this.drawings.filter((d) => d.keep).length;
    if (keep && keptCount >= DRAW_LIMITS.maxKept) {
      return { ok: false, observedVia: 'overlay', error: 'draw_limit' };
    }

    if (this.drawings.length >= DRAW_LIMITS.maxOnScreen) {
      const oldestNonKept = this.drawings.findIndex((d) => !d.keep);
      if (oldestNonKept === -1) {
        return { ok: false, observedVia: 'overlay', error: 'draw_limit' };
      }
      this.drawings.splice(oldestNonKept, 1);
    }

    const item: ActiveDrawing = {
      id,
      verb: cmd.verb,
      args: cmd.args,
      keep,
      createdAt: nowMs,
      expiresAt: keep ? null : nowMs + 6000,
    };
    this.drawings.push(item);

    if (this.nativeRender && process.platform === 'win32') {
      this.renderWindowsOverlayHint(item);
    }

    return { ok: true, observedVia: 'overlay', drawingId: id };
  }

  /**
   * Renders a non-focus-stealing click-through WinForms highlight/callout on Windows.
   */
  private renderWindowsOverlayHint(item: ActiveDrawing): void {
    const x = Math.round(Number(item.args.x ?? item.args.x1 ?? 100));
    const y = Math.round(Number(item.args.y ?? item.args.y1 ?? 100));
    const w = Math.max(40, Math.round(Number(item.args.width ?? (item.args.radius ? Number(item.args.radius) * 2 : 120))));
    const h = Math.max(40, Math.round(Number(item.args.height ?? (item.args.radius ? Number(item.args.radius) * 2 : 60))));
    const label = String(item.args.label ?? item.args.text ?? '').replace(/'/g, "''").slice(0, 120);
    const ms = item.keep ? 6000 : 2500;

    const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$f = New-Object System.Windows.Forms.Form
$f.FormBorderStyle = 'None'
$f.TopMost = $true
$f.ShowInTaskbar = $false
$f.StartPosition = 'Manual'
$f.Location = New-Object System.Drawing.Point(${x}, ${y})
$f.Size = New-Object System.Drawing.Size(${w}, ${h})
$f.BackColor = [System.Drawing.Color]::FromArgb(0, 180, 216)
$f.Opacity = 0.35
if ('${label}' -ne '') {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = '${label}'
  $l.ForeColor = [System.Drawing.Color]::White
  $l.AutoSize = $true
  $f.Controls.Add($l)
}
$t = New-Object System.Windows.Forms.Timer
$t.Interval = ${ms}
$t.Add_Tick({ $t.Stop(); $f.Close() })
$t.Start()
[System.Windows.Forms.Application]::Run($f)
`;
    const child = spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], {
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
  }
}
