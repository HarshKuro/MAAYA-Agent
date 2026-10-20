import { RankedContext } from '@maaya/rag';
import { DecisionClassifier } from './router.js';
import { OperationalMetrics } from './analyzer.js';
import { OppositionEngine } from './opposition.js';
import { MaayaInsightGenerator } from './insight.js';
import { TutorCheck } from './tutor.js';
import { UncertaintyCalibrator } from './uncertainty.js';
import { ConditionalCriticStage } from './critic.js';
import { ReasoningOutput } from './types.js';

export interface ReasoningExecutionOptions {
  query: string;
  mode: string;
  isSimple: boolean;
  evidence: RankedContext[];
  metrics?: OperationalMetrics;
  modePolicies?: {
    oppositionEnabled?: boolean;
    insightEnabled?: boolean;
    tutorCheckEnabled?: boolean;
    forceCritique?: boolean;
  };
}

export interface AgentReasoningStageOptions {
  modelProvider?: any;
  memoryStore?: any;
  hybridRetriever?: any;
}

export class AgentReasoningStage {
  modelProvider?: any;
  private classifier = new DecisionClassifier();
  private oppositionEngine = new OppositionEngine();
  private insightGenerator = new MaayaInsightGenerator();
  private tutorCheck = new TutorCheck();
  private uncertaintyCalibrator = new UncertaintyCalibrator();
  private criticStage = new ConditionalCriticStage();

  constructor(options?: AgentReasoningStageOptions) {
    if (options?.modelProvider) {
      this.modelProvider = options.modelProvider;
    }
  }

  /**
   * Execute multi-step reasoning:
   * UNDERSTAND -> ANALYZE -> CHALLENGE / TUTOR -> INSIGHT -> CRITIC -> PLAN
   */
  async execute(options: ReasoningExecutionOptions): Promise<ReasoningOutput> {
    const { query, mode, isSimple, evidence, metrics } = options;

    // 1. Simple request fast-path: preserve latency, bypass reasoning stages
    if (isSimple) {
      return {
        explanation: 'Simple conversational query handled without extended reasoning pass.',
        evidenceUsed: evidence,
      };
    }

    // 2. Classify intent and decision proposal
    const proposal = this.classifier.classify(query);

    // 3. Resolve Mode-Specific Reasoning Policies
    // Work: opposition ON, insight ON, tutor OFF
    // Personal: opposition OFF, insight OFF (unless requested), tutor OFF
    // Study: opposition OFF, tutor ON
    const isWork = mode.toLowerCase() === 'work';
    const isPersonal = mode.toLowerCase() === 'personal';
    const isStudy = mode.toLowerCase() === 'study';

    const oppositionEnabled =
      options.modePolicies?.oppositionEnabled ?? (isWork || Boolean(options.modePolicies?.forceCritique));
    const insightEnabled = options.modePolicies?.insightEnabled ?? isWork;
    const tutorCheckEnabled = options.modePolicies?.tutorCheckEnabled ?? isStudy;

    // 4. Uncertainty Calibration
    const uncertaintyAssessment = this.uncertaintyCalibrator.assess(query, evidence, proposal);

    // 5. Opposition Evaluation (if enabled by mode policy)
    let opposition = undefined;
    if (oppositionEnabled && proposal.isDecision) {
      opposition = this.oppositionEngine.evaluate({
        proposal,
        evidence,
        metrics,
        mode,
        forceCritique: options.modePolicies?.forceCritique,
      });
    }

    // 6. Tutor Check (if study mode)
    let tutorCheck = undefined;
    if (tutorCheckEnabled) {
      tutorCheck = this.tutorCheck.evaluate({
        query,
        assumptions: proposal.assumptions,
      });
    }

    // 7. MAAYA Insight Generation (if enabled by mode policy)
    let insight = undefined;
    if (insightEnabled) {
      const generatedInsight = this.insightGenerator.generate({
        query,
        evidence,
        mode,
        activeProjects: metrics?.activeProjects,
        overdueItems: metrics?.overdueFollowUps,
      });
      if (generatedInsight) {
        insight = generatedInsight;
      }
    }

    // 8. Conditional Critic Pass
    const criticReview = this.criticStage.evaluate({
      isSimple,
      proposal,
      confidence: uncertaintyAssessment.confidenceScore,
      evidence,
      oppositionTriggered: opposition?.oppose,
    });

    // 9. Synthesize Plan based on evaluation
    let synthesizedPlan: string;
    if (opposition?.oppose) {
      synthesizedPlan = `1. Address blocking risks: ${opposition.risksIdentified.join(', ')}\n2. Execute recommendation: ${opposition.recommendation}`;
    } else if (tutorCheck?.isTutorMode) {
      synthesizedPlan = `1. Explore Socratic inquiries: ${tutorCheck.socraticQuestions.join('; ')}\n2. ${tutorCheck.recommendation}`;
    } else if (proposal.isDecision) {
      synthesizedPlan = `1. Validate assumptions: ${proposal.assumptions.join(', ') || 'Confirm baseline requirements'}\n2. Proceed with staged implementation.`;
    } else {
      synthesizedPlan = '1. Review retrieved evidence.\n2. Synthesize complete response.';
    }

    return {
      decisionProposal: proposal,
      opposition,
      insight,
      tutorCheck,
      criticReview,
      synthesizedPlan,
      explanation: opposition?.reason || 'Reasoning analysis completed successfully.',
      evidenceUsed: evidence,
      uncertaintyNotes: uncertaintyAssessment.uncertaintyStatement,
    };
  }
}
