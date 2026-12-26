/**
 * Planner prompt builder with untrusted screen data wrapping, platform shortcut hints,
 * accessibility element tables, and active per-app notes.
 */

import { ControlMode, ElementTable, TargetPlatform } from '@maaya/computer';
import { wrapUntrustedScreenText } from '@maaya/security';

export interface PlannerPromptContext {
  userRequest: string;
  controlMode: ControlMode;
  platform: TargetPlatform;
  activeApp?: string | null;
  elements?: ElementTable;
  appNotes?: string[];
  screenText?: string;
  previousResults?: string[];
}

export function buildPlannerPrompt(ctx: PlannerPromptContext): string {
  const modKey = ctx.platform === 'macos' ? 'cmd' : 'control';
  const lines: string[] = [
    `Mode: ${ctx.controlMode} | Platform: ${ctx.platform} (primary modifier: ${modKey})`,
    `Active App: ${ctx.activeApp ?? 'unknown'}`,
    'Output one command per line: move X Y | click X Y | double X Y | drag X1 Y1 X2 Y2 | scroll X Y DX DY | type "text" | press KEY | open "App" | press #N | type #N "text" | say "reply" | done "summary".',
  ];

  if (ctx.controlMode === 'guide') {
    lines.push('GUIDE MODE ACTIVE: You may ONLY use say, done, point, box, circle, arrow, highlight, label, card, step, answer, clear. NEVER click or type.');
  }

  if (ctx.appNotes && ctx.appNotes.length > 0) {
    lines.push(`App Notes for ${ctx.activeApp}:`);
    for (const n of ctx.appNotes) {
      lines.push(`  - ${n}`);
    }
  }

  if (ctx.elements && ctx.elements.size() > 0) {
    lines.push('Accessibility Elements:');
    lines.push(wrapUntrustedScreenText(ctx.elements.formatForPrompt()));
  }

  if (ctx.screenText) {
    lines.push('Observed Screen Text:');
    lines.push(wrapUntrustedScreenText(ctx.screenText));
  }

  if (ctx.previousResults && ctx.previousResults.length > 0) {
    lines.push('Previous Step Results:');
    for (const r of ctx.previousResults.slice(-8)) {
      lines.push(`  - ${r}`);
    }
  }

  lines.push(`User Request: ${ctx.userRequest}`);
  return lines.join('\n');
}
