/**
 * Six Clocks telemetry: observation, transport, inference, dispatch, appResponse, feedback.
 * Writes redacted JSONL run logs so replay & benchmarks can analyze exact latencies.
 * Inspired by Freefall clock.py & telemetry.py (MIT License — see THIRD_PARTY_NOTICES.md).
 */

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { redactSecrets } from '@maaya/security';

export interface SixClocksSample {
  ts: number;
  action: string;
  ok: boolean;
  observationMs: number;
  transportMs: number;
  inferenceMs: number;
  dispatchMs: number;
  appResponseMs: number;
  feedbackMs: number;
  totalMs: number;
  mode?: string;
  provider?: string;
}

export class SixClocksTimer {
  private marks: Record<string, number> = {};

  mark(stage: 'start' | 'observed' | 'sent' | 'inferred' | 'dispatched' | 'appResponded' | 'feedback', nowMs = performance.now()): void {
    this.marks[stage] = nowMs;
  }

  finish(action: string, ok: boolean, meta: { mode?: string; provider?: string } = {}): SixClocksSample {
    const t0 = this.marks.start ?? performance.now();
    const tObs = this.marks.observed ?? t0;
    const tSent = this.marks.sent ?? tObs;
    const tInf = this.marks.inferred ?? tSent;
    const tDisp = this.marks.dispatched ?? tInf;
    const tApp = this.marks.appResponded ?? tDisp;
    const tFb = this.marks.feedback ?? tApp;

    const round = (n: number) => Math.max(0, Math.round(n * 100) / 100);
    return {
      ts: Date.now(),
      action: redactSecrets(action),
      ok,
      observationMs: round(tObs - t0),
      transportMs: round(tSent - tObs),
      inferenceMs: round(tInf - tSent),
      dispatchMs: round(tDisp - tInf),
      appResponseMs: round(tApp - tDisp),
      feedbackMs: round(tFb - tApp),
      totalMs: round(tFb - t0),
      ...meta,
    };
  }
}

export class TelemetryLogger {
  private readonly filePath?: string;
  readonly samples: SixClocksSample[] = [];

  constructor(filePath?: string) {
    this.filePath = filePath;
  }

  record(sample: SixClocksSample): void {
    const safe: SixClocksSample = { ...sample, action: redactSecrets(sample.action) };
    this.samples.push(safe);
    if (this.filePath) {
      mkdirSync(dirname(this.filePath), { recursive: true });
      appendFileSync(this.filePath, JSON.stringify(safe) + '\n', 'utf8');
    }
  }
}
