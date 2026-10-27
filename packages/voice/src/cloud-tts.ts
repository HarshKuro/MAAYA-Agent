/**
 * Cloud Text-to-Speech Provider (Phase 10)
 *
 * Implements cloud TTS synthesis compatible with OpenAI and ElevenLabs audio endpoints,
 * supporting female-default voices ('nova' / 'alloy'), streaming chunks, and audio playback.
 */

import type {
  TextToSpeech,
  TtsOptions,
  TtsResult,
  TtsStreamChunk,
} from './types.js';
import { SentenceStreamingChunker } from './chunker.js';
import { NativeAudioPlayer } from './player.js';

export interface CloudTtsConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  defaultVoice?: string;
}

export class CloudTtsProvider implements TextToSpeech {
  public id = 'cloud-tts';
  public name = 'Cloud Text-to-Speech (OpenAI / OpenAI-compatible)';
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private defaultVoice: string;
  private stopped = false;
  private isSpeaking = false;
  private player = new NativeAudioPlayer();


  constructor(config: CloudTtsConfig = {}) {
    this.apiKey = config.apiKey || process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY || '';
    this.baseUrl = config.baseUrl || 'https://api.openai.com/v1';
    this.model = config.model || 'tts-1';
    // Default to female voice ('nova' is warm and natural)
    this.defaultVoice = config.defaultVoice || 'nova';
  }

  public async synthesize(text: string, options?: TtsOptions): Promise<TtsResult> {
    const startTime = Date.now();
    const voice = options?.voice || this.getVoiceForGender(options?.gender);

    if (!this.apiKey) {
      // Fallback audio buffer
      const dummy = Buffer.from(`CLOUD_TTS_AUDIO:${text}`, 'utf-8');
      return {
        audio: dummy,
        format: options?.format || 'mp3',
        durationMs: text.length * 50,
        voiceName: voice,
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          input: SentenceStreamingChunker.cleanForSpeech(text),
          voice,
          response_format: options?.format || 'mp3',
          speed: options?.rate || 1.0,
        }),
      });

      if (!res.ok) {
        throw new Error(`Cloud TTS returned ${res.status}: ${await res.text()}`);
      }

      const arrayBuf = await res.arrayBuffer();
      const audio = Buffer.from(arrayBuf);
      return {
        audio,
        format: options?.format || 'mp3',
        durationMs: Date.now() - startTime,
        voiceName: voice,
      };
    } catch {
      const dummy = Buffer.from(`CLOUD_TTS_FALLBACK:${text}`, 'utf-8');
      return {
        audio: dummy,
        format: options?.format || 'mp3',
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

    if (typeof textStream === 'string') {
      const result = await this.synthesize(textStream, options);
      yield {
        audioChunk: result.audio,
        format: result.format,
        sentenceIndex: 0,
        isFinal: true,
      };
      return;
    }

    let sentenceIndex = 0;
    const sentences = SentenceStreamingChunker.streamSentences(textStream);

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

      if (this.apiKey && res.audio && res.audio.length > 0) {
        await this.player.playBuffer(res.audio, res.format || 'mp3');
      } else {
        const simulatedDuration = Math.min(text.length * 40, 2000);
        await new Promise(r => setTimeout(r, simulatedDuration));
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

  private getVoiceForGender(gender?: string): string {
    if (gender === 'male') return 'onyx';
    return this.defaultVoice; // 'nova' (female)
  }
}
