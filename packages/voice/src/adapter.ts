/**
 * Voice Session Adapter (Phase 10)
 *
 * Bridges audio STT/TTS and VAD directly with MAAYA Core runtime,
 * maintaining full session, memory, reasoning, and security continuity.
 */

import { EventEmitter } from 'node:events';
import type { MaayaCore, Mode, Session } from '@maaya/core';
import type { ConfirmationRequest } from '@maaya/security';
import type {
  TtsOptions,
  VoiceEvent,
  VoiceEventListener,
  VoiceProvider,
  VoiceSessionStatus,
} from './types.js';
import { SentenceStreamingChunker } from './chunker.js';
import { AudioPlaybackController } from './playback.js';
import { VoiceActivityDetector } from './vad.js';
import { InterruptionCoordinator } from './interruption.js';
import { SpokenModeHandler } from './mode-switcher.js';
import { SpokenNoteExtractor } from './note-capture.js';
import { VoiceConfirmationManager } from './confirmation.js';
import { VoiceBriefingSynthesizer, type VoiceBriefingData } from './briefing.js';
import { SpokenCorrectionHandler } from './corrections.js';
import type { CommitmentRepository } from '@maaya/business';

export interface VoiceSessionAdapterOptions {
  core: MaayaCore;
  provider: VoiceProvider;
  sessionId?: string;
  initialMode?: Mode;
  inboxRepository?: {
    capture(input: { rawText: string; activeMode?: Mode | string; source?: string }): Promise<any>;
  };
  operationalMetricsProvider?: () => Promise<Record<string, any>> | Record<string, any>;
  briefingDataProvider?: () => Promise<VoiceBriefingData> | VoiceBriefingData;
  commitmentRepository?: CommitmentRepository;
  spokenCorrectionHandler?: SpokenCorrectionHandler;
  confirmationTimeoutMs?: number;
}

export class VoiceSessionAdapter extends EventEmitter {
  private core: MaayaCore;
  private provider: VoiceProvider;
  private playback: AudioPlaybackController;
  private vad: VoiceActivityDetector;
  private interruptionCoordinator = new InterruptionCoordinator();
  private confirmationManager = new VoiceConfirmationManager();
  private session: Session;
  private status: VoiceSessionStatus = 'idle';
  private inboxRepo?: VoiceSessionAdapterOptions['inboxRepository'];
  private metricsProvider?: VoiceSessionAdapterOptions['operationalMetricsProvider'];
  private briefingDataProvider?: VoiceSessionAdapterOptions['briefingDataProvider'];
  private correctionHandler: SpokenCorrectionHandler;
  private proactiveAlertQueue: string[] = [];

  constructor(options: VoiceSessionAdapterOptions) {
    super();
    this.core = options.core;
    this.provider = options.provider;
    this.playback = new AudioPlaybackController(this.provider.tts);
    this.vad = new VoiceActivityDetector();
    this.inboxRepo = options.inboxRepository;
    this.metricsProvider = options.operationalMetricsProvider;
    this.briefingDataProvider = options.briefingDataProvider;
    this.correctionHandler =
      options.spokenCorrectionHandler ||
      new SpokenCorrectionHandler({ commitmentRepo: options.commitmentRepository });

    // Reuse existing session or create a new session in Core
    if (options.sessionId) {
      const existing = this.core.getSession(options.sessionId);
      this.session = existing || this.core.createSession(options.initialMode || 'work', options.sessionId);
    } else {
      this.session = this.core.createSession(options.initialMode || 'work');
    }

    // Forward playback interruption and record in coordinator
    this.playback.on('interrupted', (payload) => {
      this.interruptionCoordinator.recordInterruption(payload?.cutOffSentence, payload?.reason);
      this.emitVoiceEvent('interrupted', payload);
    });
  }

  public getCorrectionHandler(): SpokenCorrectionHandler {
    return this.correctionHandler;
  }

  public getSession(): Session {
    return this.session;
  }

  public getSessionId(): string {
    return this.session.id;
  }

