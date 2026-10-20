import { RankedContext } from '@maaya/rag';
import { DecisionProposal } from './types.js';

export interface EvaluatedAssumption {
  assumption: string;
  status: 'supported' | 'unsupported' | 'contradicted';
  evidence?: string;
}

export interface OperationalMetrics {
  activeProjects: number;
  overdueFollowUps: number;
  pendingReceivables: number;
  openTasks?: number;
  [key: string]: any;
}

export interface AnalysisReport {
  assumptions: EvaluatedAssumption[];
  risks: string[];
  alternatives: string[];
  evidenceCitations: string[];
}

export class AssumptionRiskAnalyzer {
  /**
   * Analyze decision proposal against retrieved context and operational metrics.
   */
  analyze(
    proposal: DecisionProposal,
    evidence: RankedContext[],
    metrics?: OperationalMetrics
  ): AnalysisReport {
    const assumptions: EvaluatedAssumption[] = [];
    const risks: string[] = [];
    const alternatives: string[] = [];
    const citations: string[] = [];

    // Extract citation strings from retrieved evidence
    for (const item of evidence) {
      const cite = `[${item.sourceType}:${item.domain}] ${item.content}`;
      if (!citations.includes(cite)) {
        citations.push(cite);
      }
    }

    // 1. Analyze New Project Decisions
    if (proposal.category === 'new_project') {
      const activeCount = metrics?.activeProjects ?? 0;
      const overdueFollowUps = metrics?.overdueFollowUps ?? 0;
      const receivables = metrics?.pendingReceivables ?? 0;

      if (activeCount >= 3) {
        assumptions.push({
          assumption: 'Bandwidth is available for an additional project.',
          status: 'contradicted',
          evidence: `${activeCount} active projects are currently in progress.`,
        });
        risks.push(
          `Severe bandwidth fragmentation: ${activeCount} active projects already consume full team capacity.`
        );
        alternatives.push(
          'Complete and deliver at least 1 currently active project before taking on new client commitments.'
        );
      } else {
        assumptions.push({
          assumption: 'Bandwidth is available for an additional project.',
          status: 'supported',
        });
      }

      if (overdueFollowUps > 0) {
        assumptions.push({
          assumption: 'Client and stakeholder communications are up to date.',
          status: 'contradicted',
          evidence: `${overdueFollowUps} client follow-ups are overdue.`,
        });
        risks.push(
          `Relationship and reputation risk: ${overdueFollowUps} overdue follow-up(s) remain unresolved.`
        );
        alternatives.push(
          `Resolve and close the ${overdueFollowUps} overdue follow-up(s) first before starting a new engagement.`
        );
      }

      if (receivables > 0) {
        risks.push(
          `Cashflow lag: $${receivables.toLocaleString()} in pending receivables remains uncollected.`
        );
        alternatives.push(
          `Issue payment reminders for pending receivables ($${receivables.toLocaleString()}) to ensure liquidity.`
        );
      }
    }

    // 2. Analyze Financial Decisions
    else if (proposal.category === 'financial') {
      const receivables = metrics?.pendingReceivables ?? 0;
      assumptions.push({
        assumption: 'Expenditure is safely buffered by current cashflow.',
        status: receivables > 5000 ? 'unsupported' : 'supported',
        evidence: receivables > 0 ? `$${receivables.toLocaleString()} pending in uncollected receivables.` : undefined,
      });

      if (receivables > 0) {
        risks.push(
          `Working capital exposure: committing funds while $${receivables.toLocaleString()} in receivables is uncollected.`
        );
        alternatives.push(
          'Phase payment in milestone tranches tied directly to collected receivables.'
        );
      }
    }

    // 3. Analyze Architectural Decisions
    else if (proposal.category === 'architectural') {
      assumptions.push({
        assumption: 'Migration will not cause downtime or disrupt active project deadlines.',
        status: 'unsupported',
      });
      risks.push('Technical debt and unexpected regression surface during major architectural refactoring.');
      alternatives.push(
        'Implement an adapter layer or parallel run rather than an immediate hard cutover.'
      );
    }

    // Default safety alternative if none generated
    if (alternatives.length === 0) {
      alternatives.push('Proceed with incremental milestone validation.');
    }

    return {
      assumptions,
      risks,
      alternatives,
      evidenceCitations: citations,
    };
  }
}
