/**
 * Global Esc-twice killswitch and user mouse/keyboard pause detector.
 * Pressing Esc twice within 1000ms immediately halts speech, planner, and actions.
 * User mouse/keyboard input pauses active automation until resumed.
 */

import { EventEmitter } from 'node:events';

export const ESC_DOUBLE_WINDOW_MS = 1000;

export interface KillswitchState {
  halted: boolean;
  userPaused: boolean;
  lastEscTs: number | null;
  haltCount: number;
}

export class GlobalKillswitch extends EventEmitter {
  private halted = false;
  private userPaused = false;
  private lastEscTs: number | null = null;
  private haltCount = 0;

  getState(): KillswitchState {
    return {
      halted: this.halted,
      userPaused: this.userPaused,
      lastEscTs: this.lastEscTs,
      haltCount: this.haltCount,
    };
  }

  isHalted(): boolean {
    return this.halted;
  }

  isPaused(): boolean {
    return this.userPaused;
  }

  /**
   * Record an Escape key press.
   * First press emits 'clearDrawings'; second press within 1000ms triggers full halt.
   */
  recordEscape(nowMs = Date.now()): { clearedDrawings: boolean; halted: boolean } {
    if (this.lastEscTs !== null && nowMs - this.lastEscTs <= ESC_DOUBLE_WINDOW_MS) {
      this.lastEscTs = null;
      this.triggerHalt('esc_twice');
      return { clearedDrawings: true, halted: true };
    }
    this.lastEscTs = nowMs;
    this.emit('clearDrawings', { ts: nowMs });
    return { clearedDrawings: true, halted: false };
  }

  triggerHalt(reason = 'manual_stop'): void {
    this.halted = true;
    this.haltCount++;
    this.emit('halt', { reason, ts: Date.now() });
  }

  recordUserInput(source: 'mouse' | 'keyboard', extraInfoTag?: number, agentTag = 0x4d414159): boolean {
    if (extraInfoTag === agentTag) {
      return false; // Ignore agent's own tagged SendInput events
    }
    if (!this.userPaused) {
      this.userPaused = true;
      this.emit('userPause', { source, ts: Date.now() });
    }
    return true;
  }

  resume(): void {
    this.halted = false;
    this.userPaused = false;
    this.lastEscTs = null;
    this.emit('resume', { ts: Date.now() });
  }
}
