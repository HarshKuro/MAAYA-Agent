import { RankedContext } from '@maaya/rag';
import { AssumptionRiskAnalyzer, OperationalMetrics } from './analyzer.js';
import { DecisionProposal, OppositionResult } from './types.js';

export interface OppositionEvaluationContext {
  proposal: DecisionProposal;
  evidence: RankedContext[];
  metrics?: OperationalMetrics;
  mode?: string;
  forceCritique?: boolean;
}

export class OppositionEngine {
  private analyzer = new AssumptionRiskAnalyzer();

  /**
   * Evaluate decision proposal and determine if MAAYA should oppose it using concrete evidence and metrics.
   */
  evaluate(context: OppositionEvaluationContext): OppositionResult {
    const { proposal, evidence, metrics } = context;

    // 1. If not a decision proposal, do not oppose
    if (!proposal.isDecision) {
      return {
        oppose: false,
        reason: 'Simple request or non-decision context.',
        assumptionsChallenged: [],
        risksIdentified: [],
        alternativesConsidered: [],
        recommendation: '',
        evidenceCitations: [],
      };
    }

    const analysis = this.analyzer.analyze(proposal, evidence, metrics);

    // 2. Scenario: "Start another project" / Capacity overload
    if (proposal.category === 'new_project') {
      const activeProjects = metrics?.activeProjects ?? 0;
      const overdueFollowUps = metrics?.overdueFollowUps ?? 0;
      const receivables = metrics?.pendingReceivables ?? 0;

      const shouldOppose = activeProjects >= 3 || overdueFollowUps > 0 || receivables > 5000;

      if (shouldOppose) {
        const numbersDetail: string[] = [];
        if (activeProjects > 0) numbersDetail.push(`${activeProjects} active project${activeProjects > 1 ? 's' : ''}`);
        if (overdueFollowUps > 0) numbersDetail.push(`${overdueFollowUps} overdue follow-up${overdueFollowUps > 1 ? 's' : ''}`);
        if (receivables > 0) numbersDetail.push(`$${receivables.toLocaleString()} in pending receivables`);

        const metricSummary = numbersDetail.join(', ');
        const reason = `I must advise against starting another project right now. You currently have ${metricSummary}.`;

        const challenged = analysis.assumptions
          .filter((a) => a.status === 'contradicted' || a.status === 'unsupported')
          .map((a) => a.assumption);

        return {
          oppose: true,
          reason,
          assumptionsChallenged: challenged.length > 0 ? challenged : ['Capacity exists for additional commitments.'],
          risksIdentified: analysis.risks,
          alternativesConsidered: analysis.alternatives,
          concreteMetrics: {
            activeProjects,
            overdueFollowUps,
            pendingReceivables: receivables,
          },
          recommendation: `Complete and deliver at least 1 existing active project and resolve the ${overdueFollowUps} overdue follow-up(s) before opening a new project stream.`,
          evidenceCitations: analysis.evidenceCitations,
        };
      }
    }

    // 3. Scenario: High-risk financial expenditure with uncollected receivables
    if (proposal.category === 'financial' && (metrics?.pendingReceivables ?? 0) > 5000) {
      const receivables = metrics?.pendingReceivables ?? 0;
      return {
        oppose: true,
        reason: `Committing funds while $${receivables.toLocaleString()} in client receivables remains pending creates significant cashflow risk.`,
        assumptionsChallenged: ['Immediate expenditure is covered by operating cashflow.'],
        risksIdentified: analysis.risks,
        alternativesConsidered: analysis.alternatives,
        concreteMetrics: { pendingReceivables: receivables },
        recommendation: `Collect on the $${receivables.toLocaleString()} in pending receivables before releasing new capital.`,
        evidenceCitations: analysis.evidenceCitations,
      };
    }

    // 4. Default: Proposal acceptable with managed risk
    return {
      oppose: false,
      reason: 'Proposal does not trigger critical risk thresholds or capacity conflicts.',
      assumptionsChallenged: [],
      risksIdentified: analysis.risks,
      alternativesConsidered: analysis.alternatives,
      concreteMetrics: metrics,
      recommendation: analysis.alternatives[0] || 'Proceed with incremental verification.',
      evidenceCitations: analysis.evidenceCitations,
    };
  }
}
