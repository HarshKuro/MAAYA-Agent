/**
 * Early partial-utterance checker.
 * Evaluates partial transcripts while the user is still speaking so MAAYA
 * can start executing complete instant commands or pre-warm planning early.
 */

export interface EarlyUtteranceDecision {
  ready: boolean;
  confidence: number;
  normalized: string;
  reason: string;
}

const COMPLETE_SHORT_COMMANDS = /^(?:scroll\s+(?:up|down)(?:\s+\d+)?|page\s+(?:up|down)|next\s+tab|previous\s+tab|zoom\s+(?:in|out)|undo|reload|stop|cancel|open\s+[a-z0-9 ._-]{2,30})$/i;
const TRAILING_CONJUNCTION = /\b(?:and|or|then|but|with|to|for|in|on|the|a|an|my|please)\s*$/i;

export class EarlyUtteranceEvaluator {
  private lastPartial = '';
  private stableSince = 0;

  reset(): void {
    this.lastPartial = '';
    this.stableSince = 0;
  }

  evaluate(partial: string, nowMs = Date.now(), stabilityWindowMs = 350): EarlyUtteranceDecision {
    const clean = partial.trim().replace(/\s+/g, ' ');
    if (!clean) {
      return { ready: false, confidence: 0, normalized: '', reason: 'empty' };
    }

    if (TRAILING_CONJUNCTION.test(clean)) {
      return { ready: false, confidence: 0.4, normalized: clean, reason: 'trailing_conjunction' };
    }

    if (COMPLETE_SHORT_COMMANDS.test(clean)) {
      return { ready: true, confidence: 0.95, normalized: clean, reason: 'complete_instant_command' };
    }

    if (clean !== this.lastPartial) {
      this.lastPartial = clean;
      this.stableSince = nowMs;
      return { ready: false, confidence: 0.3, normalized: clean, reason: 'still_changing' };
    }

    if (nowMs - this.stableSince >= stabilityWindowMs && clean.split(' ').length >= 3) {
      return { ready: true, confidence: 0.85, normalized: clean, reason: 'stable_complete_phrase' };
    }

    return { ready: false, confidence: 0.5, normalized: clean, reason: 'awaiting_stability' };
  }
}
