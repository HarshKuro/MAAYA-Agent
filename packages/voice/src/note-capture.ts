/**
 * Spoken Note Capture Handler (Phase 10)
 *
 * Extracts note content from spoken commands and writes directly to
 * Phase 8 InboxRepository with source='voice', ensuring zero duplicate code paths.
 */

import type { Mode } from '@maaya/core';

export interface SpokenNoteResult {
  rawUtterance: string;
  extractedNote: string;
  verbalConfirmation: string;
}

export class SpokenNoteExtractor {
  private static PREFIX_REGEXES = [
    /^(?:hey\s+)?maaya[,:]?\s*(?:take\s+a\s+note|note\s+that|note|remember\s+that|capture\s+this|capture)\s*[:,-]?\s*(.+)$/i,
    /^(?:take\s+a\s+note|note\s+that|remember\s+that|capture\s+this|quick\s+note)\s*[:,-]?\s*(.+)$/i,
    /^note\s*[:,-]\s*(.+)$/i,
  ];

  /**
   * Extracts note content from a spoken voice utterance. Returns null if not a note command.
   */
  public static extract(utterance: string): string | null {
    const trimmed = utterance.trim();

    for (const regex of this.PREFIX_REGEXES) {
      const match = trimmed.match(regex);
      if (match && match[1]) {
        const clean = match[1].trim();
        if (clean.length > 0) {
          return clean;
        }
      }
    }

    return null;
  }

  /**
   * Generates a spoken confirmation for the captured note.
   */
  public static formatConfirmation(noteContent: string, isOffline = false): string {
    if (isOffline) {
      return `Queued note locally: "${noteContent}".`;
    }
    return `Saved note to inbox: "${noteContent}".`;
  }
}
