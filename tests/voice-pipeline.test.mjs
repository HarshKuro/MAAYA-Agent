import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VoiceStateMachine,
  PushToTalkController,
  normalizeSttLanguage,
  buildPlannerLanguageHint,
  EarlyUtteranceEvaluator,
  WhisperLocalSttProvider,
  assertLiteralLoopbackUrl,
  computeBufferSha256,
  VoiceEchoGuard,
} from '../packages/voice/dist/index.js';

describe('@maaya/voice — State Machine, Push-to-Talk, Languages, Local Whisper & Echo Guard', () => {
  it('1. VoiceStateMachine transitions cleanly and aborts active turn on interruption', () => {
    const sm = new VoiceStateMachine();
    assert.equal(sm.state, 'idle');
    const ac = sm.beginTurnAbortController();
    sm.transition('listening');
    sm.transition('thinking');
    sm.transition('speaking');
    assert.equal(sm.state, 'speaking');
    sm.cancelActive('user_barge_in');
    assert.equal(ac.signal.aborted, true);
    assert.equal(sm.state, 'idle');
  });

  it('2. PushToTalkController opens mic only while held and handles errors cleanly', async () => {
    let micActive = false;
    const ptt = new PushToTalkController({
      startCapture: async () => {
        micActive = true;
      },
      stopCapture: async () => {
        micActive = false;
        return Buffer.from('fake-audio-bytes');
      },
    });
    assert.equal(ptt.isMicOpen(), false);
    const down = await ptt.keyDown();
    assert.equal(down.ok, true);
    assert.equal(ptt.isMicOpen(), true);
    assert.equal(micActive, true);

    const up = await ptt.keyUp();
    assert.equal(up.ok, true);
    assert.equal(ptt.isMicOpen(), false);
    assert.equal(micActive, false);

    // Denied permission error path
    const deniedPtt = new PushToTalkController({
      startCapture: async () => {
        throw new Error('Microphone permission denied');
      },
      stopCapture: async () => Buffer.alloc(0),
    });
    const d = await deniedPtt.keyDown();
    assert.equal(d.ok, false);
    assert.equal(d.error, 'permission_denied');
  });

  it('3. ISO 639-1 language selection supports Indian English, Hindi/Hinglish, and Spanish', () => {
    const hi = normalizeSttLanguage('hi');
    assert.equal(hi.bcp47, 'hi-IN');
    assert.ok(buildPlannerLanguageHint(hi).includes('keep all computer command verbs in English'));

    const enIn = normalizeSttLanguage('en-IN');
    assert.equal(enIn.name, 'Indian English');
  });

  it('4. EarlyUtteranceEvaluator triggers immediately on complete instant commands', () => {
    const ev = new EarlyUtteranceEvaluator();
    assert.equal(ev.evaluate('scroll down 3').ready, true);
    assert.equal(ev.evaluate('open the and').ready, false);
    assert.equal(ev.evaluate('find my budget spreadsheet', 1000).ready, false);
    assert.equal(ev.evaluate('find my budget spreadsheet', 1500).ready, true);
  });

  it('5. WhisperLocalSttProvider enforces literal loopback and refuses Live mode', () => {
    assert.doesNotThrow(() => assertLiteralLoopbackUrl('http://127.0.0.1:8178/v1'));
    assert.doesNotThrow(() => assertLiteralLoopbackUrl('http://[::1]:8178/v1'));
    assert.throws(() => assertLiteralLoopbackUrl('https://api.openai.com/v1'), /SecurityViolation/);
    assert.throws(() => new WhisperLocalSttProvider({ baseUrl: 'http://192.168.1.5:8178/v1' }), /SecurityViolation/);

    const local = new WhisperLocalSttProvider();
    assert.throws(() => local.assertLiveModeDisallowed(), /LocalVoicePolicy/);
    assert.equal(computeBufferSha256(Buffer.from('maaya')).length, 64);
  });

  it('6. VoiceEchoGuard filters self-echo during playback and lets distinct user barge-in through', () => {
    const guard = new VoiceEchoGuard(500);
    guard.markSpeakingStart('Opening Notepad now and preparing your daily summary');
    assert.equal(guard.isLikelySelfEcho('opening notepad now'), true);
    assert.equal(guard.isLikelySelfEcho('stop open calculator instead'), false);
    guard.markSpeakingEnd(1000);
    assert.equal(guard.isLikelySelfEcho('opening notepad now', 2000), false); // outside cooldown
  });
});
