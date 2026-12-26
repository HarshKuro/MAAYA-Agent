/**
 * Change-gated frame filter: emits a frame when visual content meaningfully changes
 * or when the heartbeat interval elapses so planners never operate on stale views.
 * Inspired by Freefall capture/gate.py (MIT License — see THIRD_PARTY_NOTICES.md).
 */

export interface ChangeGateResult {
  keep: boolean;
  changed: boolean;
  score: number;
}

export function fitSize(width: number, height: number, maxEdge: number): [number, number] {
  if (width <= 0 || height <= 0 || maxEdge <= 0) {
    throw new Error('fitSize dimensions and maxEdge must be positive');
  }
  const longEdge = Math.max(width, height);
  if (longEdge <= maxEdge) return [width, height];
  const scale = maxEdge / longEdge;
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/**
 * Compute mean absolute byte difference (0..255) over sampled bytes of two frames.
 */
export function bufferDiffScore(a: Buffer | null, b: Buffer, sampleStride = 16): number {
  if (!a) return 255;
  if (a.length === b.length && a.equals(b)) return 0;
  const len = Math.min(a.length, b.length);
  if (len === 0) return a.length === b.length ? 0 : 255;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < len; i += sampleStride) {
    sum += Math.abs(a[i] - b[i]);
    count++;
  }
  const sizePenalty = Math.abs(a.length - b.length) > 128 ? 5 : 0;
  return count > 0 ? sum / count + sizePenalty : 255;
}

export class ChangeGate {
  readonly threshold: number;
  readonly heartbeatMs: number;
  private lastKeptBuf: Buffer | null = null;
  private lastKeptTs: number | null = null;
  private lastDims: string | null = null;

  constructor(threshold = 1.5, heartbeatMs = 2000) {
    this.threshold = threshold;
    this.heartbeatMs = heartbeatMs;
  }

  check(buf: Buffer, width: number, height: number, nowMs = Date.now()): ChangeGateResult {
    const dims = `${width}x${height}`;
    if (!this.lastKeptBuf || this.lastDims !== dims) {
      this.lastKeptBuf = buf;
      this.lastKeptTs = nowMs;
      this.lastDims = dims;
      return { keep: true, changed: true, score: 255 };
    }

    const score = bufferDiffScore(this.lastKeptBuf, buf);
    const changed = score >= this.threshold;
    const heartbeatDue = this.lastKeptTs !== null && nowMs - this.lastKeptTs >= this.heartbeatMs;

    if (changed || heartbeatDue) {
      this.lastKeptBuf = buf;
      this.lastKeptTs = nowMs;
      return { keep: true, changed, score };
    }

    return { keep: false, changed: false, score };
  }

  reset(): void {
    this.lastKeptBuf = null;
    this.lastKeptTs = null;
    this.lastDims = null;
  }
}
