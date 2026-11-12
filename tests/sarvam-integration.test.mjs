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

  await t.test('7. SarvamSttProvider normalizes language codes without throwing error', async () => {
    const stt = new SarvamSttProvider({
      apiKey: '', // Offline mode
    });

    const dummyAudio = Buffer.from('RIFF....WAVEfmt ');
    // 'en' should be accepted and normalized without throwing
    const resEn = await stt.transcribe(dummyAudio, { language: 'en' });
    assert.ok(resEn.text.includes('Audio received'));

    const resHi = await stt.transcribe(dummyAudio, { language: 'hi' });
    assert.ok(resHi.text.includes('Audio received'));
  });

  await t.test('8. VoiceSessionAdapter.processAudio handles audio buffer cleanly and handles silence/speech', async () => {
    const core = new MaayaCore({
      defaultMode: 'work',
    });

    const mockProvider = {
      id: 'mock-sarvam',
      name: 'Mock Sarvam',
      stt: {
        id: 'mock-stt',
        name: 'Mock STT',
        async transcribe(buf) {
          return { text: 'Analyze receivables for Rahul', confidence: 0.95 };
        },
      },
      tts: {
        id: 'mock-tts',
        name: 'Mock TTS',
        async synthesize(text) {
          return { audio: Buffer.from('dummy'), format: 'wav', durationMs: 100 };
        },
        async speak() {},
        stop() {},
      },
    };

    const adapter = new VoiceSessionAdapter({
      core,
      provider: mockProvider,
      initialMode: 'work',
    });

    let transcribed = false;
    adapter.onVoiceEvent((ev) => {
      if (ev.type === 'transcription_final') {
        transcribed = true;
        assert.equal(ev.payload.transcript, 'Analyze receivables for Rahul');
      }
    });

    const response = await adapter.processAudio(Buffer.from('RIFF....WAVEfmt '));
    assert.ok(transcribed, 'transcription_final event should be emitted');
    assert.ok(response.length > 0, 'response should not be empty');
  });

  await t.test('9. Sarvam TTS provides distinct voices across work, personal, and study modes', async () => {
    const tts = new SarvamTtsProvider({ apiKey: '' });

    const workSpeaker = tts.getSpeakerForMode('work');
    const personalSpeaker = tts.getSpeakerForMode('personal');
    const studySpeaker = tts.getSpeakerForMode('study');

    assert.equal(workSpeaker, 'simran_en_customer', 'Work mode allocates professional customer voice');
    assert.equal(personalSpeaker, 'kavya', 'Personal mode allocates warm conversational voice');
    assert.equal(studySpeaker, 'ananya', 'Study mode allocates clear instructional tutor voice');

    assert.notEqual(workSpeaker, personalSpeaker, 'Work and personal speakers must differ');
    assert.notEqual(workSpeaker, studySpeaker, 'Work and study speakers must differ');
    assert.notEqual(personalSpeaker, studySpeaker, 'Personal and study speakers must differ');

    // Synthesis passes mode-specific speaker name
    const workRes = await tts.synthesize('Financial context loaded.', { mode: 'work' });
    const personalRes = await tts.synthesize('Time for a workshop break.', { mode: 'personal' });
    const studyRes = await tts.synthesize('Newtonian mechanics lecture.', { mode: 'study' });

    assert.equal(workRes.voiceName, 'simran_en_customer');
    assert.equal(personalRes.voiceName, 'kavya');
    assert.equal(studyRes.voiceName, 'ananya');
  });
});
