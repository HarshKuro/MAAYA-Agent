import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../packages/memory/dist/index.js';
import { MaayaCore } from '../packages/core/dist/index.js';
import {
  VoiceRegistry,
  VoiceProviderRegistry,
  SentenceStreamingChunker,
  MockVoiceProvider,
  NativeOsVoiceProvider,
  AudioPlaybackController,
  InterruptionCoordinator,
  SpokenModeHandler,
  SpokenNoteExtractor,
  VoiceConfirmationManager,
  VoiceBriefingSynthesizer,
  SpokenCorrectionHandler,
  SessionContinuityManager,
  VoiceSessionAdapter,
  NativeAudioRecorder,
  NativeAudioPlayer,
  calculateWavMetrics,
} from '../packages/voice/dist/index.js';
import { InboxRepository } from '../packages/capture/dist/index.js';
import { CommitmentRepository } from '../packages/business/dist/index.js';
import { PermissionEngine, ToolAuditLogger } from '../packages/security/dist/index.js';

test('Phase 10 — Voice Subsystem & Interactive Companion Tests', async (t) => {
  const pool = getPool();
  const mockProvider = new MockVoiceProvider();
  const mockModelProvider = {
    name: 'mock',
    async chat(messages) {
      return { content: 'Understood. I will help you with that task immediately.' };
    },
    async *chatStream(messages) {
      yield 'Understood. ';
      yield 'I will help you ';
      yield 'with that task immediately.';
    },
  };

  const core = new MaayaCore({
    modelProvider: mockModelProvider,
  });

  await t.test('1. Spoken mode switching ("switch to study mode") works and confirms aloud', async () => {
    const adapter = new VoiceSessionAdapter({
      core,
      provider: mockProvider,
      initialMode: 'work',
    });

    const switchedModes = [];
    adapter.onVoiceEvent((event) => {
      if (event.type === 'mode_switched') {
        switchedModes.push(event.payload.toMode);
      }
    });

    assert.equal(adapter.getMode(), 'work');

    // Utter spoken mode switch command
    const response = await adapter.handleUtterance('Maaya, switch to study mode please');
    assert.ok(response.includes('Switched to study mode'), 'Response confirms switch to study mode');
    assert.equal(adapter.getMode(), 'study', 'Adapter active mode updated to study');
    assert.equal(adapter.getSession().mode, 'study', 'Core session mode updated to study');

    // Switch back to work mode
    const res2 = await adapter.handleUtterance('change mode to work');
    assert.ok(res2.includes('Switched to work mode'));
    assert.equal(adapter.getMode(), 'work');
    assert.deepEqual(switchedModes, ['study', 'work'], 'Both mode switches emitted events');
  });

  await t.test('2. Voice quick capture reuses the Phase 8 inbox repository path', async () => {
    const inboxRepo = new InboxRepository(pool);
    const adapter = new VoiceSessionAdapter({
      core,
      provider: mockProvider,
      initialMode: 'work',
      inboxRepository: inboxRepo,
    });

    let noteCapturedEventFired = false;
    adapter.onVoiceEvent((event) => {
      if (event.type === 'note_captured') {
        noteCapturedEventFired = true;
        assert.equal(event.payload.note, 'Client Acme requested revision on project roadmap');
      }
    });

    const spokenCommand = 'Maaya, note that Client Acme requested revision on project roadmap';
    const verbalResponse = await adapter.handleUtterance(spokenCommand);

    assert.ok(verbalResponse.includes('note'), 'Spoken confirmation provided');
    assert.ok(verbalResponse.includes('Saved note to inbox'), 'Spoken confirmation confirms save');
    assert.ok(noteCapturedEventFired, 'note_captured event was emitted');

    // Verify directly in database via Phase 8 InboxRepository
    const recent = await inboxRepo.list({ limit: 5 });
    const match = recent.find((item) =>
      (item.rawText || item.raw_text || '').includes('Client Acme requested revision on project roadmap')
    );
    assert.ok(match, 'Captured note persisted via identical Phase 8 inbox repository');
    assert.equal(match.source, 'voice', 'Recorded with source: voice');

    // Verify turn is preserved in multi-turn session history
    const sessionHistory = adapter.getSession().history;
    assert.ok(sessionHistory.length >= 2, 'Session history records both user note command and assistant response');
    assert.ok(sessionHistory[sessionHistory.length - 2].content.includes('Client Acme requested revision'));
    assert.ok(sessionHistory[sessionHistory.length - 1].content.includes('Saved note to inbox'));
  });

  await t.test('3. Voice security hard floor: destructive voice command requires explicit confirmation', async () => {
    let confirmationAsked = false;
    let spokenWarning = '';

    const confirmationManager = new VoiceConfirmationManager();
    const handler = confirmationManager.createHandler(async (prompt) => {
      spokenWarning = prompt;
      confirmationAsked = true;
    });

    const mockRequest = {
      id: 'req_123',
      toolName: 'system_execute',
      riskLevel: 'HIGH',
      permissionClasses: ['EXECUTE'],
      activeMode: 'work',
      parameters: { command: 'rm -rf /data' },
    };

    // Trigger confirmation flow
    const pendingPromise = handler(mockRequest);

    assert.ok(confirmationAsked, 'Spoken confirmation prompt generated');
    assert.ok(spokenWarning.includes('requires explicit spoken confirmation'), 'Spoken warning explains high-risk action');
    assert.ok(spokenWarning.includes('system_execute'), 'Warns with tool name');
    assert.ok(confirmationManager.isPending(), 'Confirmation manager state is pending');

    // Voice confidence is never authorization: user rejecting refusal
    const rejectResult = confirmationManager.processUtterance('No, cancel that');
    assert.ok(rejectResult.handled, 'Utterance handled by confirmation gate');
    assert.equal(rejectResult.approved, false, 'Action rejected');

    const approved = await pendingPromise;
    assert.equal(approved, false, 'Execution refused without explicit verbal consent');
  });

  await t.test('4. Switching text-to-voice and voice-to-text preserves session state', async () => {
    const continuity = new SessionContinuityManager(core);
    const session = core.createSession('work');

    // Simulate prior text turns
    core.sessionManager.addMessage(session.id, {
      role: 'user',
      content: 'Can you summarize the project milestones?',
      timestamp: new Date(),
      mode: 'work',
    });
    core.sessionManager.addMessage(session.id, {
      role: 'assistant',
      content: 'Phase 1 through 9 are fully delivered.',
      timestamp: new Date(),
      mode: 'work',
    });

    // Seamless handoff: Text to Voice
    const { adapter, summary } = continuity.transitionTextToVoice({
      sessionId: session.id,
      provider: mockProvider,
    });

    assert.equal(summary.sessionId, session.id, 'Preserved session ID');
    assert.equal(summary.messageCount, 2, 'Preserved prior conversation exchanges');
    assert.equal(summary.mode, 'work', 'Preserved active mode');
    assert.equal(summary.lastUserMessage, 'Can you summarize the project milestones?');

    const catchupPhrase = continuity.generateCatchupPhrase(summary);
    assert.ok(catchupPhrase.includes('Resuming your work session'), 'Generates conversational catchup greeting');

    // Voice turn
    await adapter.handleUtterance('switch to personal mode');

    // Seamless handoff: Voice back to Text
    const { session: resumedSession, summary: textSummary } = continuity.transitionVoiceToText(adapter);
    assert.equal(resumedSession.id, session.id, 'Session ID identical');
    assert.equal(resumedSession.mode, 'personal', 'Voice mode switch carried back to text interface');
    assert.ok(resumedSession.history.length >= 2, 'History intact');
  });

  await t.test('5. Conversational interruption stops playback and enriches continuation', async () => {
    const playback = new AudioPlaybackController(mockProvider.tts);
    const coordinator = new InterruptionCoordinator();

    // Start playback
    playback.enqueue('We need to deliver the project proposal to Client Acme by Friday.', 0);
    assert.equal(playback.getIsPlaying(), true, 'Playback is active');

    // User interrupts
    const cut = playback.interrupt('user_spoken_interruption');
    assert.equal(playback.getIsPlaying(), false, 'Playback stopped immediately upon interruption');
    assert.ok(cut.cutOffSentence.includes('Client Acme'), 'Cut-off sentence identified');

    coordinator.recordInterruption(cut.cutOffSentence, 'user_spoken_interruption');

    // User speaks correction
    const enriched = coordinator.enrichUtterance('Wait, Acme is actually due on Monday');
    assert.ok(enriched.wasInterrupted, 'Interruption context attributed');
    assert.ok(enriched.effectiveInput.includes('[Correction to in-flight statement:'), 'Enriched with in-flight context');
    assert.ok(enriched.effectiveInput.includes('Acme is actually due on Monday'));
  });

  await t.test('6. Prioritized voice briefing → spoken correction → updated commitment loop', async () => {
    const commitmentRepo = new CommitmentRepository(pool);
    const correctionHandler = new SpokenCorrectionHandler({ commitmentRepo });

    // Seed test commitment with unique title for isolation
    const uniqueTitle = `Submit Acme Architecture ${Date.now()}`;
    const comm = await commitmentRepo.createCommitment({
      title: uniqueTitle,
      action: 'deliver proposal document',
      person: 'Acme VP',
      dueAt: new Date(Date.now() + 86400000 * 3),
      status: 'pending',
    });

    const briefingData = {
      mode: 'work',
      dateStr: 'Tuesday, Oct 27',
      criticalAlerts: [],
      topCommitments: [comm.title],
      activeProjects: ['MAAYA OS'],
      pendingReceivablesRupees: 50000,
    };

    // 1. Synthesize voice briefing
    const briefing = VoiceBriefingSynthesizer.synthesize(briefingData);
    assert.ok(briefing.includes('Good morning'), 'Contains friendly spoken greeting');
    assert.ok(briefing.includes(comm.title), 'Mentions top commitment');
    assert.ok(briefing.includes('50,000 rupees'), 'Normalizes currency to spoken rupees');

    // 2. User interrupts or speaks correction
    const correctionUtterance = `Wait, ${uniqueTitle} is actually due tomorrow`;
    const intent = correctionHandler.detectCorrection(correctionUtterance);
    assert.ok(intent, 'Detected conversational correction intent');
    assert.equal(intent.type, 'reschedule_commitment');

    // 3. Apply correction
    const result = await correctionHandler.applyCorrection(intent);
    assert.ok(result.applied, 'Correction successfully applied');
    assert.ok(result.spokenResponse.includes('rescheduled') || result.spokenResponse.includes('tomorrow'));

    // 4. Status update correction ("Mark ... as complete")
    const statusUtterance = `Actually, mark ${uniqueTitle} as complete`;
    const statusIntent = correctionHandler.detectCorrection(statusUtterance);
    assert.ok(statusIntent, 'Detected status update correction');
    assert.equal(statusIntent.type, 'status_commitment');
    assert.equal(statusIntent.newStatus, 'fulfilled');

    const statusResult = await correctionHandler.applyCorrection(statusIntent);
    assert.ok(statusResult.applied, 'Status correction applied');
    assert.ok(statusResult.spokenResponse.includes('fulfilled') || statusResult.spokenResponse.includes('Marked'));

    // Verify in database
    const refreshed = await commitmentRepo.getCommitment(comm.id);
    assert.equal(refreshed?.status, 'fulfilled', 'Database commitment marked fulfilled via voice correction loop');
  });

  await t.test('7. Sentence streaming chunker normalizes currency (₹) and strips markdown', async () => {
    async function* tokenGenerator() {
      yield 'Here is ';
      yield 'the budget summary: ';
      yield '**₹1,50,000** for development. ';
      yield 'Is this approved?';
    }

    const sentences = [];
    for await (const sentence of SentenceStreamingChunker.streamSentences(tokenGenerator())) {
      sentences.push(sentence);
    }

    assert.equal(sentences.length, 2, 'Split into 2 natural sentences');
    assert.ok(!sentences[0].includes('**'), 'Stripped markdown bold markers');
    assert.ok(sentences[0].includes('1,50,000 rupees'), 'Normalizes ₹ to spoken rupees');
    assert.equal(sentences[1], 'Is this approved?');
  });

  await t.test('8. Female-default cross-platform voice synthesis configuration', () => {
    const registry = new VoiceRegistry();
    const ttsOptions = registry.getDefaultTtsOptions();

    assert.equal(ttsOptions.gender, 'female', 'Default voice gender is female');
    assert.equal(registry.getConfig().interruptionEnabled, true, 'Interruption enabled by default');

    const nativeProvider = new NativeOsVoiceProvider();
    assert.ok(nativeProvider.tts.id.includes('native'), 'Native OS TTS provider id matches');
    assert.ok(nativeProvider.name.includes('Native OS'), 'Cross-platform native OS provider available');
  });

  await t.test('9. NativeAudioRecorder device discovery and intelligent microphone selection', () => {
    const recorder = new NativeAudioRecorder();
    assert.ok(typeof recorder.listDevices === 'function', 'listDevices function exposed');
    assert.ok(typeof recorder.getDefaultDevice === 'function', 'getDefaultDevice exposed');
    assert.ok(typeof NativeAudioRecorder.hasFFmpeg === 'function', 'hasFFmpeg utility exposed');

    // Test device switching
    recorder.setDevice('Test Buds Mic');
    assert.equal(recorder.getActiveDevice(), 'Test Buds Mic', 'Explicitly selected device overrides default');
  });

  await t.test('10. calculateWavMetrics differentiates silence from active audio signal', () => {
    // 1. Digital silence: 44-byte header + 100 zero samples
    const silentWav = Buffer.alloc(44 + 200, 0);
    const silentMetrics = calculateWavMetrics(silentWav);
    assert.equal(silentMetrics.isSilent, true, 'Zero-amplitude buffer detected as silent');
    assert.equal(silentMetrics.rms, 0, 'RMS of zeroes is 0');
    assert.equal(silentMetrics.peakPercent, 0, 'Peak percent is 0%');

    // 2. Active audio signal: sine wave or loud samples
    const activeWav = Buffer.alloc(44 + 200);
    for (let i = 44; i < activeWav.length - 1; i += 2) {
      activeWav.writeInt16LE(16000, i); // ~50% amplitude
    }
    const activeMetrics = calculateWavMetrics(activeWav);
    assert.equal(activeMetrics.isSilent, false, 'Non-zero signal is not silent');
    assert.ok(activeMetrics.rms > 1000, 'RMS reflects non-zero signal level');
    assert.ok(activeMetrics.peakPercent > 40, 'Peak percent reflects high volume');
  });

  await t.test('11. Sentence streaming chunker strips single and double stars, tables, arrows, and symbols', () => {
    // 1. Single and double stars (both paired and dangling)
    const starText = '**Monkey data banana** and *banana data monkey* with a stray ** double star and a single * star.';
    const cleanedStars = SentenceStreamingChunker.cleanForSpeech(starText);
    assert.ok(!cleanedStars.includes('*'), 'Must not contain any single or double stars');
    assert.ok(cleanedStars.includes('Monkey data banana and banana data monkey'), 'Preserved spoken words naturally');

    // 2. Markdown tables
    const tableText = '| Concept | Application |\n| :--- | :--- |\n| Neural TTS | Local voice playback |\n| Fast STT | Speech to text |';
    const cleanedTable = SentenceStreamingChunker.cleanForSpeech(tableText);
    assert.ok(!cleanedTable.includes('|'), 'Must not contain table pipe characters');
    assert.ok(!cleanedTable.includes('---'), 'Must not contain table separator bars');
    assert.ok(cleanedTable.includes('Neural TTS, Local voice playback'), 'Table row rendered as natural spoken clause');

    // 3. Arrows and signs
    const arrowText = 'Research -> Implementation => Deployment ⚠️ #1 ~complete~';
    const cleanedArrows = SentenceStreamingChunker.cleanForSpeech(arrowText);
    assert.ok(!cleanedArrows.includes('->'), 'Must not contain right arrow');
    assert.ok(!cleanedArrows.includes('=>'), 'Must not contain double arrow');
    assert.ok(!cleanedArrows.includes('⚠️'), 'Must not contain emoji sign');
    assert.ok(!cleanedArrows.includes('#'), 'Must not contain hash sign');
    assert.ok(cleanedArrows.includes('Research to Implementation to Deployment'), 'Arrows converted to natural spoken transition');
  });

  await t.test('12. VoiceSessionAdapter provides distinct TTS options across work, personal, and study modes', () => {
    const adapter = new VoiceSessionAdapter({
      core,
      provider: mockProvider,
      initialMode: 'work',
    });

    const workOpts = adapter.getTtsOptionsForMode('work');
    const personalOpts = adapter.getTtsOptionsForMode('personal');
    const studyOpts = adapter.getTtsOptionsForMode('study');

    assert.equal(workOpts.mode, 'work');
    assert.equal(workOpts.rate, 1.05, 'Work mode speaks with crisp executive pace');

    assert.equal(personalOpts.mode, 'personal');
    assert.equal(personalOpts.rate, 1.0, 'Personal mode speaks with natural conversational pace');

    assert.equal(studyOpts.mode, 'study');
    assert.equal(studyOpts.rate, 0.98, 'Study mode speaks with deliberate pedagogical cadence');

    assert.notEqual(workOpts.rate, studyOpts.rate);
    assert.notEqual(personalOpts.rate, workOpts.rate);
  });

  await closePool();
});
