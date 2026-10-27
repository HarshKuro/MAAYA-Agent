/**
 * Mock Voice Provider for Deterministic Offline Testing and CI (Phase 10)
 */

import type {
  AudioChunk,
  SpeechToText,
  SttOptions,
  SttResult,
  SttStreamChunk,
  TextToSpeech,
  TtsOptions,
  TtsResult,
  TtsStreamChunk,
  VoiceProvider,
} from './types.js';

export class MockSpeechToText implements SpeechToText {
  public id = 'mock-stt';
  public name = 'Mock Speech-to-Text';
  private queuedTranscriptions: string[] = [];
  public lastTranscribedAudio?: Buffer | Uint8Array;
  public transcriptionCallCount = 0;

  public queueTranscription(text: string): void {
    this.queuedTranscriptions.push(text);
  }

  public clearQueue(): void {
    this.queuedTranscriptions = [];
  }

  public async transcribe(
    audio: Buffer | Uint8Array | AsyncIterable<Uint8Array>,
    _options?: SttOptions
  ): Promise<SttResult> {
    this.transcriptionCallCount++;
    if (audio instanceof Buffer || audio instanceof Uint8Array) {
      this.lastTranscribedAudio = audio;
    }

    const text = this.queuedTranscriptions.shift() || 'Hello MAAYA';
    return {
      text,
      confidence: 0.98,
      durationMs: 120,
      language: 'en',
    };
  }

  public async *transcribeStream(
    _audioStream: AsyncIterable<Uint8Array>,
    _options?: SttOptions
  ): AsyncIterable<SttStreamChunk> {
    const text = this.queuedTranscriptions.shift() || 'Hello MAAYA';
    const words = text.split(' ');
    for (let i = 0; i < words.length; i++) {
      yield {
        text: words.slice(0, i + 1).join(' '),
        isFinal: i === words.length - 1,
        confidence: 0.98,
      };
    }
  }
}

export class MockTextToSpeech implements TextToSpeech {
  public id = 'mock-tts';
  public name = 'Mock Text-to-Speech';
  public synthesisHistory: string[] = [];
  public spokenHistory: string[] = [];
  public isSpeaking = false;
  public stopped = false;
  public delayMs = 10;

  public async synthesize(text: string, _options?: TtsOptions): Promise<TtsResult> {
    this.synthesisHistory.push(text);
    // Create dummy PCM audio buffer (header + silence bytes)
    const audio = Buffer.from(`MOCK_AUDIO_DATA:${text}`, 'utf-8');
    return {
      audio,
      format: 'pcm16',
      durationMs: text.length * 50,
      voiceName: _options?.voice || 'mock-female-voice',
    };
  }

  public async *synthesizeStream(
    textStream: AsyncIterable<string> | string,
    _options?: TtsOptions
  ): AsyncIterable<TtsStreamChunk> {
    if (typeof textStream === 'string') {
      const audioChunk = Buffer.from(`MOCK_CHUNK:${textStream}`, 'utf-8');
      yield {
        audioChunk,
        format: 'pcm16',
        sentenceIndex: 0,
        isFinal: true,
      };
      return;
    }

    let sentenceIdx = 0;
    for await (const chunk of textStream) {
      this.synthesisHistory.push(chunk);
      yield {
        audioChunk: Buffer.from(`MOCK_CHUNK:${chunk}`, 'utf-8'),
        format: 'pcm16',
        sentenceIndex: sentenceIdx++,
        isFinal: false,
      };
    }
  }

  public async speak(
    text: string,
    _options?: TtsOptions,
    onPlaybackState?: (speaking: boolean) => void
  ): Promise<void> {
    this.stopped = false;
    this.isSpeaking = true;
    this.spokenHistory.push(text);
    onPlaybackState?.(true);

    if (this.delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.delayMs));
    }

    if (!this.stopped) {
      this.isSpeaking = false;
      onPlaybackState?.(false);
    }
  }

  public stop(): void {
    this.stopped = true;
    this.isSpeaking = false;
  }
}

export class MockVoiceProvider implements VoiceProvider {
  public id = 'mock';
  public name = 'Mock Voice Provider';
  public stt: MockSpeechToText;
  public tts: MockTextToSpeech;

  constructor() {
    this.stt = new MockSpeechToText();
    this.tts = new MockTextToSpeech();
  }
}
