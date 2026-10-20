import { RankedContext } from '@maaya/rag';
import { CriticReview, DecisionProposal } from './types.js';

export interface CriticInput {
  isSimple: boolean;
  proposal?: DecisionProposal;
  confidence: number;
  evidence: RankedContext[];
  oppositionTriggered?: boolean;
}

export class ConditionalCriticStage {
  /**
   * Execute conditional critic pass.
   * Invoked ONLY when stakes are high/critical, actions are irreversible,
   * or reasoning confidence is low. Skipped for simple/safe queries.
   */
  evaluate(input: CriticInput): CriticReview {
    // 1. Simple queries never trigger the critic
    if (input.isSimple) {
      return {
        invoked: false,
        passed: true,
      };
    }

    const { proposal, confidence, evidence } = input;

    // 2. Determine trigger condition
    let triggerReason: 'low_confidence' | 'high_stakes' | 'irreversible_action' | undefined;

    if (proposal?.stakes === 'critical') {
      triggerReason = 'irreversible_action';
    } else if (proposal?.stakes === 'high') {
      triggerReason = 'high_stakes';
    } else if (confidence < 0.5) {
      triggerReason = 'low_confidence';
    }

    // If no trigger condition met, skip cleanly to save latency
    if (!triggerReason) {
      return {
        invoked: false,
        passed: true,
      };
    }

    // 3. Perform grounded critique
    const mitigations: string[] = [];
    let passed = true;
    let critique: string | undefined;

    if (proposal?.category === 'deletion') {
      passed = false;
      critique =
        'High-stakes destructive deletion detected. Data loss cannot be automatically recovered without explicit snapshots.';
      mitigations.push('Require explicit confirmation with target ID verification.');
      mitigations.push('Ensure database backup or soft-delete flag is active prior to purge.');
    } else if (proposal?.category === 'financial' && proposal.stakes === 'critical') {
      passed = false;
      critique =
        'Major capital commitment exceeds safe threshold relative to uncollected receivables.';
      mitigations.push('Secure signed client milestones before releasing funds.');
      mitigations.push('Escrow allocation in verified phases.');
    } else if (triggerReason === 'low_confidence') {
      passed = true;
      critique =
        'Confidence in decision assumptions is limited due to sparse historical records.';
      mitigations.push('Gather additional context or confirm assumptions directly with user.');
    }

    return {
      invoked: true,
      triggerReason,
      passed,
      critique,
      suggestedMitigations: mitigations.length > 0 ? mitigations : undefined,
    };
  }
}
