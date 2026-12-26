/**
 * Unified ComputerController.
 * Routes every command through:
 * 1. ControlMode check (`dry-run` default, `background`, `drive`, `guide`)
 * 2. Stroke/point turn caps (`MAX_STROKES_PER_TURN`, `MAX_STROKE_POINTS`)
 * 3. MAAYA PermissionEngine (unified with Core modes & hard floors)
 * 4. Optional SafetyGate hook (plugged in from @maaya/security)
 * 5. GuideOverlayRenderer (for show/draw verbs) or OSInputBackend
 * 6. ActionVerifier (post-action state proof in live modes)
 */

import { Mode } from '@maaya/core';
import { PermissionEngine } from '@maaya/security';
import {
  MAX_STROKES_PER_TURN,
  MAX_STROKE_POINTS,
  MUTATING_VERBS,
  ParsedCommand,
  SHOW_VERBS,
} from './commands.js';
import { ControlMode, DEFAULT_CONTROL_MODE, checkCommandForControlMode } from './modes.js';
import { FrameMapping } from './mapping.js';
import { GuideOverlayRenderer } from './overlay.js';
import { DryRunBackend, ExecutionOutcome, OSInputBackend } from './windows-backend.js';
import { ActionVerificationResult, ActionVerifier } from './verifier.js';

export type SafetyHook = (cmd: ParsedCommand) => Promise<{ decision: 'allow' | 'confirm' | 'deny'; reason: string }>;

export interface ComputerControllerOptions {
  mode?: ControlMode;
  coreMode?: Mode;
  backend?: OSInputBackend;
  overlay?: GuideOverlayRenderer;
  permissionEngine?: PermissionEngine;
  safetyHook?: SafetyHook;
  verifier?: ActionVerifier;
  driveConsent?: boolean;
  targetApp?: string | null;
  demoModel?: boolean;
  mapping?: FrameMapping;
}

export interface CommandDispatchResult {
  command: ParsedCommand;
  outcome: ExecutionOutcome;
  verification?: ActionVerificationResult;
}

export class ComputerController {
  mode: ControlMode;
  coreMode: Mode;
  driveConsent: boolean;
  targetApp: string | null;
  demoModel: boolean;
  mapping: FrameMapping;

  readonly backend: OSInputBackend;
  readonly dryRunBackend = new DryRunBackend();
  readonly overlay: GuideOverlayRenderer;
  readonly permissionEngine?: PermissionEngine;
  readonly verifier?: ActionVerifier;
  private safetyHook?: SafetyHook;

  private strokesThisTurn = 0;
  private strokePointsThisTurn = 0;
  private mouseHeld = false;
  private halted = false;

  constructor(options: ComputerControllerOptions = {}) {
    this.mode = options.mode ?? DEFAULT_CONTROL_MODE;
    this.coreMode = options.coreMode ?? 'work';
    this.driveConsent = options.driveConsent ?? false;
    this.targetApp = options.targetApp ?? null;
    this.demoModel = options.demoModel ?? false;
    this.backend = options.backend ?? this.dryRunBackend;
    this.overlay = options.overlay ?? new GuideOverlayRenderer();
    this.permissionEngine = options.permissionEngine;
    this.safetyHook = options.safetyHook;
    this.verifier = options.verifier;
    this.mapping = options.mapping ?? {
      frameWidth: 1280,
      frameHeight: 720,
      virtualLeft: 0,
      virtualTop: 0,
      virtualWidth: 1920,
      virtualHeight: 1080,
    };
  }

  setSafetyHook(hook: SafetyHook): void {
    this.safetyHook = hook;
  }

  beginTurn(): void {
    this.strokesThisTurn = 0;
    this.strokePointsThisTurn = 0;
    this.halted = false;
  }

  async halt(): Promise<void> {
    this.halted = true;
    this.mouseHeld = false;
    await this.backend.releaseAllHeld();
  }

