/**
 * MAAYA Voice Subsystem Types and Contracts (Phase 10)
 */

import type { Mode } from '@maaya/core';
import type { ConfirmationRequest } from '@maaya/security';

export type AudioFormat = 'pcm16' | 'wav' | 'mp3' | 'opus';
export type TtsVoiceGender = 'female' | 'male' | 'neutral';

export interface AudioChunk {
  data: Buffer | Uint8Array;
  format: AudioFormat;
  sampleRate?: number;
  channels?: number;
  timestamp?: number;
}

export interface SttOptions {
  language?: string;
  prompt?: string;
  temperature?: number;
}

export interface SttResult {
  text: string;
  confidence?: number;
  durationMs?: number;
  language?: string;
}

export interface SttStreamChunk {
  text: string;
  isFinal: boolean;
  confidence?: number;
}

export interface SpeechToText {
  id: string;
  name: string;
  transcribe(audio: Buffer | Uint8Array | AsyncIterable<Uint8Array>, options?: SttOptions): Promise<SttResult>;
  transcribeStream?(audioStream: AsyncIterable<Uint8Array>, options?: SttOptions): AsyncIterable<SttStreamChunk>;
}

export interface TtsOptions {
  voice?: string;
  gender?: TtsVoiceGender;
  language?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  format?: AudioFormat;
  mode?: Mode;
}

export interface TtsResult {
  audio: Buffer | Uint8Array;
  format: AudioFormat;
  durationMs?: number;
  voiceName?: string;
}

export interface TtsStreamChunk {
  audioChunk: Buffer | Uint8Array;
  format: AudioFormat;
  sentenceIndex?: number;
  isFinal?: boolean;
}

export interface TextToSpeech {
  id: string;
  name: string;
  synthesize(text: string, options?: TtsOptions): Promise<TtsResult>;
  synthesizeStream?(textStream: AsyncIterable<string> | string, options?: TtsOptions): AsyncIterable<TtsStreamChunk>;
  speak?(text: string, options?: TtsOptions, onPlaybackState?: (speaking: boolean) => void): Promise<void>;
  stop?(): Promise<void> | void;
}

export interface VoiceProvider {
  id: string;
  name: string;
  stt: SpeechToText;
  tts: TextToSpeech;
}

export type VoiceSessionStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'paused';

export type VoiceEventType =
  | 'session_start'
  | 'session_stop'
  | 'listening_start'
  | 'listening_stop'
  | 'audio_input'
  | 'transcription_partial'
  | 'transcription_final'
  | 'thinking_start'
  | 'token_stream'
  | 'tts_start'
  | 'tts_sentence'
  | 'tts_end'
  | 'interrupted'
  | 'mode_switched'
  | 'note_captured'
  | 'confirmation_required'
  | 'confirmation_resolved'
  | 'briefing_generated'
  | 'correction_applied'
  | 'proactive_queued'
  | 'proactive_delivered'
  | 'error';

export interface VoiceEvent {
  type: VoiceEventType;
  timestamp: number;
  mode: Mode;
  payload?: any;
}

export type VoiceEventListener = (event: VoiceEvent) => void;

export interface VoiceConfirmationPrompt {
  request: ConfirmationRequest;
  spokenPrompt: string;
  resolve: (confirmed: boolean) => void;
}
