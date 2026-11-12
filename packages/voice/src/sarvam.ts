/**
 * Sarvam AI Voice Provider (Phase 10 Extension)
 *
 * Implements native Indian language and Indic-English voice synthesis and recognition:
 * - Speech-to-Text: Saaras v4 (`saaras:v4`) with code-mixing and multi-dialect support.
 * - Text-to-Speech: Bulbul v4-flash (`bulbul:v4-flash`) with natural Indian female speaker ('simran_en_customer').
 */

import type { Mode } from '@maaya/core';
import type {
  SpeechToText,
  SttOptions,
  SttResult,
  TextToSpeech,
  TtsOptions,
  TtsResult,
  TtsStreamChunk,
  VoiceProvider,
} from './types.js';
import { SentenceStreamingChunker } from './chunker.js';
import { NativeAudioPlayer } from './player.js';


export interface SarvamVoiceConfig {
  apiKey?: string;
  sttModel?: string;
  ttsModel?: string;
  defaultSpeaker?: string;
  defaultLanguageCode?: string;
  sttMode?: 'transcribe' | 'translate' | 'verbatim' | 'translit' | 'codemix';
}

export class SarvamSttProvider implements SpeechToText {
  public id = 'sarvam-stt';
  public name = 'Sarvam Saaras v4 Speech-to-Text';
  private apiKey: string;
  private model: string;
  private mode: string;
  private defaultLanguageCode: string;

  constructor(config: SarvamVoiceConfig = {}) {
    this.apiKey = config.apiKey || process.env.SARVAM_API_KEY || '';
    this.model = config.sttModel || 'saaras:v4';
    this.mode = config.sttMode || 'transcribe';
    this.defaultLanguageCode = config.defaultLanguageCode || process.env.SARVAM_STT_LANGUAGE || 'unknown';
  }

