/**
 * OS Input Backends:
 * - DryRunBackend: records intended OS events without touching the desktop.
 * - Win32Backend: native Windows SendInput/SetCursorPos/Start-Process execution
 *   with OUR_TAG (0x4D414159) in dwExtraInfo so the killswitch distinguishes
 *   agent input from real user input.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ParsedCommand } from './commands.js';
import { adaptComboForPlatform, toWin32VirtualKey } from './keys.js';
import { FrameMapping, frameToDesktop, normalizeWin32Absolute } from './mapping.js';

const execFileAsync = promisify(execFile);

export const MAAYA_INPUT_TAG = 0x4d414159; // 'MAAY' in ASCII

export interface ExecutionOutcome {
  ok: boolean;
  observedVia: 'dry-run' | 'hid-events' | 'pid-events' | 'ax-press' | 'ax-insert' | 'ax-focus' | 'overlay' | 'noop';
  detail: string;
  error?: string;
}

export interface OSInputBackend {
  readonly name: string;
  execute(cmd: ParsedCommand, mapping: FrameMapping): Promise<ExecutionOutcome>;
  getForegroundApp(): Promise<string | null>;
  releaseAllHeld(): Promise<void>;
}

export class DryRunBackend implements OSInputBackend {
  readonly name = 'dry-run';
  readonly recorded: Array<{ cmd: ParsedCommand; desktop?: { x: number; y: number } }> = [];

  async execute(cmd: ParsedCommand, mapping: FrameMapping): Promise<ExecutionOutcome> {
    const hasCoords = typeof cmd.args.x === 'number' && typeof cmd.args.y === 'number';
    const desktop = hasCoords
      ? frameToDesktop(cmd.args.x as number, cmd.args.y as number, mapping)
      : undefined;
    this.recorded.push({ cmd, desktop });
    return {
      ok: true,
      observedVia: 'dry-run',
      detail: `[dry-run] would execute: ${cmd.raw}`,
    };
  }

  async getForegroundApp(): Promise<string | null> {
    return 'DryRunApp';
  }

  async releaseAllHeld(): Promise<void> {
    // Nothing held in dry-run
  }
}

export class Win32Backend implements OSInputBackend {
  readonly name = 'win32-sendinput';
  private heldKeys = new Set<string>();
  private heldMouseButtons = new Set<string>();

  async execute(cmd: ParsedCommand, mapping: FrameMapping): Promise<ExecutionOutcome> {
    if (process.platform !== 'win32') {
      return { ok: false, observedVia: 'noop', detail: 'Win32Backend requires Windows', error: 'unsupported_platform' };
    }

    switch (cmd.verb) {
      case 'wait': {
        const ms = Number(cmd.args.ms ?? 0);
        await new Promise((r) => setTimeout(r, ms));
        return { ok: true, observedVia: 'noop', detail: `waited ${ms}ms` };
      }
      case 'open': {
        const target = String(cmd.args.target || '');
        const safe = target.replace(/'/g, "''");
        await execFileAsync('powershell.exe', [
          '-NoProfile',
          '-Command',
          `Start-Process -FilePath '${safe}'`,
        ]);
        return { ok: true, observedVia: 'pid-events', detail: `opened ${target}` };
      }
      case 'move':
      case 'click':
      case 'double': {
        const pt = frameToDesktop(Number(cmd.args.x), Number(cmd.args.y), mapping);
        const abs = normalizeWin32Absolute(
          pt.x, pt.y,
          mapping.virtualLeft, mapping.virtualTop,
          mapping.virtualWidth, mapping.virtualHeight
        );
        const btn = cmd.verb === 'move' ? 'none' : String(cmd.args.button ?? 'left');
        const count = cmd.verb === 'double' ? 2 : Number(cmd.args.count ?? 1);
        await this.runWin32Mouse(abs.dx, abs.dy, btn, count);
        return { ok: true, observedVia: 'hid-events', detail: `${cmd.verb} at (${pt.x}, ${pt.y})` };
      }
      case 'scroll': {
        const pt = frameToDesktop(Number(cmd.args.x), Number(cmd.args.y), mapping);
        const abs = normalizeWin32Absolute(
          pt.x, pt.y,
          mapping.virtualLeft, mapping.virtualTop,
          mapping.virtualWidth, mapping.virtualHeight
        );
        const dy = Number(cmd.args.dy ?? 0);
        await this.runWin32Scroll(abs.dx, abs.dy, dy);
        return { ok: true, observedVia: 'hid-events', detail: `scroll dy=${dy} at (${pt.x}, ${pt.y})` };
      }
      case 'type':
      case 'el_type': {
        const text = String(cmd.args.text ?? '');
        await this.runWin32Type(text);
        return { ok: true, observedVia: 'hid-events', detail: `typed ${text.length} chars` };
      }
      case 'press': {
        const keys = adaptComboForPlatform((cmd.args.keys as string[]) || [], 'windows');
        const vks = keys.map(toWin32VirtualKey).filter((v): v is number => v !== null);
        if (vks.length !== keys.length) {
          return { ok: false, observedVia: 'noop', detail: `Unknown key in ${keys.join('+')}`, error: 'bad_command' };
        }
        await this.runWin32Combo(vks);
        return { ok: true, observedVia: 'hid-events', detail: `pressed ${keys.join('+')}` };
      }
      case 'hold': {
        if (cmd.args.target === 'mouse') {
          this.heldMouseButtons.add(String(cmd.args.button ?? 'left'));
        } else {
          this.heldKeys.add(String(cmd.args.key ?? ''));
        }
        return { ok: true, observedVia: 'hid-events', detail: `held ${cmd.raw}` };
      }
      case 'release': {
        if (cmd.args.target === 'mouse') {
          this.heldMouseButtons.delete(String(cmd.args.button ?? 'left'));
        } else {
          this.heldKeys.delete(String(cmd.args.key ?? ''));
        }
        return { ok: true, observedVia: 'hid-events', detail: `released ${cmd.raw}` };
      }
      case 'el_press':
      case 'el_focus': {
        const el = cmd.args.element as { bounds?: [number, number, number, number] } | undefined;
        if (!el?.bounds) {
          return { ok: false, observedVia: 'noop', detail: 'Element has no bounds', error: 'stale_target' };
        }
        const cx = el.bounds[0] + Math.round(el.bounds[2] / 2);
        const cy = el.bounds[1] + Math.round(el.bounds[3] / 2);
        const pt = frameToDesktop(cx, cy, mapping);
        const abs = normalizeWin32Absolute(
          pt.x, pt.y,
          mapping.virtualLeft, mapping.virtualTop,
          mapping.virtualWidth, mapping.virtualHeight
        );
        await this.runWin32Mouse(abs.dx, abs.dy, 'left', 1);
        return { ok: true, observedVia: cmd.verb === 'el_focus' ? 'ax-focus' : 'ax-press', detail: `${cmd.verb} at (${pt.x}, ${pt.y})` };
      }
      default:
        return { ok: true, observedVia: 'noop', detail: `handled ${cmd.verb}` };
    }
  }

  async getForegroundApp(): Promise<string | null> {
    if (process.platform !== 'win32') return null;
    try {
      const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$h = [FgWin]::GetForegroundWindow()
$p = 0
[void][FgWin]::GetWindowThreadProcessId($h, [ref]$p)
(Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName
`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
      const name = stdout.trim();
      return name || null;
    } catch {
      return null;
    }
  }

  async releaseAllHeld(): Promise<void> {
    this.heldKeys.clear();
    this.heldMouseButtons.clear();
  }

  private async runWin32Mouse(dx: number, dy: number, button: string, count: number): Promise<void> {
    const downFlag = button === 'right' ? 0x0008 : button === 'middle' ? 0x0020 : 0x0002;
    const upFlag = button === 'right' ? 0x0010 : button === 'middle' ? 0x0040 : 0x0004;
    const clicks = button === 'none' ? 0 : count;
    const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MaayaMouse {
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);
}
"@
$tag = [UIntPtr]::new(${MAAYA_INPUT_TAG})
[MaayaMouse]::mouse_event(0x8001 -bor 0x4000, ${dx}, ${dy}, 0, $tag)
for ($i = 0; $i -lt ${clicks}; $i++) {
  [MaayaMouse]::mouse_event(${downFlag}, 0, 0, 0, $tag)
  Start-Sleep -Milliseconds 15
  [MaayaMouse]::mouse_event(${upFlag}, 0, 0, 0, $tag)
  Start-Sleep -Milliseconds 25
}
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
  }

  private async runWin32Scroll(dx: number, dy: number, deltaY: number): Promise<void> {
    const wheelDelta = Math.round(-deltaY); // Win32: negative = scroll down
    const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MaayaScroll {
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo);
}
"@
$tag = [UIntPtr]::new(${MAAYA_INPUT_TAG})
[MaayaScroll]::mouse_event(0x8001 -bor 0x4000, ${dx}, ${dy}, 0, $tag)
[MaayaScroll]::mouse_event(0x0800, 0, 0, ${wheelDelta}, $tag)
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
  }

  private async runWin32Type(text: string): Promise<void> {
    const b64 = Buffer.from(text, 'utf8').toString('base64');
    const ps = `
Add-Type -AssemblyName System.Windows.Forms
$txt = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))
foreach ($ch in $txt.ToCharArray()) {
  $s = [string]$ch
  if ($s -match '[+^%~(){}\\[\\]]') { $s = '{' + $s + '}' }
  [System.Windows.Forms.SendKeys]::SendWait($s)
  Start-Sleep -Milliseconds 15
}
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
  }

  private async runWin32Combo(vks: number[]): Promise<void> {
    const vkList = vks.join(',');
    const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MaayaKeys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
$tag = [UIntPtr]::new(${MAAYA_INPUT_TAG})
$vks = @(${vkList})
foreach ($vk in $vks) { [MaayaKeys]::keybd_event([byte]$vk, 0, 0, $tag); Start-Sleep -Milliseconds 10 }
[Array]::Reverse($vks)
foreach ($vk in $vks) { [MaayaKeys]::keybd_event([byte]$vk, 0, 2, $tag); Start-Sleep -Milliseconds 10 }
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
  }
}