  /**
   * Queues a proactive intelligence alert to be spoken at the next natural conversational pause.
   * Does NOT interrupt active speech mid-turn.
   */
  public queueProactiveAlert(alertMessage: string): void {
    if (alertMessage && alertMessage.trim()) {
      this.proactiveAlertQueue.push(alertMessage.trim());
      this.emitVoiceEvent('proactive_queued', { alertMessage: alertMessage.trim() });
    }
  }

  /**
   * Returns all currently queued proactive alerts waiting for delivery.
   */
  public getQueuedProactiveAlerts(): string[] {
    return [...this.proactiveAlertQueue];
  }

  /**
   * Checks and delivers queued proactive alerts at a natural pause when the session is idle.
   */
  public async deliverQueuedAlerts(): Promise<string | null> {
    if (this.proactiveAlertQueue.length === 0) return null;
    if (this.status !== 'idle' || this.playback.getIsPlaying()) {
      // Do not interrupt active speaking turn
      return null;
    }

    const alertsToDeliver = [...this.proactiveAlertQueue];
    this.proactiveAlertQueue = [];

    const joinedSpeech = alertsToDeliver.join(' ');
    this.emitVoiceEvent('proactive_delivered', { alerts: alertsToDeliver, spokenText: joinedSpeech });
    await this.speakDirectly(joinedSpeech);
    return joinedSpeech;
  }

  public getMode(): Mode {
    return this.session.mode;
  }

  public getStatus(): VoiceSessionStatus {
    return this.status;
  }

  public getPlayback(): AudioPlaybackController {
    return this.playback;
  }

  public async waitForPlayback(): Promise<void> {
    await this.playback.waitForCompletion();
  }

  public getVad(): VoiceActivityDetector {
    return this.vad;
  }

  public getInterruptionCoordinator(): InterruptionCoordinator {
    return this.interruptionCoordinator;
  }

  public getConfirmationManager(): VoiceConfirmationManager {
    return this.confirmationManager;
  }

  public getConfirmationHandler() {
    return this.confirmationManager.createHandler((prompt) => this.speakDirectly(prompt));
  }

  public setVoiceProvider(provider: VoiceProvider): void {
    this.provider = provider;
    this.playback.setTts(provider.tts);
  }

  public setBriefingDataProvider(provider: VoiceSessionAdapterOptions['briefingDataProvider']): void {
    this.briefingDataProvider = provider;
  }

