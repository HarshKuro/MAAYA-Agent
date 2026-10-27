/**
 * Conversational Interruption Coordinator (Phase 10)
 *
 * Captures in-flight speech cutoffs and enriches corrective utterances
 * so Core pipeline, memory update, and business commitments capture updates seamlessly.
 */

export interface InterruptionContext {
  wasInterrupted: boolean;
  cutOffSentence?: string;
  interruptedAt?: number;
  reason?: string;
}

export class InterruptionCoordinator {
  private state: InterruptionContext = {
    wasInterrupted: false,
  };

  /**
   * Records an interruption event occurring during active TTS playback.
   */
  public recordInterruption(cutOffSentence?: string, reason = 'user_correction'): void {
    this.state = {
      wasInterrupted: true,
      cutOffSentence,
      interruptedAt: Date.now(),
      reason,
    };
  }

  /**
   * Enriches a new user utterance with interruption awareness if an interruption recently occurred.
   */
  public enrichUtterance(newUtterance: string): {
    effectiveInput: string;
    wasInterrupted: boolean;
    cutOffSentence?: string;
  } {
    if (!this.state.wasInterrupted) {
      return { effectiveInput: newUtterance, wasInterrupted: false };
    }

    const cutOff = this.state.cutOffSentence;
    this.state = { wasInterrupted: false }; // Clear after consuming

    // If user is making a direct correction, prepend context for Core reasoning
    const isCorrection = /^(wait|actually|no|correction|instead|hold on|change that)\b/i.test(newUtterance.trim());

    if (cutOff && isCorrection) {
      const enriched = `[Correction to in-flight statement: "${cutOff}"] ${newUtterance}`;
      return {
        effectiveInput: enriched,
        wasInterrupted: true,
        cutOffSentence: cutOff,
      };
    }

    return {
      effectiveInput: newUtterance,
      wasInterrupted: true,
      cutOffSentence: cutOff,
    };
  }

  public getState(): InterruptionContext {
    return { ...this.state };
  }

  public getLastInterrupted(): InterruptionContext | null {
    return this.state.wasInterrupted ? { ...this.state } : null;
  }

  public clear(): void {
    this.state = { wasInterrupted: false };
  }
}
