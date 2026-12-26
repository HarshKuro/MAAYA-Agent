/**
 * Windows Companion & Tray Controller.
 * Manages companion states (idle, listening, thinking, speaking, acting, confirm, error),
 * flying target position (clamped across multi-monitor DPI bounds),
 * countdown confirm pill (no answer => NO), Stop & Mute controls,
 * and non-focus-stealing WinForms tray/pill rendering.
 */

import { EventEmitter } from 'node:events';
import { DisplayInfo } from '@maaya/screen';
import { GlobalKillswitch } from '@maaya/security';
import { VoiceAgentState, VoiceStateMachine } from '@maaya/voice';

export interface CompanionPosition {
  x: number;
  y: number;
  displayId: number;
  label?: string;
}

export interface CountdownConfirmRequest {
  id: string;
  prompt: string;
  timeoutMs: number;
}

export class WindowsCompanionController extends EventEmitter {
  readonly stateMachine = new VoiceStateMachine();
  readonly killswitch: GlobalKillswitch;
  readonly shortcut: string;
  private muted = false;
  private position: CompanionPosition = { x: 40, y: 40, displayId: 1 };
  private displays: DisplayInfo[] = [
    { id: 1, name: 'Primary', originX: 0, originY: 0, widthPx: 1920, heightPx: 1080, scale: 1, isPrimary: true },
  ];
  private pendingConfirm: { id: string; resolve: (approved: boolean) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(options: { killswitch?: GlobalKillswitch; shortcut?: string; displays?: DisplayInfo[] } = {}) {
    super();
    this.killswitch = options.killswitch ?? new GlobalKillswitch();
    this.shortcut = options.shortcut ?? 'Control+Space';
    if (options.displays && options.displays.length > 0) {
      this.displays = options.displays;
    }
    this.stateMachine.on('stateChange', (ev) => this.emit('stateChange', ev));
  }

  get state(): VoiceAgentState {
    return this.stateMachine.state;
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.emit('muteChange', { muted: this.muted });
    return this.muted;
  }

  setDisplays(displays: DisplayInfo[]): void {
    if (displays.length > 0) this.displays = displays;
  }

  getPosition(): CompanionPosition {
    return { ...this.position };
  }

  /**
   * Fly companion indicator near the target (x, y) clamped safely inside the
   * owning monitor's bounds (handles multi-monitor & negative coordinates).
   */
  flyToTarget(x: number, y: number, label?: string): CompanionPosition {
    const owner =
      this.displays.find(
        (d) => x >= d.originX && x < d.originX + d.widthPx && y >= d.originY && y < d.originY + d.heightPx
      ) ?? this.displays[0];

    const clampedX = Math.max(owner.originX + 16, Math.min(owner.originX + owner.widthPx - 64, Math.round(x)));
    const clampedY = Math.max(owner.originY + 16, Math.min(owner.originY + owner.heightPx - 64, Math.round(y)));

    this.position = { x: clampedX, y: clampedY, displayId: owner.id, label };
    this.stateMachine.transition('acting', label || 'fly_to_target');
    this.emit('positionChange', this.position);
    return this.getPosition();
  }

  /**
   * Show countdown confirm pill. No response before timeout ALWAYS evaluates to false (NO).
   */
  requestCountdownConfirm(prompt: string, timeoutMs = 8000): Promise<boolean> {
    this.cancelPendingConfirm();
    this.stateMachine.transition('confirm', prompt);
    const id = `pill_${Date.now()}`;

    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingConfirm = null;
        this.stateMachine.transition('idle', 'confirm_timeout');
        resolve(false); // No answer means NO
      }, timeoutMs);

      this.pendingConfirm = { id, resolve, timer };
      this.emit('confirmPrompt', { id, prompt, timeoutMs } satisfies CountdownConfirmRequest);
    });
  }

  replyConfirm(approved: boolean): boolean {
    if (!this.pendingConfirm) return false;
    const { resolve, timer } = this.pendingConfirm;
    clearTimeout(timer);
    this.pendingConfirm = null;
    this.stateMachine.transition(approved ? 'acting' : 'idle', approved ? 'confirm_yes' : 'confirm_no');
    resolve(approved);
    return true;
  }

  stopAll(): void {
    this.cancelPendingConfirm();
    this.killswitch.triggerHalt('companion_stop_button');
    this.stateMachine.cancelActive('companion_stop_button');
  }

  private cancelPendingConfirm(): void {
    if (this.pendingConfirm) {
      clearTimeout(this.pendingConfirm.timer);
      this.pendingConfirm.resolve(false);
      this.pendingConfirm = null;
    }
  }
}
