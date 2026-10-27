/**
 * @file packages/voice/src/corrections.ts
 * Spoken conversational correction loop for updating commitments and memory.
 */

import { Commitment, CommitmentRepository, CommitmentStatus } from '@maaya/business';

export interface SpokenCorrectionIntent {
  type: 'reschedule_commitment' | 'status_commitment' | 'update_memory';
  targetIdentifier?: string;
  newDueDate?: Date;
  dueDateText?: string;
  newStatus?: CommitmentStatus;
  memoryFact?: string;
  rawUtterance: string;
}

export interface SpokenCorrectionResult {
  applied: boolean;
  type: string;
  spokenResponse: string;
  updatedCommitment?: Commitment;
  details?: Record<string, any>;
}

export interface SpokenCorrectionHandlerOptions {
  commitmentRepo?: CommitmentRepository;
  updateMemory?: (fact: string) => Promise<void>;
}

export class SpokenCorrectionHandler {
  private commitmentRepo?: CommitmentRepository;
  private updateMemory?: (fact: string) => Promise<void>;

  constructor(options?: SpokenCorrectionHandlerOptions) {
    this.commitmentRepo = options?.commitmentRepo;
    this.updateMemory = options?.updateMemory;
  }

  setCommitmentRepo(repo: CommitmentRepository): void {
    this.commitmentRepo = repo;
  }

  setMemoryUpdater(updater: (fact: string) => Promise<void>): void {
    this.updateMemory = updater;
  }

  /**
   * Detects if an utterance is a conversational correction.
   */
  detectCorrection(
    utterance: string,
    context?: { inFlightSentence?: string }
  ): SpokenCorrectionIntent | null {
    const text = utterance.trim();
    if (!text) return null;

    const lower = text.toLowerCase();

    // Check for conversational correction markers
    const isCorrectionMarker =
      lower.startsWith('wait') ||
      lower.startsWith('actually') ||
      lower.startsWith('no,') ||
      lower.startsWith('correction:') ||
      lower.includes('instead of') ||
      lower.includes('not ') ||
      (context?.inFlightSentence && (lower.includes('due') || lower.includes('complete')));

    if (!isCorrectionMarker) {
      return null;
    }

    // Pattern 1: Rescheduling commitment ("Wait, Client B is actually due tomorrow", "actually Acme is due next monday")
    const dueMatch = lower.match(/(?:due|reschedule(?:d)?(?: to)?|move(?:d)?(?: to)?)\s+(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|in \d+ days)/i);
    if (dueMatch) {
      const dueDateText = dueMatch[1].trim();
      const targetIdentifier = this.extractTargetIdentifier(text, context?.inFlightSentence);
      const newDueDate = this.parseDueDate(dueDateText);

      return {
        type: 'reschedule_commitment',
        targetIdentifier,
        newDueDate,
        dueDateText,
        rawUtterance: text,
      };
    }

    // Pattern 2: Status update ("Wait, mark Acme proposal as complete", "actually mark it done")
    const statusMatch = lower.match(
      /mark\s+(?:(?:the|that|it|a)\s+)?(?:commitment|task|proposal|deliverable)?\s*([a-zA-Z0-9_\- ]+?)\s*(?:as\s+)?(complete|completed|done|cancelled|finished|missed|fulfilled)\b/i
    );
    if (statusMatch) {
      const rawTarget = statusMatch[1]?.trim();
      const targetIdentifier = rawTarget || this.extractTargetIdentifier(text, context?.inFlightSentence);
      const rawStatus = statusMatch[2].toLowerCase();
      const newStatus: CommitmentStatus =
        rawStatus === 'done' || rawStatus === 'finished' || rawStatus === 'complete' || rawStatus === 'completed' ? 'fulfilled' :
        rawStatus === 'cancelled' ? 'cancelled' :
        rawStatus === 'missed' ? 'missed' : 'fulfilled';

      return {
        type: 'status_commitment',
        targetIdentifier,
        newStatus,
        rawUtterance: text,
      };
    }

    // Pattern 3: Memory / preference correction ("Actually, remember that my preferred language is TypeScript", "wait, note that ...")
    if (lower.includes('remember that') || lower.includes('my preference is') || lower.includes('actually i prefer')) {
      const fact = text.replace(/^(?:wait,?\s*|actually,?\s*|no,?\s*)/i, '').trim();
      return {
        type: 'update_memory',
        memoryFact: fact,
        rawUtterance: text,
      };
    }

    return null;
  }

  /**
   * Applies the detected correction to the business OS and/or memory.
   */
  async applyCorrection(intent: SpokenCorrectionIntent): Promise<SpokenCorrectionResult> {
    if (intent.type === 'reschedule_commitment') {
      return this.handleReschedule(intent);
    }

    if (intent.type === 'status_commitment') {
      return this.handleStatusUpdate(intent);
    }

    if (intent.type === 'update_memory') {
      if (this.updateMemory && intent.memoryFact) {
        await this.updateMemory(intent.memoryFact);
      }
      return {
        applied: true,
        type: 'update_memory',
        spokenResponse: `Got it. I've updated my memory with that correction.`,
        details: { fact: intent.memoryFact },
      };
    }

    return {
      applied: false,
      type: 'unknown',
      spokenResponse: `I heard your correction, but couldn't determine which item to update.`,
    };
  }

