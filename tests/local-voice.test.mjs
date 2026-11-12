import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KokoroTtsProvider,
  FasterWhisperSttProvider,
  LocalVoiceProvider,
  VoiceSessionAdapter,
} from '@maaya/voice';
import { MaayaCore } from '@maaya/core';

test('Local Voice Models (Kokoro-82M TTS & faster-whisper STT) Tests', async (t) => {
  await t.test('1. KokoroTtsProvider initializes with correct defaults and voice mapping', () => {
    const tts = new KokoroTtsProvider();

    assert.equal(tts.id, 'kokoro-tts');
    assert.equal(tts.getDefaultVoice(), 'af_bella');
    assert.ok(tts.getBaseUrl().includes('8880'));

    // Check gender-based voice mapping
    assert.equal(tts.getVoiceForGender('female'), 'af_bella');
    assert.equal(tts.getVoiceForGender('male'), 'am_adam');
    assert.equal(tts.getVoiceForGender(undefined), 'af_bella');
  });

  await t.test('2. KokoroTtsProvider synthesize handles empty and plain text with clean offline fallback', async () => {
    const tts = new KokoroTtsProvider({
      timeoutMs: 500, // Short timeout for offline unit test
    });

    // Empty text returns zero length
    const emptyRes = await tts.synthesize('');
    assert.equal(emptyRes.audio.length, 0);

    // Plain text returns valid audio (real neural audio when server is online, or clean fallback)
    const res = await tts.synthesize('Hello from Kokoro local voice.');
    assert.equal(res.format, 'wav');
    assert.equal(res.voiceName, 'af_bella');
    assert.ok(res.audio.length > 0);
    assert.ok(res.audio.length > 100 || res.audio.toString().includes('KOKORO_TTS_FALLBACK'));
  });

  await t.test('3. KokoroTtsProvider streaming yields chunked sentences', async () => {
    const tts = new KokoroTtsProvider({
      timeoutMs: 500,
    });

    const chunks = [];
    for await (const chunk of tts.synthesizeStream('First sentence. Second sentence! Third?')) {
      chunks.push(chunk);
    }

    assert.equal(chunks.length, 3);
    assert.equal(chunks[0].sentenceIndex, 0);
    assert.equal(chunks[1].sentenceIndex, 1);
    assert.equal(chunks[2].sentenceIndex, 2);
  });

  await t.test('4. FasterWhisperSttProvider initializes with correct defaults and base URL', () => {
    const stt = new FasterWhisperSttProvider();

    assert.equal(stt.id, 'faster-whisper-stt');
    assert.equal(stt.getModel(), 'Systran/faster-whisper-base.en');
    assert.ok(stt.getBaseUrl().includes('8881'));
  });

  await t.test('5. FasterWhisperSttProvider transcribe handles buffer with clean offline fallback', async () => {
    const stt = new FasterWhisperSttProvider({
      timeoutMs: 500,
    });

    const dummyAudio = Buffer.from('RIFF....WAVEfmt ');
    const res = await stt.transcribe(dummyAudio, { language: 'en-IN' });

    assert.equal(typeof res.text, 'string');
    assert.equal(res.confidence, 0);
  });

  await t.test('6. LocalVoiceProvider bundles Kokoro TTS and faster-whisper STT', () => {
    const provider = new LocalVoiceProvider();

    assert.equal(provider.id, 'local');
    assert.ok(provider.stt instanceof FasterWhisperSttProvider);
    assert.ok(provider.tts instanceof KokoroTtsProvider);
  });

  await t.test('7. LocalVoiceProvider integrates into VoiceSessionAdapter and Core runtime', async () => {
    const core = new MaayaCore({
      defaultMode: 'work',
    });

    const localProvider = new LocalVoiceProvider();
    const adapter = new VoiceSessionAdapter({
      core,
      provider: localProvider,
      initialMode: 'work',
    });

    assert.equal(adapter.getMode(), 'work');
    assert.equal(adapter.getStatus(), 'idle');

    // Test spoken mode switching
    const res = await adapter.handleUtterance('switch to personal mode');
    assert.ok(res.includes('personal mode'));
    assert.equal(adapter.getMode(), 'personal');
  });

  await t.test('8. Kokoro TTS supports distinct voices and rates for all 3 modes (Iron Man & JARVIS dynamic)', async () => {
    const tts = new KokoroTtsProvider({ timeoutMs: 500 });

    // Mode-specific voice allocation
    const workVoice = tts.getVoiceForMode('work');
    const personalVoice = tts.getVoiceForMode('personal');
    const studyVoice = tts.getVoiceForMode('study');

    assert.equal(workVoice, 'af_sarah', 'Work mode allocates crisp executive voice');
    assert.equal(personalVoice, 'af_bella', 'Personal mode allocates warm conversational voice');
    assert.equal(studyVoice, 'bf_emma', 'Study mode allocates articulate academic tutor voice');
    assert.notEqual(workVoice, personalVoice, 'Work and personal voices must be distinct');
    assert.notEqual(workVoice, studyVoice, 'Work and study voices must be distinct');
    assert.notEqual(personalVoice, studyVoice, 'Personal and study voices must be distinct');

    // Male / JARVIS voice allocation
    const workMale = tts.getVoiceForMode('work', 'male');
    const personalMale = tts.getVoiceForMode('personal', 'male');
    const studyMale = tts.getVoiceForMode('study', 'male');

    assert.equal(workMale, 'bm_lewis', 'Work male voice allocates sharp British mission control voice');
    assert.equal(personalMale, 'bm_george', 'Personal male voice allocates warm British workshop banter voice');
    assert.equal(studyMale, 'bm_lewis', 'Study male voice allocates articulate engineering voice');

    // Mode synthesis verification
    const workSynth = await tts.synthesize('Status report, sir.', { mode: 'work' });
    const personalSynth = await tts.synthesize('What is on your mind today, Tony?', { mode: 'personal' });
    const studySynth = await tts.synthesize('Let us examine quantum tunneling from first principles.', { mode: 'study' });

    assert.equal(workSynth.voiceName, 'af_sarah');
    assert.equal(personalSynth.voiceName, 'af_bella');
    assert.equal(studySynth.voiceName, 'bf_emma');
  });
});

