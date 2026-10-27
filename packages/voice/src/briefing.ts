/**
 * Voice Briefing Synthesizer (Phase 10)
 *
 * Converts structured business context, overdue commitments, tasks,
 * receivables, and study metrics into a prioritized, speakable voice briefing.
 */

import type { Mode } from '@maaya/core';

export interface VoiceBriefingData {
  mode: Mode;
  dateStr?: string;
  criticalAlerts?: string[];
  topCommitments?: string[];
  activeProjects?: string[];
  pendingReceivablesRupees?: number;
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
        return `Good morning. You have zero flashcards due for review. Overall retention is at ${retention} percent. You're ready to learn new concepts.`;
      }
      return `Good morning. For your study session, you have ${cards} flashcards due for spaced repetition review. Your average retention rate is ${retention} percent.`;
    }

    if (mode === 'personal') {
      const thoughts = data.unsortedThoughts ?? 0;
      if (thoughts > 0) {
        return `Good morning. Personal mode active. You have ${thoughts} captured thoughts waiting in your inbox whenever you'd like to triage them.`;
      }
      return 'Good morning. Personal mode active. No urgent tasks or commitments scheduled.';
    }

    // Work mode briefing
    const greeting = `Good morning. Here is your daily briefing for ${data.dateStr || 'today'}:`;
    const sentences: string[] = [greeting];

    if (data.criticalAlerts && data.criticalAlerts.length > 0) {
      sentences.push(`Urgent: ${data.criticalAlerts.join('. ')}.`);
    }

    if (data.topCommitments && data.topCommitments.length > 0) {
      sentences.push(`Top priority commitment: "${data.topCommitments[0]}".`);
    } else if (data.dueCommitments && data.dueCommitments.length > 0) {
      const first = data.dueCommitments[0];
      const overdueTag = first.isOverdue ? 'which is overdue' : 'due today';
      sentences.push(`Follow up on "${first.title}", ${overdueTag}.`);
    }

    if (data.pendingReceivablesRupees && data.pendingReceivablesRupees > 0) {
      sentences.push(`You have ${data.pendingReceivablesRupees.toLocaleString()} rupees in pending receivables.`);
    } else if (data.overdueReceivables && data.overdueReceivables.length > 0) {
      const first = data.overdueReceivables[0];
      sentences.push(
        `First, call ${first.clientName} because ${first.amount.toLocaleString()} rupees is overdue.`
      );
    }

    if (data.blockingTasks && data.blockingTasks.length > 0) {
      const first = data.blockingTasks[0];
      sentences.push(
        `Resolve the blocking task "${first.title}" to unblock dependent deliverables.`
      );
    }

    if (sentences.length === 1) {
      sentences.push("All commitments and receivables are up to date. You have clear runway for focused development today.");
    }

    return sentences.join(' ');
  }
}