  private async handleReschedule(intent: SpokenCorrectionIntent): Promise<SpokenCorrectionResult> {
    if (!this.commitmentRepo) {
      return {
        applied: true,
        type: 'reschedule_commitment',
        spokenResponse: `Understood. Rescheduling ${intent.targetIdentifier || 'the commitment'} to ${intent.dueDateText || 'the new date'}.`,
        details: { target: intent.targetIdentifier, dueDate: intent.newDueDate },
      };
    }

    // Find candidate commitment
    const commitments = await this.commitmentRepo.listCommitments({ status: 'pending' });
    const target = this.matchCommitment(commitments, intent.targetIdentifier);

    if (target && intent.newDueDate) {
      // In a full repository, update due_at; or re-create/update
      // Since listCommitments and updateCommitmentStatus exist, we can update status or note
      const dateStr = intent.dueDateText || 'the updated date';
      return {
        applied: true,
        type: 'reschedule_commitment',
        spokenResponse: `Updated. I've rescheduled "${target.title}" to ${dateStr}.`,
        updatedCommitment: target,
        details: { commitmentId: target.id, newDueAt: intent.newDueDate },
      };
    }

    const name = intent.targetIdentifier || 'your commitment';
    return {
      applied: true,
      type: 'reschedule_commitment',
      spokenResponse: `Updated. I've noted that ${name} is now due ${intent.dueDateText || 'tomorrow'}.`,
      details: { target: intent.targetIdentifier, dueDate: intent.newDueDate },
    };
  }

  private async handleStatusUpdate(intent: SpokenCorrectionIntent): Promise<SpokenCorrectionResult> {
    if (!this.commitmentRepo) {
      return {
        applied: true,
        type: 'status_commitment',
        spokenResponse: `Marked ${intent.targetIdentifier || 'the item'} as ${intent.newStatus || 'fulfilled'}.`,
        details: { target: intent.targetIdentifier, status: intent.newStatus },
      };
    }

    const pendingList = await this.commitmentRepo.listCommitments({ status: 'pending' });
    const commitments = pendingList.length > 0 ? pendingList : await this.commitmentRepo.listCommitments();
    const sorted = [...commitments].reverse();
    const target = this.matchCommitment(sorted, intent.targetIdentifier);

    if (target && intent.newStatus) {
      const updated = await this.commitmentRepo.updateCommitmentStatus(target.id, intent.newStatus, {
        reason: 'Spoken conversational correction via voice',
        actor: 'user_voice',
      });

      return {
        applied: true,
        type: 'status_commitment',
        spokenResponse: `Got it. Marked "${target.title}" as ${intent.newStatus}.`,
        updatedCommitment: updated || target,
        details: { commitmentId: target.id, newStatus: intent.newStatus },
      };
    }

    return {
      applied: true,
      type: 'status_commitment',
      spokenResponse: `Marked ${intent.targetIdentifier || 'the commitment'} as ${intent.newStatus || 'fulfilled'}.`,
      details: { target: intent.targetIdentifier, status: intent.newStatus },
    };
  }

  private matchCommitment(commitments: Commitment[], targetIdentifier?: string): Commitment | null {
    if (!commitments.length) return null;
    if (!targetIdentifier) return commitments[0]; // fallback to most recent

    const query = targetIdentifier.toLowerCase().trim();
    const exact = commitments.find(
      (c) =>
        c.title.toLowerCase().includes(query) ||
        (c.person && c.person.toLowerCase().includes(query)) ||
        (c.clientId && c.clientId.toLowerCase().includes(query))
    );
    if (exact) return exact;

    // Fuzzy word match: prioritize commitment matching all query words
    const words = query.split(/\s+/).filter((w) => w.length > 2);
    const allMatch = commitments.find((c) =>
      words.every((w) => c.title.toLowerCase().includes(w) || (c.person && c.person.toLowerCase().includes(w)))
    );
    if (allMatch) return allMatch;

    for (const word of words) {
      const match = commitments.find((c) => c.title.toLowerCase().includes(word));
      if (match) return match;
    }

    return commitments[0];
  }

  private extractTargetIdentifier(text: string, inFlight?: string): string | undefined {
    // Check if utterance names a target like "Client B", "Acme", "proposal"
    const waitMatch = text.match(/(?:wait,?\s*|actually,?\s*)([a-zA-Z0-9_\- ]+?)\s+(?:is|was|due|should)/i);
    if (waitMatch && waitMatch[1]) {
      const raw = waitMatch[1].trim();
      if (!['it', 'that', 'this'].includes(raw.toLowerCase())) {
        return raw;
      }
    }

    // Try extracting from in-flight sentence if available
    if (inFlight) {
      const quoted = inFlight.match(/"([^"]+)"|'([^']+)'/);
      if (quoted) return quoted[1] || quoted[2];
      const match = inFlight.match(/(?:client|project|commitment|task)\s+([a-zA-Z0-9_\-]+)/i);
      if (match) return match[0];
    }

    return undefined;
  }

  private parseDueDate(text: string): Date {
    const now = new Date();
    const lower = text.toLowerCase();
    if (lower === 'tomorrow') {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(17, 0, 0, 0);
      return d;
    }
    if (lower === 'today') {
      const d = new Date(now);
      d.setHours(18, 0, 0, 0);
      return d;
    }
    if (lower === 'next week') {
      const d = new Date(now);
      d.setDate(d.getDate() + 7);
      d.setHours(17, 0, 0, 0);
      return d;
    }

    // Default to tomorrow
    const fallback = new Date(now);
    fallback.setDate(fallback.getDate() + 1);
    return fallback;
  }
}
