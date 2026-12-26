import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ModelProviderRegistry,
  DemoModelAdapter,
  parseModelSpec,
  pickBestFirstModel,
  summarizeProviderCosts,
} from '../packages/models/dist/index.js';

describe('@maaya/models — Multi-Provider Suite, Catalog, Demo & Cost Analytics', () => {
  it('1. parseModelSpec parses vendor:model specs cleanly', () => {
    assert.deepEqual(parseModelSpec('gemini:gemini-2.5-flash'), { vendor: 'gemini', model: 'gemini-2.5-flash' });
    assert.deepEqual(parseModelSpec('openrouter:anthropic/claude-3.7-sonnet'), {
      vendor: 'openrouter',
      model: 'anthropic/claude-3.7-sonnet',
    });
    assert.deepEqual(parseModelSpec('demo'), { vendor: 'demo' });
  });

  it('2. DemoModelAdapter works offline with zero API key and streams valid commands', async () => {
    const demo = new DemoModelAdapter();
    assert.equal(demo.isLocal, true);
    const res = await demo.chat({ messages: [{ role: 'user', content: 'scroll down' }] });
    assert.ok(res.content.includes('scroll 640 360 0 360'));

    let streamed = '';
    for await (const chunk of demo.stream({ messages: [{ role: 'user', content: 'guide me' }] })) {
      streamed += chunk.delta;
    }
    assert.ok(streamed.includes('circle 640 360 60'));
  });

  it('3. ModelProviderRegistry resolves vendor:model specs and enforces local-only mode', () => {
    const reg = new ModelProviderRegistry({
      anthropicApiKey: 'test-ant',
      geminiApiKey: 'test-gem',
      openaiApiKey: 'test-oai',
      deepseekApiKey: 'test-ds',
      vercelApiKey: 'test-vc',
    });
    assert.equal(reg.has('anthropic'), true);
    assert.equal(reg.has('gemini'), true);
    assert.equal(reg.has('gemini-computer-use'), true);
    assert.equal(reg.has('openai'), true);
    assert.equal(reg.has('deepseek'), true);
    assert.equal(reg.has('vercel'), true);
    assert.equal(reg.has('demo'), true);

    const gem = reg.get('gemini:gemini-2.5-pro');
    assert.equal(gem.name, 'gemini');
    assert.equal(gem.defaultModel, 'gemini-2.5-pro');

    const localReg = new ModelProviderRegistry({ networkMode: 'local-only', geminiApiKey: 'test-gem' });
    assert.throws(() => localReg.get('gemini'), /Local-only mode/);
    assert.equal(localReg.get('demo').name, 'demo');
  });

  it('4. pickBestFirstModel chooses highest-scoring safety-verified model and respects user override', () => {
    const pick1 = pickBestFirstModel({ GEMINI_API_KEY: 'k1', ANTHROPIC_API_KEY: 'k2' });
    assert.equal(pick1.vendor, 'anthropic');
    const pick2 = pickBestFirstModel({});
    assert.equal(pick2.isLocal, true);
    const pick3 = pickBestFirstModel({ ANTHROPIC_API_KEY: 'k2' }, 'gemini:gemini-2.5-flash');
    assert.equal(pick3.vendor, 'gemini');
  });

  it('5. summarizeProviderCosts aggregates calls, tokens, cost, and latency per provider', async () => {
    const reg = new ModelProviderRegistry();
    const demo = reg.get('demo');
    await demo.chat({ messages: [{ role: 'user', content: 'open notepad' }] });
    await demo.chat({ messages: [{ role: 'user', content: 'scroll down' }] });
    const records = await reg.usageRecorder.getRecords();
    const summary = summarizeProviderCosts(records);
    assert.equal(summary.length, 1);
    assert.equal(summary[0].provider, 'demo');
    assert.equal(summary[0].calls, 2);
  });
});
