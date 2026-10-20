import { RankedContext } from '@maaya/rag';
import { DecisionProposal } from './types.js';

export interface UncertaintyAssessment {
  isSufficient: boolean;
  confidenceScore: number;
  uncertaintyStatement?: string;
  missingContextNotes: string[];
}

export class UncertaintyCalibrator {
  /**
   * Calibrate confidence and generate explicit uncertainty expressions when evidence is thin.
   * Prevents fabricating confidence on ungrounded or poorly-supported queries.
   */
  assess(
    query: string,
    evidence: RankedContext[],
    proposal?: DecisionProposal
  ): UncertaintyAssessment {
    const missing: string[] = [];

    // 1. Evidence count check
    if (!evidence || evidence.length === 0) {
      return {
        isSufficient: false,
        confidenceScore: 0.2,
        uncertaintyStatement:
          'Evidence is currently insufficient in persistent memory and knowledge base to assess this with high confidence.',
        missingContextNotes: ['No directly relevant memories or documentation chunks were retrieved.'],
      };
    }

    // 2. Average relevance score check
    const totalScore = evidence.reduce((sum, item) => sum + (item.score || 0), 0);
    const avgScore = totalScore / evidence.length;

    if (evidence.length < 2 && avgScore < 0.05) {
      missing.push('Retrieved items have low semantic/keyword relevance to the specific prompt.');
    }

    // 3. Category-specific context completeness
    if (proposal?.isDecision) {
      if (proposal.category === 'financial' && !evidence.some((e) => /\b(balance|revenue|cash|budget|bank|receivable)\b/i.test(e.content))) {
        missing.push('No verified financial ledger or balance records were retrieved.');
      }
      if (proposal.category === 'new_project' && !evidence.some((e) => /\b(project|client|deadline|status|capacity)\b/i.test(e.content))) {
        missing.push('Active project status records are incomplete or unverified.');
      }
    }

    const confidenceScore = Math.min(
      1.0,
      Math.max(0.1, Number((avgScore * 5 + (evidence.length > 2 ? 0.3 : 0.1) - missing.length * 0.15).toFixed(2)))
    );

    const isSufficient = missing.length === 0 && confidenceScore >= 0.5;

    let uncertaintyStatement: string | undefined;
    if (!isSufficient) {
      uncertaintyStatement = `Assessment uncertainty is elevated due to incomplete evidence: ${missing.join(' ')}`;
    }

    return {
      isSufficient,
      confidenceScore,
      uncertaintyStatement,
      missingContextNotes: missing,
    };
  }
}
