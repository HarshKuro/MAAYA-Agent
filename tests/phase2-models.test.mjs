import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ModelProviderRegistry,
  createModelProvider,
  MockModelProvider,
  GroqAdapter,
  OllamaAdapter,
  OpenRouterAdapter,
  LMStudioAdapter,
  OpenAICompatibleAdapter,
  InMemoryUsageRecorder,
  CostCalculator,
  DEFAULT_PRICING_TABLE,
} from '@maaya/models';
import { MaayaCore } from '@maaya/core';

test('Phase 2 — Model Provider Abstraction & Usage Tracking Tests', async (t) => {
  await t.test('1. Provider switching via config/registry requires 0 code changes', () => {
    // Switching default provider via config
    const registryOllama = new ModelProviderRegistry({ defaultProvider: 'ollama' });
    assert.equal(registryOllama.getDefault().name, 'ollama');
    assert.equal(registryOllama.getDefault().isLocal, true);

    const registryMock = new ModelProviderRegistry({ defaultProvider: 'mock' });
    assert.equal(registryMock.getDefault().name, 'mock-provider');

    // Case-insensitive retrieval and aliases
    assert.equal(registryMock.get('MOCK').name, 'mock-provider');
    assert.equal(registryMock.get('mock-provider').name, 'mock-provider');

    // Dynamically registering a new custom adapter without changing Core
    const customProvider = new MockModelProvider({ name: 'custom-adapter' });
    registryMock.register(customProvider, 'custom');
    assert.equal(registryMock.get('custom').name, 'custom-adapter');

    // Factory helper createModelProvider
    const defaultProvider = createModelProvider({ defaultProvider: 'mock' });
    assert.equal(defaultProvider.name, 'mock-provider');
  });

  await t.test('2. Multi-adapter integration with Core runtime and ask/chat stream', async () => {
    const mock1 = new MockModelProvider({
      name: 'fast-mock',
      customResponse: 'Response from fast mock adapter',
    });
    const mock2 = new MockModelProvider({
      name: 'smart-mock',
      customResponse: 'Response from smart reasoning mock adapter',
    });

    const core = new MaayaCore({ modelProvider: mock1 });

    // Stream through first adapter
    let collected1 = '';
    for await (const chunk of core.handleMessageStream('Hello from adapter 1', undefined, 'work')) {
      collected1 += chunk;
    }
    assert.equal(collected1, 'Response from fast mock adapter');

    // Switch to second adapter at runtime without code modification
    core.modelProvider = mock2;
    let collected2 = '';
    for await (const chunk of core.handleMessageStream('Hello from adapter 2', undefined, 'study')) {
      collected2 += chunk;
    }
    assert.equal(collected2, 'Response from smart reasoning mock adapter');
  });

  await t.test('3. Streaming and embedding both function through the abstraction', async () => {
    const provider = new MockModelProvider({
      embeddingDimension: 384,
      customResponse: 'Token streaming test',
    });

    // Test streaming
    const stream = provider.stream({
      messages: [{ role: 'user', content: 'Generate tokens' }],
      mode: 'work',
    });

    const deltas = [];
    let completedChunk = null;

    for await (const chunk of stream) {
      if (!chunk.done) {
        deltas.push(chunk.delta);
      } else {
        completedChunk = chunk;
      }
    }

    assert.ok(deltas.length > 0);
    assert.equal(deltas.join(''), 'Token streaming test');
    assert.ok(completedChunk);
    assert.equal(completedChunk.done, true);
    assert.ok(completedChunk.usage.totalTokens > 0);

    // Test embedding (single string and array)
    const singleEmbedding = await provider.embed('Hello semantic search');
    assert.equal(Array.isArray(singleEmbedding), true);
    assert.equal(singleEmbedding.length, 1);
    assert.equal(singleEmbedding[0].length, 384);

    const batchEmbedding = await provider.embed(['Doc A', 'Doc B', 'Doc C']);
    assert.equal(batchEmbedding.length, 3);
    assert.equal(batchEmbedding[0].length, 384);
  });

  await t.test('4. UsageRecord produced for chat, stream, and embed with complete metrics', async () => {
    const usageRecorder = new InMemoryUsageRecorder();
    const provider = new MockModelProvider({
      name: 'metered-provider',
      usageRecorder,
    });

    // 1. Chat call
    await provider.chat({
      messages: [{ role: 'user', content: 'What is the capital of France?' }],
      mode: 'personal',
      sessionId: 'sess-123',
      taskType: 'chat',
    });

    // 2. Stream call
    for await (const _ of provider.stream({
      messages: [{ role: 'user', content: 'Stream some text' }],
      mode: 'work',
      sessionId: 'sess-456',
      taskType: 'chat',
    })) {
      // consume
    }

    // 3. Embed call
    await provider.embed('Document embedding test');

    const records = usageRecorder.getRecords();
    assert.equal(records.length, 3);

    // Verify Chat Record
    const chatRecord = records[0];
    assert.equal(chatRecord.provider, 'metered-provider');
    assert.equal(chatRecord.mode, 'personal');
    assert.equal(chatRecord.sessionId, 'sess-123');
    assert.equal(chatRecord.taskType, 'chat');
    assert.ok(chatRecord.inputTokens > 0);
    assert.ok(chatRecord.outputTokens > 0);
    assert.ok(typeof chatRecord.latencyMs === 'number');
    assert.ok(chatRecord.timestamp instanceof Date);
    assert.equal(chatRecord.cost, 0); // Local mock cost is 0

    // Verify Stream Record
    const streamRecord = records[1];
    assert.equal(streamRecord.mode, 'work');
    assert.equal(streamRecord.sessionId, 'sess-456');
    assert.ok(streamRecord.inputTokens > 0);
    assert.ok(streamRecord.outputTokens > 0);

    // Verify Embed Record
    const embedRecord = records[2];
    assert.equal(embedRecord.taskType, 'embedding');
    assert.ok(embedRecord.inputTokens > 0);
    assert.equal(embedRecord.outputTokens, 0);
  });

  await t.test('5. User-editable pricing table: unknown model produces null cost, local produces 0', () => {
    const customPricing = {
      'custom-cloud-model': {
        promptPerMillion: 1.0,
        completionPerMillion: 2.0,
      },
    };
    const calculator = new CostCalculator(customPricing);

    // Local model always yields 0 cost
    const localCost = calculator.calculateCost('any-model-name', true, 1000, 1000);
    assert.equal(localCost, 0);

    // Unknown cloud model must produce null (never guess!)
    const unknownCost = calculator.calculateCost('unregistered-exotic-model', false, 1000, 1000);
    assert.equal(unknownCost, null);

    // Configured model calculates exactly according to pricing table
    // 1M prompt @ $1.00 + 1M completion @ $2.00 = $3.00
    const knownCost = calculator.calculateCost('custom-cloud-model', false, 1_000_000, 1_000_000);
    assert.equal(knownCost, 3.0);

    // Dynamically update pricing table at runtime
    calculator.setPricing('dynamic-model', { promptPerMillion: 0.5, completionPerMillion: 0.5 });
    const dynamicCost = calculator.calculateCost('dynamic-model', false, 1_000_000, 1_000_000);
    assert.equal(dynamicCost, 1.0);
  });

  await t.test('6. Local-only profile blocks cloud providers with clear error', async () => {
    const registry = new ModelProviderRegistry({
      networkMode: 'local-only',
      openRouterApiKey: 'sk-dummy-key',
      groqApiKey: 'gsk-dummy-key',
    });

    // Local providers succeed
    const ollama = registry.get('ollama');
    assert.equal(ollama.isLocal, true);

    const lmstudio = registry.get('lmstudio');
    assert.equal(lmstudio.isLocal, true);

    const mock = registry.get('mock');
    assert.equal(mock.isLocal, true);

    // Cloud provider retrieval from registry in local-only mode fails fast
    assert.throws(
      () => registry.get('groq'),
      (err) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('network.mode = "local-only"'));
        assert.ok(err.message.includes('groq'));
        return true;
      }
    );

    assert.throws(
      () => registry.get('openrouter'),
      (err) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('network.mode = "local-only"'));
        assert.ok(err.message.includes('openrouter'));
        return true;
      }
    );

    // Direct invocation on cloud adapter in local-only mode fails fast
    const groqAdapter = new GroqAdapter({
      apiKey: 'gsk-dummy',
      networkMode: 'local-only',
    });

    await assert.rejects(
      () => groqAdapter.chat({ messages: [{ role: 'user', content: 'test' }] }),
      (err) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('network.mode = "local-only"'));
        assert.ok(err.message.includes('groq'));
        return true;
      }
    );

    await assert.rejects(
      async () => {
        for await (const _ of groqAdapter.stream({ messages: [{ role: 'user', content: 'test' }] })) {
          // should throw
        }
      },
      (err) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('network.mode = "local-only"'));
        return true;
      }
    );
  });

  await t.test('7. Groq adapter handles embed unsupported error gracefully', async () => {
    const groq = new GroqAdapter({ apiKey: 'gsk-dummy' });
    await assert.rejects(
      () => groq.embed('test embedding'),
      (err) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('[groq]'));
        assert.ok(err.message.includes('does not support a native text embedding endpoint'));
        return true;
      }
    );
  });
});
