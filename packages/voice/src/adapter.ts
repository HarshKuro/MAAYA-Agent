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
  VoiceEvent,
  VoiceEventListener,
  VoiceProvider,
  VoiceSessionStatus,
} from './types.js';
import { SentenceStreamingChunker } from './chunker.js';
import { AudioPlaybackController } from './playback.js';
import { VoiceActivityDetector } from './vad.js';
import { InterruptionCoordinator } from './interruption.js';

export interface VoiceSessionAdapterOptions {
  core: MaayaCore;
  provider: VoiceProvider;
  sessionId?: string;
  initialMode?: Mode;
  inboxRepository?: {
    capture(text: string, sourceMode: Mode): Promise<{ id: string; raw_text: string }>;
  };
  operationalMetricsProvider?: () => Promise<Record<string, any>> | Record<string, any>;
  confirmationTimeoutMs?: number;
}

export class VoiceSessionAdapter extends EventEmitter {
  private core: MaayaCore;
  private provider: VoiceProvider;
  private playback: AudioPlaybackController;
  private vad: VoiceActivityDetector;
  private interruptionCoordinator = new InterruptionCoordinator();
  private session: Session;
  private status: VoiceSessionStatus = 'idle';
  private inboxRepo?: VoiceSessionAdapterOptions['inboxRepository'];
  private metricsProvider?: VoiceSessionAdapterOptions['operationalMetricsProvider'];

  private pendingConfirmation?: {
    request: ConfirmationRequest;
    resolve: (granted: boolean) => void;
    timer: NodeJS.Timeout;
  };

