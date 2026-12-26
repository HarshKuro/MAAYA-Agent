/**
 * Unified Voice & Control State Machine.
 * States: idle | listening | thinking | speaking | acting | confirm | error
 * Supports instant cancellation via AbortController on interruption or Esc-twice.
 */

import { EventEmitter } from 'node:events';

export type VoiceAgentState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'acting'
  | 'confirm'
  | 'error';

export interface StateTransitionEvent {
  from: VoiceAgentState;
  to: VoiceAgentState;
  reason?: string;
  ts: number;
}

export class VoiceStateMachine extends EventEmitter {
  private current: VoiceAgentState = 'idle';
  private activeAbort: AbortController | null = null;
  readonly history: StateTransitionEvent[] = [];

  get state(): VoiceAgentState {
    return this.current;
  }

  transition(next: VoiceAgentState, reason?: string): void {
    if (this.current === next) return;
    const ev: StateTransitionEvent = {
      from: this.current,
      to: next,
      reason,
      ts: Date.now(),
    };
    this.current = next;
    this.history.push(ev);
    if (this.history.length > 100) this.history.shift();
    this.emit('stateChange', ev);
  }

  beginTurnAbortController(): AbortController {
    this.cancelActive('new_turn');
    this.activeAbort = new AbortController();
    return this.activeAbort;
  }

  get abortSignal(): AbortSignal | undefined {
    return this.activeAbort?.signal;
  }

  cancelActive(reason = 'interrupted'): void {
    if (this.activeAbort && !this.activeAbort.signal.aborted) {
      this.activeAbort.abort(reason);
    }
    this.activeAbort = null;
    if (this.current !== 'idle') {
      this.transition('idle', reason);
    }
  }
}