  /**
   * Primary voice message entrypoint. Accepts raw transcribed text or audio bytes.
   */
  public async handleUtterance(rawUtterance: string): Promise<string> {
    const trimmed = rawUtterance.trim();
    if (!trimmed) return '';

    // Handle pending security confirmation first if active
    if (this.confirmationManager.isPending()) {
      const res = this.confirmationManager.processUtterance(trimmed);
      if (res.handled) {
        if (res.verbalResponse) {
          await this.speakDirectly(res.verbalResponse);
        }
        this.emitVoiceEvent('confirmation_resolved', { granted: res.approved });
        const responseText = res.verbalResponse || (res.approved ? 'Action confirmed.' : 'Action cancelled.');
        await this.recordTurn(trimmed, responseText, false);
        return responseText;
      }
    }

    // Check for spoken mode switching commands
    const modeSwitch = this.detectSpokenModeSwitch(trimmed);
    if (modeSwitch) {
      return this.executeSpokenModeSwitch(modeSwitch, trimmed);
    }

    // Check for spoken quick-capture note commands ("Maaya, note that...")
    const noteText = this.detectSpokenNoteCapture(trimmed);
    if (noteText) {
      return this.executeSpokenNoteCapture(noteText, trimmed);
    }

    // Check for spoken daily briefing request ("what should I focus on today")
    if (VoiceBriefingSynthesizer.isBriefingRequest(trimmed)) {
      return this.executeSpokenBriefing(trimmed);
    }

    // If MAAYA is currently speaking and user spoke, trigger interruption
    let interruptedSentence: string | undefined;
    if (this.playback.getIsPlaying()) {
      const cut = this.playback.interrupt('user_spoken_correction');
      interruptedSentence = cut.cutOffSentence;
      this.interruptionCoordinator.recordInterruption(cut.cutOffSentence, 'user_spoken_correction');
    }

    // Check for conversational corrections updating commitments or memory
    const correctionIntent = this.correctionHandler.detectCorrection(trimmed, {
      inFlightSentence: interruptedSentence || this.interruptionCoordinator.getLastInterrupted()?.cutOffSentence,
    });
    if (correctionIntent) {
      const result = await this.correctionHandler.applyCorrection(correctionIntent);
      if (result.applied) {
        this.emitVoiceEvent('correction_applied', { intent: correctionIntent, result });
        await this.speakDirectly(result.spokenResponse);
        await this.recordTurn(trimmed, result.spokenResponse, true);
        return result.spokenResponse;
      }
    }

    const enriched = this.interruptionCoordinator.enrichUtterance(trimmed);
    const effectiveInput = enriched.effectiveInput;

    this.setStatus('thinking');
    this.emitVoiceEvent('thinking_start', { utterance: effectiveInput, rawUtterance: trimmed });

    try {
      const metrics = this.metricsProvider ? await this.metricsProvider() : undefined;
      let fullResponse = '';

      // Stream response from Core pipeline
      const tokenStream = this.core.handleMessageStream(
        effectiveInput,
        this.session.id,
        this.session.mode,
        metrics
      );

      this.setStatus('speaking');
      this.playback.reset();
      this.emitVoiceEvent('tts_start', { prompt: trimmed });

      // Chunk streaming tokens into sentences for immediate playback
      const sentenceStream = SentenceStreamingChunker.streamSentences(tokenStream);
      let sentenceIndex = 0;

      for await (const sentence of sentenceStream) {
        fullResponse += (fullResponse ? ' ' : '') + sentence;
        this.playback.enqueue(sentence, sentenceIndex++, this.getTtsOptionsForMode());
      }

      this.setStatus('idle');
      this.emitVoiceEvent('tts_end', { fullResponse });
      return fullResponse;
    } catch (err: any) {
      this.setStatus('idle');
      const errorMsg = `Voice pipeline error: ${err.message}`;
      this.emitVoiceEvent('error', { error: errorMsg });
      await this.speakDirectly("I encountered an error processing that request.");
      return errorMsg;
    }
  }

  /**
   * Ingests audio buffer from microphone/file, transcribes via STT, and executes.
   */
  public async processAudio(audioBuffer: Buffer | Uint8Array): Promise<string> {
    this.setStatus('transcribing');
    this.emitVoiceEvent('transcription_partial', { bufferSize: audioBuffer.length });

    const sttResult = await this.provider.stt.transcribe(audioBuffer, {
      language: process.env.SARVAM_STT_LANGUAGE || 'unknown',
    });

    const transcript = sttResult.text.trim();
    this.emitVoiceEvent('transcription_final', {
      transcript,
      confidence: sttResult.confidence,
      durationMs: sttResult.durationMs,
    });

    if (!transcript) {
      this.setStatus('idle');
      return '';
    }

    return this.handleUtterance(transcript);
  }

  /**
   * Spoken confirmation handler hook for Phase 7 security permission checks.
   */
  public requestConfirmation(request: ConfirmationRequest): Promise<boolean> {
    this.emitVoiceEvent('confirmation_required', { request });
    const handler = this.confirmationManager.createHandler((prompt) => this.speakDirectly(prompt));
    return handler(request);
  }

  public getTtsOptionsForMode(mode: Mode = this.session.mode): TtsOptions {
    const isWork = mode === 'work';
    const isStudy = mode === 'study';
    return {
      mode,
      gender: 'female',
      rate: isWork ? 1.05 : (isStudy ? 0.98 : 1.0),
    };
  }

  public async speakDirectly(text: string, options?: TtsOptions): Promise<void> {
    const cleaned = SentenceStreamingChunker.cleanForSpeech(text);
    this.setStatus('speaking');
    this.playback.reset();
    const ttsOptions = { ...this.getTtsOptionsForMode(), ...(options || {}) };
    this.playback.enqueue(cleaned, 0, ttsOptions);
  }

