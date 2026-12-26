/**
 * Bounded timestamped ring buffer of captured screen frames.
 */

import { ScreenFrame } from './types.js';

export class FrameRing {
  private readonly capacity: number;
  private readonly frames: ScreenFrame[] = [];

  constructor(capacity = 30) {
    this.capacity = Math.max(1, capacity);
  }

  push(frame: ScreenFrame): void {
    this.frames.push(frame);
    if (this.frames.length > this.capacity) {
      this.frames.shift();
    }
  }

  latest(): ScreenFrame | undefined {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1] : undefined;
  }

  since(ts: number): ScreenFrame[] {
    return this.frames.filter((f) => f.ts > ts);
  }

  findNearest(ts: number): ScreenFrame | undefined {
    if (this.frames.length === 0) return undefined;
    let best = this.frames[0];
    let bestDiff = Math.abs(best.ts - ts);
    for (let i = 1; i < this.frames.length; i++) {
      const diff = Math.abs(this.frames[i].ts - ts);
      if (diff < bestDiff) {
        best = this.frames[i];
        bestDiff = diff;
      }
    }
    return best;
  }

  size(): number {
    return this.frames.length;
  }

  clear(): void {
    this.frames.length = 0;
  }
}