  constructor(options: VoiceSessionAdapterOptions) {
    super();
    this.core = options.core;
    this.provider = options.provider;
    this.playback = new AudioPlaybackController(this.provider.tts);
    this.vad = new VoiceActivityDetector();
    this.inboxRepo = options.inboxRepository;
    this.metricsProvider = options.operationalMetricsProvider;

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

  public getSession(): Session {
    return this.session;
  }

  public getSessionId(): string {
    return this.session.id;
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

  public getVad(): VoiceActivityDetector {
    return this.vad;
  }

  public getInterruptionCoordinator(): InterruptionCoordinator {
    return this.interruptionCoordinator;
  }

  public setVoiceProvider(provider: VoiceProvider): void {
    this.provider = provider;
    this.playback.setTts(provider.tts);
  }

  /**
   * Primary voice message entrypoint. Accepts raw transcribed text or audio bytes.
   */
  public async handleUtterance(rawUtterance: string): Promise<string> {
    const trimmed = rawUtterance.trim();
    if (!trimmed) return '';

    // Handle pending security confirmation first if active
    if (this.pendingConfirmation) {
      return this.handleSecurityConfirmationUtterance(trimmed);
    }

    // Check for spoken mode switching commands
    const modeSwitch = this.detectSpokenModeSwitch(trimmed);
    if (modeSwitch) {
      return this.executeSpokenModeSwitch(modeSwitch);
    }

    // Check for spoken quick-capture note commands ("Maaya, note that...")
    const noteText = this.detectSpokenNoteCapture(trimmed);
    if (noteText) {
      return this.executeSpokenNoteCapture(noteText);
    }

    // If MAAYA is currently speaking and user spoke, trigger interruption
    if (this.playback.getIsPlaying()) {
      const cut = this.playback.interrupt('user_spoken_correction');
      this.interruptionCoordinator.recordInterruption(cut.cutOffSentence, 'user_spoken_correction');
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
      this.emitVoiceEvent('tts_start', { prompt: trimmed });

      // Chunk streaming tokens into sentences for immediate playback
      const sentenceStream = SentenceStreamingChunker.streamSentences(tokenStream);
      let sentenceIndex = 0;

      for await (const sentence of sentenceStream) {
        fullResponse += (fullResponse ? ' ' : '') + sentence;
        this.playback.enqueue(sentence, sentenceIndex++, {
          gender: 'female',
          rate: this.session.mode === 'work' ? 1.05 : 1.0,
        });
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
      language: 'en',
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
    return new Promise<boolean>((resolve) => {
      this.emitVoiceEvent('confirmation_required', { request });

      const spokenPrompt = `I need your confirmation before ${request.summary || request.toolName}. Do you approve?`;

      const timer = setTimeout(() => {
        if (this.pendingConfirmation) {
          this.pendingConfirmation = undefined;
          this.speakDirectly("Confirmation timed out. Action cancelled.");
          resolve(false);
        }
      }, 30000);

      this.pendingConfirmation = {
        request,
        resolve,
        timer,
      };

      void this.speakDirectly(spokenPrompt);
    });
  }

  public async speakDirectly(text: string): Promise<void> {
    this.setStatus('speaking');
    this.playback.reset();
    this.playback.enqueue(text, 0, { gender: 'female' });
  }

  public stopSpeaking(): void {
    this.playback.interrupt('manual_stop');
    this.setStatus('idle');
  }

  private detectSpokenModeSwitch(text: string): Mode | null {
    const clean = text.toLowerCase().replace(/[.,!]/g, '').trim();
    // Patterns: "switch to <mode> mode", "change to <mode>", "go to <mode> mode"
    const match = clean.match(/(?:switch|change|go|move)\s+(?:to|into)?\s*(work|personal|study)(?:\s+mode)?/i);
    if (match && match[1]) {
      const target = match[1].toLowerCase();
      if (target === 'work' || target === 'personal' || target === 'study') {
        return target as Mode;
      }
    }
    return null;
  }

  private async executeSpokenModeSwitch(targetMode: Mode): Promise<string> {
    this.core.setMode(this.session.id, targetMode);
    this.emitVoiceEvent('mode_switched', { mode: targetMode });

    const verbalResponse = `Switched to ${targetMode} mode.`;
    await this.speakDirectly(verbalResponse);
    this.setStatus('idle');
    return verbalResponse;
  }

  private detectSpokenNoteCapture(text: string): string | null {
    // Patterns: "Maaya, note that...", "Note that...", "Take a note: ...", "Capture note: ..."
    const regex = /^(?:hey\s+)?maaya[,:]?\s*(?:take\s+a\s+note|note\s+that|note|remember\s+that|capture)\s*[:,-]?\s*(.+)$/i;
    const match = text.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }

    const simpleRegex = /^(?:take\s+a\s+note|note\s+that|note:)\s*(.+)$/i;
    const simpleMatch = text.match(simpleRegex);
    if (simpleMatch && simpleMatch[1]) {
      return simpleMatch[1].trim();
    }

    return null;
  }

  private async executeSpokenNoteCapture(noteContent: string): Promise<string> {
    if (this.inboxRepo) {
      await this.inboxRepo.capture(noteContent, this.session.mode);
    }

    this.emitVoiceEvent('note_captured', {
      note: noteContent,
      mode: this.session.mode,
    });

    const verbalConfirmation = `Captured note to inbox: "${noteContent}".`;
    await this.speakDirectly(verbalConfirmation);
    this.setStatus('idle');
    return verbalConfirmation;
  }

  private handleSecurityConfirmationUtterance(text: string): string {
    if (!this.pendingConfirmation) return '';

    const lower = text.toLowerCase();
    clearTimeout(this.pendingConfirmation.timer);

    const isAffirmative = /\b(yes|yeah|yep|confirm|approve|proceed|do it|okay|sure)\b/.test(lower);
    const isNegative = /\b(no|nope|cancel|abort|stop|don't|deny)\b/.test(lower);

    const resolver = this.pendingConfirmation.resolve;
    this.pendingConfirmation = undefined;

    if (isAffirmative && !isNegative) {
      resolver(true);
      this.emitVoiceEvent('confirmation_resolved', { granted: true });
      void this.speakDirectly("Confirmed. Executing action.");
      return "Action confirmed.";
    } else {
      resolver(false);
      this.emitVoiceEvent('confirmation_resolved', { granted: false });
      void this.speakDirectly("Action cancelled.");
      return "Action cancelled.";
    }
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
