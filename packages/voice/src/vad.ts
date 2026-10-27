/**
 * Voice Activity Detector (VAD) and Audio Input Handler (Phase 10)
 *
 * Provides energy-based and zero-crossing speech detection,
 * speech start/end boundary demarcation, and instant interruption detection.
 */

import { EventEmitter } from 'node:events';
import type { AudioChunk } from './types.js';

export interface VadConfig {
  energyThreshold: number; // RMS threshold (default: 0.02)
  silenceThresholdMs: number; // Silence duration before utterance end (default: 600ms)
  speechMinDurationMs: number; // Minimum speech length to consider valid (default: 200ms)
  wakeWords: string[];
}

export const DEFAULT_VAD_CONFIG: VadConfig = {
  energyThreshold: 0.02,
  silenceThresholdMs: 600,
  speechMinDurationMs: 200,
  wakeWords: ['maaya', 'maya', 'hey maaya'],
};

export class VoiceActivityDetector extends EventEmitter {
  private config: VadConfig;
  private isSpeaking = false;
  private speechStartTime = 0;
  private lastSpeechTime = 0;
  private audioBuffer: Buffer[] = [];

  constructor(config: Partial<VadConfig> = {}) {
    super();
    this.config = { ...DEFAULT_VAD_CONFIG, ...config };
  }

  /**
   * Calculates Root Mean Square (RMS) energy of 16-bit PCM audio samples.
   */
  public static calculateRms(buffer: Buffer): number {
    if (buffer.length < 2) return 0;

    let sum = 0;
    const sampleCount = Math.floor(buffer.length / 2);

    for (let i = 0; i < buffer.length - 1; i += 2) {
      const sample = buffer.readInt16LE(i) / 32768.0;
      sum += sample * sample;
    }

    return Math.sqrt(sum / sampleCount);
  }

  /**
   * Calculates Zero Crossing Rate (ZCR) of 16-bit PCM audio samples.
   */
  public static calculateZcr(buffer: Buffer): number {
    if (buffer.length < 4) return 0;

    let crossings = 0;
    let prevSample = buffer.readInt16LE(0);
    const sampleCount = Math.floor(buffer.length / 2);

    for (let i = 2; i < buffer.length - 1; i += 2) {
      const sample = buffer.readInt16LE(i);
      if ((prevSample >= 0 && sample < 0) || (prevSample < 0 && sample >= 0)) {
        crossings++;
      }
      prevSample = sample;
    }

    return crossings / sampleCount;
  }

  /**
   * Ingests an incoming audio chunk and evaluates voice activity.
   */
  public processChunk(chunk: Buffer, systemIsSpeaking = false): void {
    const energy = VoiceActivityDetector.calculateRms(chunk);
    const now = Date.now();
    const isVoice = energy >= this.config.energyThreshold;

    if (isVoice) {
      this.lastSpeechTime = now;
      this.audioBuffer.push(chunk);

      if (!this.isSpeaking) {
        this.isSpeaking = true;
        this.speechStartTime = now;
        this.emit('speech_start', { energy, timestamp: now });

        if (systemIsSpeaking) {
          this.emit('speech_interruption', { energy, timestamp: now });
        }
      }
    } else if (this.isSpeaking) {
      // Still within speech buffer, keep recording silence trailing
      this.audioBuffer.push(chunk);

      const silenceDuration = now - this.lastSpeechTime;
      if (silenceDuration >= this.config.silenceThresholdMs) {
        const speechDuration = this.lastSpeechTime - this.speechStartTime;

        if (speechDuration >= this.config.speechMinDurationMs) {
          const completeAudio = Buffer.concat(this.audioBuffer);
          this.emit('speech_end', {
            audio: completeAudio,
            durationMs: speechDuration,
            timestamp: now,
          });
        }

        this.reset();
      }
    }
  }

  /**
   * Resets internal speech buffers.
   */
  public reset(): void {
    this.isSpeaking = false;
    this.speechStartTime = 0;
    this.lastSpeechTime = 0;
    this.audioBuffer = [];
  }

  /**
   * Flushes current buffer and returns any recorded speech audio.
   */
  public flush(): Buffer | null {
    if (this.audioBuffer.length === 0) return null;
    const audio = Buffer.concat(this.audioBuffer);
    this.reset();
    return audio;
  }

  /**
   * Checks if an input transcript contains the configured wake word.
   */
  public containsWakeWord(transcript: string): boolean {
    const lower = transcript.toLowerCase().trim();
    return this.config.wakeWords.some(w => lower.startsWith(w) || lower.includes(` ${w}`) || lower === w);
  }

  /**
   * Strips the wake word prefix from the user utterance.
   */
  public stripWakeWord(transcript: string): string {
    let cleaned = transcript.trim();
    for (const w of this.config.wakeWords) {
      const regex = new RegExp(`^${w}[,\\s!\\.:]*`, 'i');
      cleaned = cleaned.replace(regex, '').trim();
    }
    return cleaned;
  }
}
