/**
 * Voice Briefing Synthesizer (Phase 10)
 *
 * Converts structured business context, overdue commitments, tasks,
 * receivables, and study metrics into a prioritized, speakable voice briefing.
 */

import type { Mode } from '@maaya/core';

export interface VoiceBriefingData {
  mode: Mode;
  overdueReceivables?: Array<{ clientName: string; amount: number; daysOverdue?: number }>;
  blockingTasks?: Array<{ title: string; projectName?: string }>;
  dueCommitments?: Array<{ title: string; clientName?: string; isOverdue?: boolean }>;
  dueFlashcards?: number;
  retentionRate?: number;
  unsortedThoughts?: number;
}

export class VoiceBriefingSynthesizer {
  /**
   * Matches spoken queries asking for the daily focus or briefing.
   */
  public static isBriefingRequest(utterance: string): boolean {
    const clean = utterance.toLowerCase().replace(/[.,!?:;"]/g, '').trim();
    return (
      /\b(what\s+should\s+i\s+focus\s+on|my\s+priorit(?:y|ies)|daily\s+briefing|morning\s+briefing|what'?s\s+on\s+my\s+plate|today'?s\s+briefing|what\s+do\s+i\s+have\s+today)\b/i.test(
        clean
      ) || clean === 'today' || clean === 'briefing'
    );
  }

  /**
   * Synthesizes a natural, prioritized spoken briefing string.
   */
  public static synthesize(data: VoiceBriefingData): string {
    const mode = data.mode || 'work';

    if (mode === 'study') {
      const cards = data.dueFlashcards ?? 0;
      const retention = data.retentionRate ? Math.round(data.retentionRate * 100) : 100;
      if (cards === 0) {
        return `You have zero flashcards due for review. Overall retention is at ${retention} percent. You're ready to learn new concepts.`;
      }
      return `For your study session, you have ${cards} flashcards due for spaced repetition review. Your average retention rate is ${retention} percent.`;
    }

    if (mode === 'personal') {
      const thoughts = data.unsortedThoughts ?? 0;
      if (thoughts > 0) {
        return `Personal mode active. You have ${thoughts} captured thoughts waiting in your inbox whenever you'd like to triage them.`;
      }
      return 'Personal mode active. No urgent tasks or commitments scheduled.';
    }

    // Work mode briefing
    const receivables = data.overdueReceivables || [];
    const blockers = data.blockingTasks || [];
    const commitments = data.dueCommitments || [];

    const totalPriorityCount = receivables.length + blockers.length + commitments.length;

    if (totalPriorityCount === 0) {
      return "All commitments and receivables are up to date. You have clear runway for focused development today.";
    }

    const sentences: string[] = [];
    sentences.push(`You have ${totalPriorityCount} key items I'd prioritize today.`);

    if (receivables.length > 0) {
      const first = receivables[0];
      sentences.push(
        `First, call ${first.clientName} because ${first.amount.toLocaleString()} rupees is overdue.`
      );
    }

    if (blockers.length > 0) {
      const first = blockers[0];
      sentences.push(
        `Second, resolve the blocking task "${first.title}" to unblock dependent deliverables.`
      );
    }

    if (commitments.length > 0) {
      const first = commitments[0];
      const overdueTag = first.isOverdue ? 'which is overdue' : 'due today';
      sentences.push(
        `Also, follow up on "${first.title}", ${overdueTag}.`
      );
    }

    sentences.push(
      "Resolve these outstanding items before starting new work."
    );

    return sentences.join(' ');
  }
}
