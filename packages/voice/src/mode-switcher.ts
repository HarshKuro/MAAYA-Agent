/**
 * Spoken Mode Switching Handler (Phase 10)
 *
 * Parses natural voice commands for mode transitions ('work', 'personal', 'study')
 * and generates appropriate verbal confirmation responses.
 */

import type { Mode } from '@maaya/core';

export interface SpokenModeResult {
  targetMode: Mode;
  verbalConfirmation: string;
}

export class SpokenModeHandler {
  /**
   * Matches spoken phrases attempting to change operating modes.
   */
  public static parse(utterance: string): Mode | null {
    const clean = utterance
      .toLowerCase()
      .replace(/[.,!?:;"]/g, '')
      .trim();

    // Direct mode switch phrases
    const directMatch = clean.match(/(?:switch|change|go|move|set|enter)(?:\s+(?:mode\s+to|mode|to\s+mode|to|into))?\s*(work|personal|study)(?:\s+mode)?/i);
    if (directMatch && directMatch[1]) {
      const mode = directMatch[1].toLowerCase();
      if (mode === 'work' || mode === 'personal' || mode === 'study') {
        return mode as Mode;
      }
    }

    // Colloquial shortcuts
    if (/\b(let'?s\s+(?:do\s+some\s+)?study|time\s+to\s+study|start\s+studying)\b/i.test(clean)) {
      return 'study';
    }
    if (/\b(let'?s\s+(?:get\s+to\s+)?work|back\s+to\s+work|work\s+time)\b/i.test(clean)) {
      return 'work';
    }
    if (/\b(casual\s+chat|relax\s+mode|take\s+a\s+break|personal\s+time)\b/i.test(clean)) {
      return 'personal';
    }

    return null;
  }

  /**
   * Returns a mode-tailored spoken confirmation string.
   */
  public static getConfirmation(targetMode: Mode): string {
    switch (targetMode) {
      case 'work':
        return 'Switched to work mode. Ready for business priorities and review.';
      case 'personal':
        return 'Switched to personal mode. Casual chat active.';
      case 'study':
        return 'Switched to study mode. Socratic tutor and spaced repetition active.';
      default:
        return `Switched to ${targetMode} mode.`;
    }
  }
}