  async dispatch(cmd: ParsedCommand): Promise<CommandDispatchResult> {
    if (this.halted) {
      return {
        command: cmd,
        outcome: { ok: false, observedVia: 'noop', detail: 'Execution halted by stop signal.', error: 'halted' },
      };
    }

    // 1. Control mode enforcement
    const modeCheck = checkCommandForControlMode(cmd, this.mode, {
      driveConsent: this.driveConsent,
      targetApp: this.targetApp,
      demoModel: this.demoModel,
    });
    if (!modeCheck.allowed) {
      return {
        command: cmd,
        outcome: { ok: false, observedVia: 'noop', detail: modeCheck.reason || 'Blocked by control mode.', error: 'mode_refused' },
      };
    }

    // 2. Stroke & mouse-path caps
    if (cmd.verb === 'drag' || (cmd.verb === 'hold' && cmd.args.target === 'mouse')) {
      if (this.strokesThisTurn >= MAX_STROKES_PER_TURN) {
        return {
          command: cmd,
          outcome: { ok: false, observedVia: 'noop', detail: `Exceeded ${MAX_STROKES_PER_TURN} strokes per turn.`, error: 'stroke_limit' },
        };
      }
      this.strokesThisTurn++;
      if (cmd.verb === 'hold') this.mouseHeld = true;
    } else if (cmd.verb === 'move' && this.mouseHeld) {
      if (this.strokePointsThisTurn >= MAX_STROKE_POINTS) {
        return {
          command: cmd,
          outcome: { ok: false, observedVia: 'noop', detail: `Exceeded ${MAX_STROKE_POINTS} move points while button held.`, error: 'stroke_limit' },
        };
      }
      this.strokePointsThisTurn++;
    } else if (cmd.verb === 'release' && cmd.args.target === 'mouse') {
      this.mouseHeld = false;
    }

    // 3. Guide / overlay show verbs never touch OS input
    if (SHOW_VERBS.has(cmd.verb)) {
      const ov = this.overlay.apply(cmd);
      return {
        command: cmd,
        outcome: {
          ok: ov.ok,
          observedVia: 'overlay',
          detail: ov.ok ? `rendered overlay ${cmd.verb}` : `overlay refused: ${ov.error}`,
          error: ov.error,
        },
      };
    }

    // 4. Unified SafetyGate hook
    if (this.safetyHook && MUTATING_VERBS.has(cmd.verb)) {
      const safety = await this.safetyHook(cmd);
      if (safety.decision === 'deny') {
        return {
          command: cmd,
          outcome: { ok: false, observedVia: 'noop', detail: `SafetyGate denied: ${safety.reason}`, error: 'safety_denied' },
        };
      }
      if (safety.decision === 'confirm' && this.mode !== 'dry-run') {
        if (!this.permissionEngine) {
          return {
            command: cmd,
            outcome: { ok: false, observedVia: 'noop', detail: `Confirmation required (${safety.reason}) but no PermissionEngine attached.`, error: 'confirmation_required' },
          };
        }
        const perm = await this.permissionEngine.requestPermission({
          toolName: `computer.${cmd.verb}`,
          permissionClasses: ['EXECUTE'],
          riskLevel: 'high',
          activeMode: this.coreMode,
          parameters: { raw: cmd.raw, reason: safety.reason },
          description: `Computer action: ${cmd.raw} (${safety.reason})`,
        });
        if (!perm.granted) {
          return {
            command: cmd,
            outcome: { ok: false, observedVia: 'noop', detail: `User denied confirmation: ${safety.reason}`, error: 'confirmation_denied' },
          };
        }
      }
    }

    // 5. MAAYA PermissionEngine mode check (e.g. study mode restrictions)
    if (this.permissionEngine && MUTATING_VERBS.has(cmd.verb) && this.mode !== 'dry-run') {
      const evalRes = this.permissionEngine.evaluate({
        toolName: `computer.${cmd.verb}`,
        permissionClasses: ['WRITE'],
        riskLevel: 'low',
        activeMode: this.coreMode,
        parameters: { raw: cmd.raw },
      });
      if (!evalRes.allowed) {
        return {
          command: cmd,
          outcome: { ok: false, observedVia: 'noop', detail: evalRes.reason || 'Denied by PermissionEngine', error: 'permission_denied' },
        };
      }
    }

    // 6. Execute (dry-run vs live backend) + post-action verification
    if (modeCheck.dryRunOnly) {
      const outcome = await this.dryRunBackend.execute(cmd, this.mapping);
      return { command: cmd, outcome };
    }

    const before = this.verifier ? await this.verifier.capture() : undefined;
    const outcome = await this.backend.execute(cmd, this.mapping);
    let verification: ActionVerificationResult | undefined;
    if (this.verifier && before && outcome.ok) {
      const after = await this.verifier.capture();
      verification = this.verifier.verify(cmd, before, after);
    }

    return { command: cmd, outcome, verification };
  }
}
