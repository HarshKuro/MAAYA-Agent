import { RankedContext } from '@maaya/rag';

export type DecisionStakes = 'low' | 'medium' | 'high' | 'critical';

export type DecisionCategory =
  | 'new_project'
  | 'financial'
  | 'architectural'
  | 'workload'
  | 'deletion'
  | 'general';

export interface DecisionProposal {
  isDecision: boolean;
  intent: string;
  category: DecisionCategory;
  stakes: DecisionStakes;
  proposalSummary: string;
  assumptions: string[];
  metrics?: {
    activeProjects?: number;
    overdueFollowUps?: number;
    pendingReceivables?: number;
    financialAmount?: number;
    [key: string]: any;
  };
}

export interface MaayaInsight {
  title: string;
  summary: string;
  recommendation: string;
  evidenceCitations: string[];
  confidence: number;
}

export interface OppositionResult {
  oppose: boolean;
  reason: string;
  assumptionsChallenged: string[];
  risksIdentified: string[];
  alternativesConsidered: string[];
  concreteMetrics?: Record<string, any>;
  recommendation: string;
  evidenceCitations: string[];
  uncertainty?: string;
}

export interface TutorCheckResult {
  isTutorMode: boolean;
  factualUncertainty?: string[];
  unsupportedClaims?: string[];
  likelyMisconceptions?: string[];
  socraticQuestions: string[];
  recommendation?: string;
}

export interface CriticReview {
  invoked: boolean;
  triggerReason?: 'low_confidence' | 'high_stakes' | 'irreversible_action';
  passed: boolean;
  critique?: string;
  suggestedMitigations?: string[];
}

export interface ReasoningOutput {
  decisionProposal?: DecisionProposal;
  opposition?: OppositionResult;
  insight?: MaayaInsight;
  tutorCheck?: TutorCheckResult;
  criticReview?: CriticReview;
  synthesizedPlan?: string;
  explanation: string;
  evidenceUsed: RankedContext[];
  uncertaintyNotes?: string;
}
