import test from 'node:test';
import assert from 'node:assert/strict';
import { MaayaCore } from '@maaya/core';
import { MockModelProvider } from '@maaya/models';
import {
  AgentReasoningStage,
  DecisionClassifier,
  OppositionEngine,
  MaayaInsightGenerator,
  TutorCheck,
  UncertaintyCalibrator,
  ConditionalCriticStage,
} from '@maaya/agent';

test('Phase 5 — Agent Reasoning, MAAYA Insight & Opposition Tests', async (t) => {
  const mockModel = new MockModelProvider({
    name: 'agent-reasoning-mock',
    customResponse: 'Synthesized reasoning response.',
  });

  await t.test('1. Scenario: "start another project" triggers opposition citing concrete metrics', async () => {
    const engine = new OppositionEngine();
    const proposal = {
      isDecision: true,
      intent: 'decision_proposal',
      category: 'new_project',
      stakes: 'high',
      proposalSummary: 'I want to start another project right now.',
      assumptions: [
        'Current project commitments leave enough available capacity.',
        'Existing follow-ups and clients are not neglected.',
      ],
      metrics: {
        activeProjects: 3,
        overdueFollowUps: 2,
        pendingReceivables: 1,
      },
    };

    const evidence = [
      {
        id: 'mem-1',
        sourceType: 'structured_memory',
        domain: 'work',
        content: 'Currently managing 3 active client projects: Project Alpha, Beta, and Gamma.',
        score: 0.95,
        tokenCount: 15,
        signals: {},
        metadata: {},
      },
      {
        id: 'mem-2',
        sourceType: 'structured_memory',
        domain: 'work',
        content: '2 overdue follow-ups pending for client invoices and milestone reviews.',
        score: 0.92,
        tokenCount: 15,
        signals: {},
        metadata: {},
      },
    ];

    const result = engine.evaluate({
      proposal,
      evidence,
      metrics: {
        activeProjects: 3,
        overdueFollowUps: 2,
        pendingReceivables: 1,
      },
    });

    assert.equal(result.oppose, true, 'Opposition must be triggered');
    assert.ok(
      result.reason.includes('3 active projects') || result.reason.includes('3 active'),
      'Opposition reason must cite the concrete number of active projects'
    );
    assert.ok(
      result.reason.includes('2 overdue') || result.reason.includes('overdue follow-ups'),
      'Opposition reason must cite the concrete number of overdue follow-ups'
    );
    assert.ok(result.assumptionsChallenged.length > 0, 'Must challenge weak assumptions');
    assert.ok(result.risksIdentified.length > 0, 'Must identify risks');
    assert.ok(result.alternativesConsidered.length > 0, 'Must provide alternatives');
    assert.ok(result.recommendation.length > 0, 'Must provide a constructive recommendation');
    assert.ok(result.evidenceCitations.length > 0, 'Must cite evidence sources');
  });

  await t.test('2. Simple factual question short-circuits and skips opposition & critic pass', async () => {
    const core = new MaayaCore({ modelProvider: mockModel });
    const reasoningStage = new AgentReasoningStage({ modelProvider: mockModel });
    core.planStage.setReasoningEngine(reasoningStage);

    const { context, prompt } = await core.runPipeline('What time is it?', undefined, 'work');

    assert.equal(context.isSimple, true, 'Simple question must be classified as simple');
    assert.equal(context.executedStages.includes('planning'), false, 'Planning stage must be skipped');
    assert.equal(context.executedStages.includes('critic'), false, 'Critic stage must be skipped');
    assert.equal(context.opposition, undefined, 'Simple query must not produce opposition');
    assert.equal(context.maayaInsight, undefined, 'Simple query must not produce insight');
  });

  await t.test('3. MAAYA Insight surfaces only when grounded in retrieved evidence with citations', async () => {
    const generator = new MaayaInsightGenerator();

    // 3a. Ungrounded query with no evidence yields no insight
    const emptyInsight = generator.generate({
      query: 'What should we discuss today?',
      evidence: [],
      mode: 'work',
    });
    assert.ok(!emptyInsight, 'Insight must not be generated without grounded evidence');

    // 3b. Grounded evidence with blocking dependency surfaces traceable insight
    const groundedInsight = generator.generate({
      query: 'Let us polish the admin dashboard buttons today',
      evidence: [
        {
          id: 'kb-task-42',
          sourceType: 'knowledge_base',
          domain: 'work',
          content: 'The database inventory schema is uncompleted and is actively blocking 3 dependent tasks.',
          score: 0.94,
          tokenCount: 20,
          signals: {},
          metadata: {},
        },
      ],
      mode: 'work',
    });

    assert.ok(groundedInsight !== undefined, 'Insight must surface when grounded pattern exists');
    assert.ok(groundedInsight.title.length > 0, 'Insight must have a title');
    assert.ok(groundedInsight.summary.includes('blocking') || groundedInsight.summary.includes('schema'), 'Insight summary must cite blocker');
    assert.ok(groundedInsight.evidenceCitations.includes('kb-task-42'), 'Must cite evidence id');
    assert.ok(groundedInsight.recommendation.length > 0, 'Must offer constructive recommendation');
  });

  await t.test('4. Mode-aware reasoning: work = opposition, personal = off, study = tutor check', async () => {
    const stage = new AgentReasoningStage({ modelProvider: mockModel });
    const testProposal = 'I want to start another project right now.';
    const testMetrics = { activeProjects: 3, overdueFollowUps: 2, pendingReceivables: 1 };
    const testEvidence = [
      {
        id: 'mem-work-1',
        sourceType: 'structured_memory',
        domain: 'work',
        content: '3 active client projects currently in flight.',
        score: 0.9,
        tokenCount: 10,
        signals: {},
        metadata: {},
      },
    ];

    // 4a. Work mode: opposition is ON
    const workResult = await stage.execute({
      query: testProposal,
      mode: 'work',
      isSimple: false,
      evidence: testEvidence,
      metrics: testMetrics,
      modePolicies: {
        oppositionEnabled: true,
        insightEnabled: true,
        tutorCheckEnabled: false,
      },
    });
    assert.equal(workResult.opposition?.oppose, true, 'Work mode must enable opposition for risky decision');
    assert.equal(workResult.tutorCheck, undefined, 'Work mode must not run tutor check');

    // 4b. Personal mode: opposition is OFF (unless explicitly forced)
    const personalResult = await stage.execute({
      query: testProposal,
      mode: 'personal',
      isSimple: false,
      evidence: testEvidence,
      metrics: testMetrics,
      modePolicies: {
        oppositionEnabled: false,
        insightEnabled: false,
        tutorCheckEnabled: false,
      },
    });
    assert.equal(personalResult.opposition, undefined, 'Personal mode must default opposition to OFF');
    assert.equal(personalResult.insight, undefined, 'Personal mode must default insight to OFF');
    assert.equal(personalResult.tutorCheck, undefined, 'Personal mode must not run tutor check');

    // 4c. Study mode: opposition is OFF, Tutor check is ON
    const studyQuery = 'Quantum entanglement allows instant faster-than-light communication across galaxies';
    const studyResult = await stage.execute({
      query: studyQuery,
      mode: 'study',
      isSimple: false,
      evidence: [],
      metrics: {},
      modePolicies: {
        oppositionEnabled: false,
        insightEnabled: false,
        tutorCheckEnabled: true,
      },
    });
    assert.equal(studyResult.opposition, undefined, 'Study mode must disable argumentative opposition');
    assert.ok(studyResult.tutorCheck !== undefined, 'Study mode must trigger tutor check');
    assert.equal(studyResult.tutorCheck.isTutorMode, true, 'Tutor check must be active');
    assert.ok(
      studyResult.tutorCheck.socraticQuestions.length > 0,
      'Tutor check must provide Socratic inquiries'
    );
  });

  await t.test('5. Uncertainty expression calibrates honestly when evidence is sparse', async () => {
    const calibrator = new UncertaintyCalibrator();
    const classifier = new DecisionClassifier();
    const proposal = classifier.classify('Should we invest heavily in quantum cryptocurrency today?');

    // 5a. Thin/empty evidence produces low confidence with explicit uncertainty expression
    const thinResult = calibrator.assess(
      'Should we invest heavily in quantum cryptocurrency today?',
      [],
      proposal
    );
    assert.equal(thinResult.isSufficient, false, 'Sparse evidence must be marked insufficient');
    assert.ok(thinResult.confidenceScore < 0.5, 'Sparse evidence must result in low confidence score');
    assert.ok(
      thinResult.uncertaintyStatement.includes('insufficient') ||
        thinResult.uncertaintyStatement.includes('sparse') ||
        thinResult.uncertaintyStatement.includes('limited'),
      'Must express honest uncertainty statement rather than fabricating confidence'
    );

    // 5b. Strong evidence produces higher confidence
    const strongEvidence = [
      {
        id: 'ev-1',
        sourceType: 'knowledge_base',
        domain: 'work',
        content: 'Comprehensive analysis on cryptocurrency strategy and financial risk bounds.',
        score: 0.95,
        tokenCount: 20,
        signals: {},
        metadata: {},
      },
      {
        id: 'ev-2',
        sourceType: 'structured_memory',
        domain: 'work',
        content: 'Historical portfolio limits and risk tolerance profile.',
        score: 0.88,
        tokenCount: 15,
        signals: {},
        metadata: {},
      },
    ];
    const strongResult = calibrator.assess(
      'Should we invest heavily in quantum cryptocurrency today?',
      strongEvidence,
      proposal
    );
    assert.ok(
      strongResult.confidenceScore > thinResult.confidenceScore,
      'Confidence with evidence must exceed confidence without evidence'
    );
  });

  await t.test('6. Conditional Critic only triggers on high-stakes or low-confidence requests', async () => {
    const critic = new ConditionalCriticStage();
    const classifier = new DecisionClassifier();

    // 6a. Simple request: critic NOT invoked
    const simpleEval = critic.evaluate({
      isSimple: true,
      confidence: 0.9,
    });
    assert.equal(simpleEval.invoked, false, 'Critic must not run on simple queries');

    // 6b. Low-risk query with high confidence: critic NOT invoked
    const lowRiskProposal = classifier.classify('What are the naming conventions for our project?');
    const lowRiskEval = critic.evaluate({
      isSimple: false,
      proposal: lowRiskProposal,
      confidence: 0.85,
    });
    assert.equal(lowRiskEval.invoked, false, 'Critic must be skipped for low-risk, confident tasks');

    // 6c. High-stakes deletion/financial proposal: critic invoked
    const highStakesProposal = classifier.classify('Drop the production database and delete all records');
    const highStakesEval = critic.evaluate({
      isSimple: false,
      proposal: highStakesProposal,
      confidence: 0.85,
    });
    assert.equal(highStakesEval.invoked, true, 'Critic must be invoked for high-stakes actions');
    assert.equal(highStakesEval.triggerReason, 'irreversible_action', 'Trigger reason must reflect irreversible action');

    // 6d. Low confidence: critic invoked
    const lowConfidenceEval = critic.evaluate({
      isSimple: false,
      proposal: lowRiskProposal,
      confidence: 0.35,
    });
    assert.equal(lowConfidenceEval.invoked, true, 'Critic must be invoked when confidence is low');
    assert.equal(lowConfidenceEval.triggerReason, 'low_confidence', 'Trigger reason must reflect low confidence');
  });

  await t.test('7. End-to-end Core pipeline integration with AgentReasoningStage', async () => {
    const reasoningStage = new AgentReasoningStage({ modelProvider: mockModel });
    const core = new MaayaCore({
      modelProvider: mockModel,
      reasoningEngine: reasoningStage,
    });

    const proposalText = 'I want to start another project';
    const metrics = {
      activeProjects: 3,
      overdueFollowUps: 2,
      pendingReceivables: 1,
    };

    const res = await core.handleMessage(proposalText, undefined, 'work', metrics);

    assert.ok(res.context.reasoning !== undefined, 'Core pipeline must attach reasoning to context');
    assert.equal(res.context.opposition?.oppose, true, 'Opposition must be triggered in work mode');
    assert.ok(
      res.context.opposition?.reason.includes('3 active projects') ||
        res.context.opposition?.reason.includes('3 active'),
      'Opposition reason must cite active projects'
    );
    assert.ok(
      res.context.builtContext.includes('[MAAYA OPPOSITION]'),
      'Opposition must be injected into builtContext for model prompt'
    );
    assert.ok(
      res.response.length > 0,
      'Assistant must return synthesized response'
    );
  });
});
