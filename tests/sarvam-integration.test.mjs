import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ModelProviderRegistry,
  SarvamAdapter,
} from '@maaya/models';
import {
  SarvamVoiceProvider,
  SarvamSttProvider,
  SarvamTtsProvider,
  VoiceSessionAdapter,
  VoiceRegistry,
} from '@maaya/voice';
import { MaayaCore } from '@maaya/core';

test('Sarvam AI Integration Tests — Models and Voice Engine', async (t) => {
  await t.test('1. SarvamAdapter registers and configures sarvam-105b correctly', () => {
    const adapter = new SarvamAdapter({
      apiKey: 'test-sarvam-key',
    });

    assert.equal(adapter.name, 'sarvam');
    assert.equal(adapter.defaultModel, 'sarvam-105b');
    assert.equal(adapter.isLocal, false);

    // Verify registry picks it up with sarvamApiKey
    const registry = new ModelProviderRegistry({
      sarvamApiKey: 'test-sarvam-key',
      defaultProvider: 'sarvam',
    });

    const resolved = registry.get('sarvam');
    assert.equal(resolved.name, 'sarvam');
    assert.equal(resolved.defaultModel, 'sarvam-105b');
  });

  await t.test('2. SarvamAdapter embed() throws clear actionable error', async () => {
    const adapter = new SarvamAdapter({
      apiKey: 'test-sarvam-key',
    });

    await assert.rejects(
      () => adapter.embed('Sample text to embed'),
      /Sarvam AI text embedding should be configured via dedicated embedding models/
    );
  });

  await t.test('3. SarvamVoiceProvider exports valid STT and TTS engines', () => {
    const sarvamVoice = new SarvamVoiceProvider({
      apiKey: 'test-sarvam-key',
    });

    assert.equal(sarvamVoice.id, 'sarvam');
    assert.ok(sarvamVoice.stt instanceof SarvamSttProvider);
    assert.ok(sarvamVoice.tts instanceof SarvamTtsProvider);

    assert.equal(sarvamVoice.stt.id, 'sarvam-stt');
    assert.equal(sarvamVoice.tts.id, 'sarvam-tts');
  });

  await t.test('4. SarvamTtsProvider uses Indian female voice default and decodes base64 audio', async () => {
    const tts = new SarvamTtsProvider({
      apiKey: '', // Offline fallback mode for unit test
    });

    // Test synthesis with default female speaker
    const result = await tts.synthesize('Namaste, MAAYA online.');
    assert.equal(result.format, 'wav');
    assert.equal(result.voiceName, 'simran_en_customer');
    assert.ok(result.audio.length > 0);

    // Test streaming synthesis
    const chunks = [];
    for await (const chunk of tts.synthesizeStream('First sentence. Second sentence!')) {
      chunks.push(chunk);
    }
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].sentenceIndex, 0);
    assert.equal(chunks[1].sentenceIndex, 1);
  });

  await t.test('5. SarvamSttProvider handles audio buffers with Saaras v4 fallback', async () => {
    const stt = new SarvamSttProvider({
      apiKey: '', // Offline fallback
    });

    const dummyAudio = Buffer.from('RIFF....WAVEfmt ');
    const result = await stt.transcribe(dummyAudio, { language: 'hi-IN' });

    assert.ok(result.text.includes('Audio received'));
    assert.equal(result.language, 'hi-IN');
  });

  await t.test('6. SarvamVoiceProvider integrates smoothly into VoiceSessionAdapter and Core runtime', async () => {
    const core = new MaayaCore({
      defaultMode: 'work',
    });

    const sarvamProvider = new SarvamVoiceProvider({
      apiKey: 'test-key',
    });

    const adapter = new VoiceSessionAdapter({
      core,
      provider: sarvamProvider,
      initialMode: 'work',
    });

    assert.equal(adapter.getMode(), 'work');
    assert.equal(adapter.getStatus(), 'idle');

    // Test spoken mode switching with Sarvam provider
    const modeSwitchResponse = await adapter.handleUtterance('switch to study mode');
    assert.ok(modeSwitchResponse.includes('study mode'));
    assert.equal(adapter.getMode(), 'study');
  });
});