  public stopSpeaking(): void {
    this.playback.interrupt('manual_stop');
    this.setStatus('idle');
  }

  private async recordTurn(
    userText: string,
    assistantText: string,
    extractMemory = false
  ): Promise<void> {
    try {
      if (typeof (this.core as any).recordSessionTurn === 'function') {
        await (this.core as any).recordSessionTurn(
          this.session.id,
          userText,
          assistantText,
          this.session.mode,
          extractMemory
        );
      } else if ((this.core as any).sessionManager) {
        (this.core as any).sessionManager.addMessage(this.session.id, {
          role: 'user',
          content: userText,
          timestamp: new Date(),
          mode: this.session.mode,
        });
        (this.core as any).sessionManager.addMessage(this.session.id, {
          role: 'assistant',
          content: assistantText,
          timestamp: new Date(),
          mode: this.session.mode,
        });
      }
    } catch (err: any) {
      console.warn(`[VoiceSessionAdapter] Failed to record turn: ${err.message}`);
    }
  }

  private detectSpokenModeSwitch(text: string): Mode | null {
    return SpokenModeHandler.parse(text);
  }

  private async executeSpokenModeSwitch(targetMode: Mode, rawUtterance?: string): Promise<string> {
    const oldMode = this.session.mode;
    this.core.setMode(this.session.id, targetMode);
    this.session = this.core.getSession(this.session.id) || this.session;
    this.emitVoiceEvent('mode_switched', { oldMode, mode: targetMode, toMode: targetMode });

    const verbalResponse = SpokenModeHandler.getConfirmation(targetMode);
    await this.speakDirectly(verbalResponse);
    await this.recordTurn(rawUtterance || `Switch to ${targetMode} mode`, verbalResponse, false);

    this.setStatus('idle');
    return verbalResponse;
  }

  private detectSpokenNoteCapture(text: string): string | null {
    return SpokenNoteExtractor.extract(text);
  }

  private async executeSpokenNoteCapture(noteContent: string, rawUtterance?: string): Promise<string> {
    let isOffline = false;
    let capturedItem: any;

    if (this.inboxRepo) {
      const res = await this.inboxRepo.capture({
        rawText: noteContent,
        activeMode: this.session.mode,
        source: 'voice',
      });
      isOffline = !!res?.isOfflineQueue;
      capturedItem = res?.item || res;
    }

    this.emitVoiceEvent('note_captured', {
      note: noteContent,
      noteText: noteContent,
      mode: this.session.mode,
      isOffline,
      item: capturedItem,
    });

    const verbalConfirmation = SpokenNoteExtractor.formatConfirmation(noteContent, isOffline);
    await this.speakDirectly(verbalConfirmation);

    const userPrompt = rawUtterance || `Maaya, note that ${noteContent}`;
    await this.recordTurn(userPrompt, verbalConfirmation, true);

    this.setStatus('idle');
    return verbalConfirmation;
  }

  public async executeSpokenBriefing(rawUtterance?: string): Promise<string> {
    this.setStatus('thinking');
    let data: VoiceBriefingData;
    if (this.briefingDataProvider) {
      data = await this.briefingDataProvider();
    } else {
      data = { mode: this.session.mode };
    }

    const spokenBriefing = VoiceBriefingSynthesizer.synthesize(data);
    this.emitVoiceEvent('briefing_generated', { briefing: spokenBriefing, data });

    await this.recordTurn(rawUtterance || 'What should I focus on today?', spokenBriefing, false);

    await this.speakDirectly(spokenBriefing);
    this.setStatus('idle');
    return spokenBriefing;
  }

  public onVoiceEvent(listener: VoiceEventListener): () => void {
    this.on('voice_event', listener);
    return () => this.off('voice_event', listener);
  }

  private setStatus(status: VoiceSessionStatus): void {
    this.status = status;
    this.emit('status_change', status);
  }

  private emitVoiceEvent(type: VoiceEvent['type'], payload?: any): void {
    const event: VoiceEvent = {
      type,
      timestamp: Date.now(),
      mode: this.session.mode,
      payload,
    };
    this.emit('voice_event', event);
    this.emit(type, event);
  }
}
