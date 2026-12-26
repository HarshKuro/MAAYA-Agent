/**
 * StreamGuard prevents runaway turns, enforces MAX_ACT_LINES=12 per turn,
 * and stops repeated identical failing commands.
 */

import { MAX_ACT_LINES, ParsedCommand } from '@maaya/computer';

export interface StreamGuardDecision {
  allow: boolean;
  reason?: string;
}

export class StreamGuard {
  private readonly maxLines: number;
  private count = 0;
  private lastRaw: string | null = null;
  private repeatCount = 0;

  constructor(maxLines = MAX_ACT_LINES) {
    this.maxLines = maxLines;
  }

  reset(): void {
    this.count = 0;
    this.lastRaw = null;
    this.repeatCount = 0;
  }

  check(cmd: ParsedCommand): StreamGuardDecision {
    if (this.count >= this.maxLines) {
      return { allow: false, reason: `Exceeded max ${this.maxLines} commands in a single turn.` };
    }
    if (cmd.raw === this.lastRaw) {
      this.repeatCount++;
      if (this.repeatCount >= 3) {
        return { allow: false, reason: `Detected runaway repetition of '${cmd.raw}'.` };
      }
    } else {
      this.lastRaw = cmd.raw;
      this.repeatCount = 1;
    }
    this.count++;
    return { allow: true };
  }
}
