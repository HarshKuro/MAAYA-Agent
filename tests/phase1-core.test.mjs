import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MaayaCore,
  ModeRegistry,
  SessionManager,
  InputNormalizationStage,
  RouterStage,
  ContextBuilderStage,
  PlanStage,
  CriticStage,
  DefaultModelProvider,
  normalizeInput,
} from '@maaya/core';
import { AgentRouter } from '@maaya/agent';

test('Phase 1 — Core Runtime & Agent Lifecycle Tests', async (t) => {
  const core = new MaayaCore();

  await t.test('1. ModeConfig registry exists with default modes and is data-driven', () => {
    const registry = new ModeRegistry();
    const modes = registry.getAll();
    assert.equal(modes.length, 3);

    const work = registry.get('work');
    assert.equal(work.name, 'work');
    assert.equal(work.opposition, true);
    assert.equal(work.insight, true);

    const personal = registry.get('personal');
    assert.equal(personal.name, 'personal');
    assert.equal(personal.opposition, false);
    assert.equal(personal.insight, false);

    const study = registry.get('study');
    assert.equal(study.name, 'study');

    // Data-driven extension test: Add a 4th mode without changing core logic
    registry.register('coding', {
      name: 'coding',
      tone: 'Concise engineer',
      opposition: true,
      insight: true,
      proactive: false,
      memoryWritePolicy: 'always',
      allowedToolGroups: ['terminal', 'git'],
      description: 'Focused coding and debugging mode',
    });
    assert.equal(registry.get('coding').name, 'coding');
  });

  await t.test('2. Pipeline stages are visible, separately testable units', async () => {
    const inputStage = new InputNormalizationStage();
    const routerStage = new RouterStage();
    const contextStage = new ContextBuilderStage();
    const planStage = new PlanStage();
    const criticStage = new CriticStage();

    const modeConfig = core.modeRegistry.get('work');
    const msg = normalizeInput('Refactor authentication pipeline', 'work', 'test-sess');
    const context = {
      message: msg,
      mode: 'work',
      modeConfig,
      sessionId: 'test-sess',
      isSimple: false,
      retrievedMemory: [],
      builtContext: '',
      executedStages: [],
    };

    await inputStage.execute(context);
    assert.ok(context.executedStages.includes('input-normalization'));

    await routerStage.execute(context);
    assert.ok(context.executedStages.includes('intent-router'));
    assert.equal(context.isSimple, false);

    await contextStage.execute(context);
    assert.ok(context.builtContext.includes('Mode: work'));

    const plan = await planStage.execute(context);
    assert.ok(plan.includes('Plan for complex task'));

    const criticism = await criticStage.execute(context);
    assert.ok(criticism.includes('MAAYA Insight'));
  });

  await t.test('3. Simple-request short-circuit is demonstrable (skips planning/critic stages)', async () => {
    // Test simple greeting
    const simpleResult = await core.handleMessage('hi');
    assert.equal(simpleResult.context.isSimple, true);
    assert.ok(!simpleResult.context.executedStages.includes('planning'), 'Simple request must NOT execute planning stage');
    assert.ok(!simpleResult.context.executedStages.includes('critic'), 'Simple request must NOT execute critic stage');
    assert.ok(simpleResult.context.executedStages.includes('intent-router'));

    // Test complex planning request
    const complexResult = await core.handleMessage('Please create a detailed project plan for migration to PostgreSQL 16');
    assert.equal(complexResult.context.isSimple, false);
    assert.ok(complexResult.context.executedStages.includes('planning'), 'Complex request MUST execute planning stage');
    assert.ok(complexResult.context.executedStages.includes('critic'), 'Complex request in work mode MUST execute critic stage');
  });

  await t.test('4. Session and pipeline context carry mode; mode reaches every stage', async () => {
    for (const mode of ['work', 'personal', 'study']) {
      const result = await core.handleMessage('analyze portfolio', undefined, mode);
      assert.equal(result.context.mode, mode);
      assert.equal(result.context.message.mode, mode);
      assert.ok(result.context.builtContext.includes(`Mode: ${mode}`));
      assert.ok(result.response.startsWith(`[${mode}]`));
    }
  });

  await t.test('5. Switching mode mid-session works through Core.setMode and emits event', () => {
    const session = core.createSession('personal');
    assert.equal(session.mode, 'personal');

    let eventFired = false;
    core.once('modeChanged', (event) => {
      assert.equal(event.sessionId, session.id);
      assert.equal(event.previousMode, 'personal');
      assert.equal(event.newMode, 'work');
      eventFired = true;
    });

    core.setMode(session.id, 'work');
    assert.equal(session.mode, 'work');
    assert.equal(eventFired, true);

    // Verify session updated timestamp
    assert.ok(session.updatedAt instanceof Date);
  });

  await t.test('6. Streaming output tokens functions properly', async () => {
    const chunks = [];
    for await (const chunk of core.handleMessageStream('quick check', undefined, 'study')) {
      chunks.push(chunk);
    }
    const fullText = chunks.join('');
    assert.ok(fullText.includes('[study] Response to:'));
    assert.ok(chunks.length > 1, 'Stream must emit multiple tokens');
  });

  await t.test('7. AgentRouter in packages/agent classifies intent properly', () => {
    const router = new AgentRouter();

    const greeting = router.classify('hello there');
    assert.equal(greeting.isSimple, true);
    assert.equal(greeting.intent, 'greeting');

    const planning = router.classify('build a new authentication module');
    assert.equal(planning.isSimple, false);
    assert.equal(planning.intent, 'planning');
  });
});