  private normalizeLanguageCode(lang?: string): string | undefined {
    if (!lang || lang === 'unknown') return undefined; // omit for auto-detect
    const lower = lang.toLowerCase();
    if (lower === 'en' || lower === 'en-us' || lower === 'en-in') return 'en-IN';
    if (lower === 'hi' || lower === 'hi-in') return 'hi-IN';
    if (lower === 'bn' || lower === 'bn-in') return 'bn-IN';
    if (lower === 'ta' || lower === 'ta-in') return 'ta-IN';
    if (lower === 'te' || lower === 'te-in') return 'te-IN';
    if (lower === 'mr' || lower === 'mr-in') return 'mr-IN';
    if (lower === 'gu' || lower === 'gu-in') return 'gu-IN';
    if (lower === 'pa' || lower === 'pa-in') return 'pa-IN';
    if (lower === 'kn' || lower === 'kn-in') return 'kn-IN';
    if (lower === 'ml' || lower === 'ml-in') return 'ml-IN';
    if (lower.includes('-')) return lang;
    return undefined;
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

    const apiKey = this.apiKey || process.env.SARVAM_API_KEY || '';
    if (!apiKey) {
      if (process.env.DEBUG_VOICE || process.env.NODE_ENV !== 'production') {
        console.warn('⚠️ [Sarvam STT]: SARVAM_API_KEY is not configured in .env or ~/.maaya/.env');
      }
      return {
        text: 'Audio received (SARVAM_API_KEY not configured)',
        confidence: 0.5,
        durationMs: Date.now() - startTime,
        language: options?.language || this.defaultLanguageCode,
      };
    }

    try {
      const blob = new Blob([uint8 as any], { type: 'audio/wav' });
      const formData = new FormData();
      formData.append('file', blob, 'audio.wav');
      formData.append('model', this.model);
      formData.append('mode', this.mode);

      const normalizedLang = this.normalizeLanguageCode(options?.language || this.defaultLanguageCode);
      if (normalizedLang) {
        formData.append('language_code', normalizedLang);
      }

      const res = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey,
        },
        body: formData,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Sarvam STT returned ${res.status}: ${errorText}`);
      }

      const data = (await res.json()) as { transcript?: string; language_code?: string };
      const durationMs = Date.now() - startTime;

      return {
        text: data.transcript || '',
        confidence: 0.98,
        durationMs,
        language: data.language_code || options?.language || this.defaultLanguageCode,
      };
    } catch (err: any) {
      if (process.env.DEBUG_VOICE || process.env.NODE_ENV !== 'production') {
        console.error('[Sarvam STT Error]:', err?.message || err);
      }
      return {
        text: '',
        confidence: 0,
        durationMs: Date.now() - startTime,
        language: options?.language || this.defaultLanguageCode,
      };
    }
  }
}

export class SarvamTtsProvider implements TextToSpeech {
  public id = 'sarvam-tts';
  public name = 'Sarvam Bulbul v4-flash Text-to-Speech';
  private apiKey: string;
  private model: string;
  private defaultSpeaker: string;
  private defaultLanguageCode: string;
  private stopped = false;
  private isSpeaking = false;
  private player = new NativeAudioPlayer();

  constructor(config: SarvamVoiceConfig = {}) {
    this.apiKey = config.apiKey || process.env.SARVAM_API_KEY || '';
    this.model = config.ttsModel || 'bulbul:v4-flash';
    // Default to natural female Indian English voice
    this.defaultSpeaker = config.defaultSpeaker || 'simran_en_customer';
    this.defaultLanguageCode = config.defaultLanguageCode || 'en-IN';
  }

  public async synthesize(text: string, options?: TtsOptions): Promise<TtsResult> {
    const startTime = Date.now();
    const cleanedText = SentenceStreamingChunker.cleanForSpeech(text);
    const speaker = options?.voice || this.getSpeakerForMode(options?.mode, options?.gender);
    const languageCode = options?.language || this.defaultLanguageCode;

    const apiKey = this.apiKey || process.env.SARVAM_API_KEY || '';
    if (!apiKey) {
      if (process.env.DEBUG_VOICE || process.env.NODE_ENV !== 'production') {
        console.warn('⚠️ [Sarvam TTS]: SARVAM_API_KEY is not configured in .env or ~/.maaya/.env');
      }
      const dummy = Buffer.from(`SARVAM_TTS_AUDIO:${cleanedText}`, 'utf-8');
      return {
        audio: dummy,
        format: 'wav',
        durationMs: cleanedText.length * 40,
        voiceName: speaker,
      };
    }

    try {
      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey,
        },
        body: JSON.stringify({
          inputs: [cleanedText],
          target_language_code: languageCode,
          model: this.model,
          speaker,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Sarvam TTS returned ${res.status}: ${errorText}`);
      }

      const data = (await res.json()) as { audios?: string[] };
      const rawB64 = (data.audios || []).join('');
      const audio = Buffer.from(rawB64, 'base64');

      return {
        audio,
        format: 'wav',
        durationMs: Date.now() - startTime,
        voiceName: speaker,
      };
    } catch (err: any) {
      if (process.env.DEBUG_VOICE) {
        console.warn('[SarvamTts] Synthesis error:', err.message);
      }
      const dummy = Buffer.from(`SARVAM_TTS_FALLBACK:${cleanedText}`, 'utf-8');
      return {
        audio: dummy,
        format: 'wav',
        durationMs: Date.now() - startTime,
        voiceName: speaker,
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

      const key = this.apiKey || process.env.SARVAM_API_KEY || '';
      if (key && res.audio && res.audio.length > 0 && !res.audio.toString('utf-8', 0, 16).startsWith('SARVAM_TTS_')) {
        await this.player.playBuffer(res.audio, 'wav');
      } else {
        if (!key) {
          console.warn('⚠️ [Sarvam TTS]: SARVAM_API_KEY is missing. Falling back to native system voice.');
        } else {
          console.warn('⚠️ [Sarvam TTS]: Synthesis returned fallback. Falling back to native system voice.');
        }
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

  public getSpeakerForMode(mode?: Mode, gender?: string): string {
    if (!mode) {
      return this.getSpeakerForGender(gender);
    }
    // Mode-specific Sarvam speakers:
    // Work mode: crisp, professional executive (simran_en_customer / aditya)
    // Personal mode: warm, friendly conversational (kavya / aravind)
    // Study mode: patient, clear active tutor (ananya / rohit)
    if (mode === 'work') {
      return gender === 'male' ? 'aditya' : 'simran_en_customer';
    }
    if (mode === 'personal') {
      return gender === 'male' ? 'aravind' : 'kavya';
    }
    if (mode === 'study') {
      return gender === 'male' ? 'rohit' : 'ananya';
    }
    return this.getSpeakerForGender(gender);
  }

  public getSpeakerForGender(gender?: string): string {
    if (gender === 'male') {
      return 'aditya';
    }
    return this.defaultSpeaker; // 'simran_en_customer' (female)
  }
}

export class SarvamVoiceProvider implements VoiceProvider {
  public id = 'sarvam';
  public name = 'Sarvam AI (Saaras v4 STT & Bulbul v4-flash TTS)';
  public stt: SpeechToText;
  public tts: TextToSpeech;

  constructor(config: SarvamVoiceConfig = {}) {
    this.stt = new SarvamSttProvider(config);
    this.tts = new SarvamTtsProvider(config);
  }
}
