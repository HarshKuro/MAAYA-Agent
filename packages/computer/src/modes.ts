/**
 * Control modes for MAAYA computer control:
 * - dry-run (default): plans and reports OS events, injects zero input.
 * - background: acts inside a target app while leaving the user's pointer undisturbed.
 * - drive: full mouse/keyboard input on the active desktop (requires drive_consent).
 * - guide: explains, points, circles, highlights, arrows — NEVER injects input.
 */

import { GUIDE_VERBS, MUTATING_VERBS, ParsedCommand } from './commands.js';

export type ControlMode = 'dry-run' | 'background' | 'drive' | 'guide';

export const ALL_CONTROL_MODES: readonly ControlMode[] = ['dry-run', 'background', 'drive', 'guide'] as const;
export const DEFAULT_CONTROL_MODE: ControlMode = 'dry-run';

export interface ModePolicyCheck {
  allowed: boolean;
  dryRunOnly?: boolean;
  overlayOnly?: boolean;
  reason?: string;
}

export function checkCommandForControlMode(
  cmd: ParsedCommand,
  mode: ControlMode,
  opts: { driveConsent?: boolean; targetApp?: string | null; demoModel?: boolean } = {}
): ModePolicyCheck {
  if (opts.demoModel && (mode === 'background' || mode === 'drive')) {
    return {
      allowed: false,
      reason: `Demo model is refused in '${mode}' mode; use 'dry-run' or 'guide'.`,
    };
  }

  if (mode === 'guide') {
    if (!GUIDE_VERBS.has(cmd.verb)) {
      return {
        allowed: false,
        reason: `Guide mode never acts: refused '${cmd.verb}' command.`,
      };
    }
    return { allowed: true, overlayOnly: true };
  }

  if (mode === 'dry-run') {
    return { allowed: true, dryRunOnly: true };
  }

  if (mode === 'drive' && !opts.driveConsent) {
    return {
      allowed: false,
      reason: 'Drive mode requires explicit drive_consent before injecting input.',
    };
  }

  if (mode === 'background' && MUTATING_VERBS.has(cmd.verb) && !opts.targetApp && cmd.verb !== 'open') {
    return {
      allowed: false,
      reason: 'no_target_app: background mode requires a targetApp for mutating commands.',
    };
  }

  return { allowed: true };
}
