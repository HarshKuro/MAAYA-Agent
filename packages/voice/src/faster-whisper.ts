/**
 * faster-whisper Local Speech-to-Text Provider (Phase 10 / Local Voice)
 *
 * Runs locally via Docker with NVIDIA GPU acceleration (CTranslate2 on RTX 3050).
 * Implements OpenAI-compatible /v1/audio/transcriptions endpoint with sub-second latency.
 */

import type {
  SpeechToText,
  SttOptions,
  SttResult,
} from './types.js';

export interface FasterWhisperConfig {
  baseUrl?: string;
  model?: string;
  defaultLanguage?: string;
  timeoutMs?: number;
}

export class FasterWhisperSttProvider implements SpeechToText {
  public id = 'faster-whisper-stt';
  public name = 'faster-whisper Speech-to-Text (Local GPU)';
  private baseUrl: string;
  private model: string;
  private defaultLanguage: string;
  private timeoutMs: number;

  constructor(config: FasterWhisperConfig = {}) {
    this.baseUrl = (
      config.baseUrl ||
      process.env.LOCAL_STT_URL ||
      process.env.WHISPER_URL ||
      'http://127.0.0.1:8881/v1/audio/transcriptions'
    ).replace(/\/+$/, '');
    this.model = config.model || process.env.WHISPER_MODEL || 'Systran/faster-whisper-base.en';
    this.defaultLanguage = config.defaultLanguage || 'en';
    this.timeoutMs = config.timeoutMs || 10000;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getModel(): string {
    return this.model;
  }

  public async transcribe(
    audio: Buffer | Uint8Array | AsyncIterable<Uint8Array>,
    options?: SttOptions
  ): Promise<SttResult> {
    const startTime = Date.now();

    let uint8: Uint8Array;
    if (audio instanceof Buffer) {
      uint8 = new Uint8Array(audio);
    } else if (audio instanceof Uint8Array) {
      uint8 = audio;
    } else {
      const chunks: Uint8Array[] = [];
      for await (const chunk of audio) {
        chunks.push(chunk);
      }
      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      uint8 = merged;
    }

    try {
      const blob = new Blob([uint8 as any], { type: 'audio/wav' });
      const formData = new FormData();
      formData.append('file', blob, 'audio.wav');
      formData.append('model', this.model);
      formData.append('response_format', 'json');

      const lang = options?.language || this.defaultLanguage;
      if (lang && lang !== 'unknown') {
        const cleanLang = lang.split('-')[0].toLowerCase();
        formData.append('language', cleanLang);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(this.baseUrl, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`faster-whisper STT HTTP ${res.status}: ${errorText}`);
      }

      const data = (await res.json()) as { text?: string; language?: string };
      const durationMs = Date.now() - startTime;

      return {
        text: data.text?.trim() || '',
        confidence: 0.98,
        durationMs,
        language: data.language || lang,
      };
    } catch (err: any) {
      if (process.env.DEBUG_VOICE || process.env.NODE_ENV !== 'production') {
        console.warn(`⚠️ [faster-whisper STT Offline]: Cannot reach local server at ${this.baseUrl}.\n   To start GPU voice models: docker compose --profile local-voice up -d`);
      }
      const sarvamKey = process.env.SARVAM_API_KEY;
      if (sarvamKey) {
        try {
          const { SarvamSttProvider } = await import('./sarvam.js');
          const sarvamStt = new SarvamSttProvider({ apiKey: sarvamKey });
          return await sarvamStt.transcribe(uint8, options);
        } catch {
          // Ignore
        }
      }
      return {
        text: '',
        confidence: 0,
        durationMs: Date.now() - startTime,
        language: options?.language || this.defaultLanguage,
      };
    }
  }
}

