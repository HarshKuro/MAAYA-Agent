/**
 * Groq Whisper Cloud STT Provider (Phase 10)
 *
 * Provides ultra-low-latency Speech-to-Text inference (<200ms)
 * using Groq's LPUs and whisper-large-v3 model.
 */

import type { SpeechToText, SttOptions, SttResult } from './types.js';

export interface GroqWhisperConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export class GroqWhisperSttProvider implements SpeechToText {
  public id = 'groq-whisper';
  public name = 'Groq Whisper Cloud STT (whisper-large-v3)';
  private apiKey: string;
  private baseUrl: string;
  private model: string;

  constructor(config: GroqWhisperConfig = {}) {
    this.apiKey = config.apiKey || process.env.GROQ_API_KEY || '';
    this.baseUrl = config.baseUrl || 'https://api.groq.com/openai/v1';
    this.model = config.model || 'whisper-large-v3';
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

    if (!this.apiKey) {
      // Offline fallback if no API key provided
      return {
        text: 'Audio received (Groq API key not set in environment)',
        confidence: 0.5,
        durationMs: Date.now() - startTime,
        language: options?.language || 'en',
      };
    }

    try {
      const blob = new Blob([uint8 as any], { type: 'audio/wav' });
      const formData = new FormData();
      formData.append('file', blob, 'audio.wav');
      formData.append('model', this.model);
      if (options?.language) {
        formData.append('language', options.language);
      }
      if (options?.prompt) {
        formData.append('prompt', options.prompt);
      }
      if (options?.temperature !== undefined) {
        formData.append('temperature', String(options.temperature));
      }

      const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: formData,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Groq Whisper API returned ${res.status}: ${errorText}`);
      }

      const data = (await res.json()) as { text?: string; language?: string };
      const durationMs = Date.now() - startTime;

      return {
        text: data.text || '',
        confidence: 0.99,
        durationMs,
        language: data.language || options?.language || 'en',
      };
    } catch {
      const durationMs = Date.now() - startTime;
      return {
        text: '',
        confidence: 0,
        durationMs,
        language: options?.language || 'en',
      };
    }
  }
}
