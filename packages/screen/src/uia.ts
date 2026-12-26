/**
 * Windows UI Automation (UIA) inspector and pre-action element re-check.
 * Never reads values of password fields (`IsPassword=true`).
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ElementTable, UIElement } from '@maaya/computer';
import { isSensitiveField } from '@maaya/security';

const execFileAsync = promisify(execFile);

export interface RecheckResult {
  valid: boolean;
  reason?: string;
  updated?: UIElement;
}

export class WindowsUiaInspector {
  private readonly customProvider?: () => Promise<UIElement[]>;

  constructor(customProvider?: () => Promise<UIElement[]>) {
    this.customProvider = customProvider;
  }

  async snapshot(maxElements = 60): Promise<ElementTable> {
    if (this.customProvider) {
      const list = await this.customProvider();
      return new ElementTable(list.map((e) => this.sanitizeElement(e)));
    }

    if (process.platform !== 'win32') {
      return new ElementTable([]);
    }

    try {
      const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::FocusedElement
if ($null -eq $root) { $root = [System.Windows.Automation.AutomationElement]::RootElement }
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$win = $root
while ($null -ne $win -and $win.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
  $p = $walker.GetParent($win)
  if ($null -eq $p -or $p -eq [System.Windows.Automation.AutomationElement]::RootElement) { break }
  $win = $p
}
$cond = [System.Windows.Automation.Condition]::TrueCondition
$els = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
$out = @()
$id = 1
for ($i = 0; $i -lt [Math]::Min($els.Count, ${maxElements}); $i++) {
  $c = $els[$i].Current
  $r = $c.BoundingRectangle
  if ($r.Width -le 0 -or $r.Height -le 0) { continue }
  $out += [PSCustomObject]@{
    id = $id++
    role = $c.ControlType.ProgrammaticName
    title = if ($c.IsPassword) { 'Password' } else { $c.Name }
    automationId = $c.AutomationId
    enabled = $c.IsEnabled
    isPassword = $c.IsPassword
    bounds = @([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
  }
}
$out | ConvertTo-Json -Compress
`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 5000 });
      const raw = stdout.trim();
      if (!raw) return new ElementTable([]);
      const parsed = JSON.parse(raw);
      const arr: UIElement[] = Array.isArray(parsed) ? parsed : [parsed];
      return new ElementTable(arr.map((e) => this.sanitizeElement(e)));
    } catch {
      return new ElementTable([]);
    }
  }

  /**
   * Re-check an element right before acting to ensure it is still present, enabled,
   * and hasn't drifted away (prevents stale-target clicks).
   */
  async recheckElement(target: UIElement, maxDriftPx = 40): Promise<RecheckResult> {
    if (target.isPassword) {
      return { valid: false, reason: 'secure_field: refused direct UIA action on password field.' };
    }
    const fresh = await this.snapshot();
    const match = fresh.get(target.id) ?? (target.title ? fresh.findByText(target.title) : undefined);
    if (!match) {
      return { valid: false, reason: `stale_target: element #${target.id} no longer exists.` };
    }
    if (match.enabled === false) {
      return { valid: false, reason: `element_disabled: element #${target.id} is disabled.` };
    }
    if (target.bounds && match.bounds) {
      const dx = Math.abs(target.bounds[0] - match.bounds[0]);
      const dy = Math.abs(target.bounds[1] - match.bounds[1]);
      if (dx > maxDriftPx || dy > maxDriftPx) {
        return {
          valid: false,
          reason: `stale_target: element #${target.id} moved by (${dx}, ${dy})px.`,
          updated: match,
        };
      }
    }
    return { valid: true, updated: match };
  }

  private sanitizeElement(el: UIElement): UIElement {
    const sensitive = isSensitiveField(el);
    if (sensitive) {
      return {
        ...el,
        isPassword: true,
        title: 'Password Field',
        label: undefined,
        placeholder: undefined,
      };
    }
    return el;
  }
}
