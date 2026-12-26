/**
 * Push-to-Talk (PTT) controller.
 * Guarantees the microphone is open ONLY while the talk key is held,
 * enforces max clip duration, handles silence, missing mic, and denied permission.
 */

import { EventEmitter } from 'node:events';
import { calculateWavMetrics } from './recorder.js';

export interface PushToTalkOptions {
  shortcut?: string;
  maxDurationMs?: number;
  startCapture: () => Promise<void>;
  stopCapture: () => Promise<Buffer>;
}

export interface PushToTalkResult {
  ok: boolean;
  audio?: Buffer;
  durationMs: number;
  isSilent?: boolean;
  error?: 'no_mic' | 'permission_denied' | 'timeout' | 'not_holding' | 'empty_audio';
}

export class PushToTalkController extends EventEmitter {
  readonly shortcut: string;
  readonly maxDurationMs: number;
  private readonly startCapture: () => Promise<void>;
  private readonly stopCapture: () => Promise<Buffer>;

  private holding = false;
  private startedAt = 0;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: PushToTalkOptions) {
    super();
    this.shortcut = options.shortcut ?? 'Control+Space';
    this.maxDurationMs = options.maxDurationMs ?? 30_000;
    this.startCapture = options.startCapture;
    this.stopCapture = options.stopCapture;
  }

  isMicOpen(): boolean {
    return this.holding;
  }

  async keyDown(): Promise<{ ok: boolean; error?: 'no_mic' | 'permission_denied' }> {
    if (this.holding) return { ok: true };
    try {
      await this.startCapture();
      this.holding = true;
      this.startedAt = Date.now();
      this.emit('micOpen', { shortcut: this.shortcut, ts: this.startedAt });
      this.maxTimer = setTimeout(() => {
        void this.keyUp();
      }, this.maxDurationMs);
      return { ok: true };
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const code = msg.includes('permission') || msg.includes('denied') ? 'permission_denied' : 'no_mic';
      this.emit('pttError', { code, message: err?.message });
      return { ok: false, error: code };
    }
  }

  async keyUp(): Promise<PushToTalkResult> {
    if (!this.holding) {
      return { ok: false, durationMs: 0, error: 'not_holding' };
    }
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
    this.holding = false;
    const durationMs = Date.now() - this.startedAt;
    this.emit('micClose', { durationMs, ts: Date.now() });

    const audio = await this.stopCapture();
    if (!audio || audio.length === 0) {
      return { ok: false, durationMs, error: 'empty_audio' };
    }

    const metrics = audio.length >= 44 ? calculateWavMetrics(audio) : { isSilent: false };
    return {
      ok: true,
      audio,
      durationMs,
      isSilent: metrics.isSilent,
    };
  }
}
