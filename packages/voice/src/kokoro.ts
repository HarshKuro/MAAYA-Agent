/**
 * Kokoro-82M Local Neural Text-to-Speech Provider (Phase 10 / Local Voice)
 *
 * Runs locally via Docker with NVIDIA GPU acceleration (RTX 3050).
 * Implements OpenAI-compatible /v1/audio/speech endpoint with sub-second latency.
 */

import type { Mode } from '@maaya/core';
import type {
  TextToSpeech,
  TtsOptions,
  TtsResult,
  TtsStreamChunk,
} from './types.js';
import { SentenceStreamingChunker } from './chunker.js';
import { NativeAudioPlayer } from './player.js';

export interface KokoroVoiceConfig {
  baseUrl?: string;
  defaultVoice?: string;
  defaultSpeed?: number;
  timeoutMs?: number;
}

export class KokoroTtsProvider implements TextToSpeech {
  public id = 'kokoro-tts';
  public name = 'Kokoro-82M Text-to-Speech (Local GPU)';
  private baseUrl: string;
  private defaultVoice: string;
  private defaultSpeed: number;
  private timeoutMs: number;
  private stopped = false;
  private isSpeaking = false;
  private player = new NativeAudioPlayer();

  constructor(config: KokoroVoiceConfig = {}) {
    this.baseUrl = (
      config.baseUrl ||
      process.env.LOCAL_TTS_URL ||
      process.env.KOKORO_URL ||
      'http://127.0.0.1:8880/v1/audio/speech'
    ).replace(/\/+$/, '');
    // Standard Kokoro voices: af_bella (female default), af_sarah, am_adam (male), etc.
    this.defaultVoice = config.defaultVoice || process.env.KOKORO_VOICE || 'af_bella';
    this.defaultSpeed = config.defaultSpeed || 1.0;
    this.timeoutMs = config.timeoutMs || 8000;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getDefaultVoice(): string {
    return this.defaultVoice;
  }

  public async synthesize(text: string, options?: TtsOptions): Promise<TtsResult> {
    const startTime = Date.now();
    const cleanedText = SentenceStreamingChunker.cleanForSpeech(text);
    if (!cleanedText) {
      return {
        audio: Buffer.alloc(0),
        format: 'wav',
        durationMs: 0,
        voiceName: this.defaultVoice,
      };
    }

    const voice = options?.voice || this.getVoiceForMode(options?.mode, options?.gender);
    const modeSpeed = options?.mode === 'work' ? 1.05 : (options?.mode === 'study' ? 0.98 : 1.0);
    const speed = options?.rate || modeSpeed || this.defaultSpeed;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'kokoro',
          input: cleanedText,
          voice,
          response_format: 'wav',
          speed,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Kokoro TTS HTTP ${res.status}: ${errText}`);
      }

      const arrayBuf = await res.arrayBuffer();
      const audio = Buffer.from(arrayBuf);

      return {
        audio,
        format: 'wav',
        durationMs: Date.now() - startTime,
        voiceName: voice,
      };
    } catch (err: any) {
      if (process.env.DEBUG_VOICE || process.env.NODE_ENV !== 'production') {
        console.warn(`⚠️ [Kokoro TTS Offline]: Cannot reach local server at ${this.baseUrl}.\n   To start GPU voice models: docker compose --profile local-voice up -d`);
      }
      const dummy = Buffer.from(`KOKORO_TTS_FALLBACK:${cleanedText}`, 'utf-8');
      return {
        audio: dummy,
        format: 'wav',
        durationMs: Date.now() - startTime,
        voiceName: voice,
      };
    }
  }

  public async *synthesizeStream(
    textStream: AsyncIterable<string> | string,
    options?: TtsOptions
  ): AsyncIterable<TtsStreamChunk> {
    this.stopped = false;

    const stream = typeof textStream === 'string'
      ? (async function* () { yield textStream; })()
      : textStream;

    let sentenceIndex = 0;
    const sentences = SentenceStreamingChunker.streamSentences(stream);

    for await (const sentence of sentences) {
      if (this.stopped) break;

      const result = await this.synthesize(sentence, options);
      yield {
        audioChunk: result.audio,
        format: result.format,
        sentenceIndex: sentenceIndex++,
        isFinal: false,
      };
    }
  }

  public async speak(
    text: string,
    options?: TtsOptions,
    onPlaybackState?: (speaking: boolean) => void
  ): Promise<void> {
    this.stopped = false;
    this.isSpeaking = true;
    onPlaybackState?.(true);

    try {
      const res = await this.synthesize(text, options);
      if (this.stopped) return;

      if (res.audio && res.audio.length > 0 && !res.audio.toString().startsWith('KOKORO_TTS_FALLBACK')) {
        await this.player.playBuffer(res.audio, 'wav');
      } else {
        console.warn('⚠️ [Kokoro TTS]: Local voice container offline. Falling back to native system voice.');
        try {
          const { NativeOsVoiceProvider } = await import('./native-os.js');
          const osProvider = new NativeOsVoiceProvider();
          await osProvider.tts.speak(text, options);
        } catch {
          const simulatedDuration = Math.min(text.length * 35, 2000);
          await new Promise(r => setTimeout(r, simulatedDuration));
        }
      }
    } finally {
      this.isSpeaking = false;
      onPlaybackState?.(false);
    }
  }

  public stop(): void {
    this.stopped = true;
    this.isSpeaking = false;
    this.player.stop();
  }

  public getVoiceForMode(mode?: Mode, gender?: string): string {
    if (!mode) {
      return this.getVoiceForGender(gender);
    }
    // Mode-specific neural voice allocation:
    // Work mode: crisp, authoritative, executive / tactical (af_sarah or bm_lewis)
    // Personal mode: warm, friendly, casual workshop / penthouse banter (af_bella or bm_george)
    // Study mode: articulate, intellectual, patient active tutor (bf_emma or am_michael)
    if (mode === 'work') {
      return gender === 'male' ? 'bm_lewis' : 'af_sarah';
    }
    if (mode === 'personal') {
      return gender === 'male' ? 'bm_george' : 'af_bella';
    }
    if (mode === 'study') {
      return gender === 'male' ? 'bm_lewis' : 'bf_emma';
    }
    return this.getVoiceForGender(gender);
  }

  public getVoiceForGender(gender?: string): string {
    if (gender === 'male') {
      return 'am_adam';
    }
    return this.defaultVoice; // 'af_bella' (female default)
  }
}

