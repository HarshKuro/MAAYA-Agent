/**
 * Audio Playback Controller with Live Interruption Handling (Phase 10)
 *
 * Coordinates sentence queueing, streaming TTS playback, and instantaneous
 * cancellation when interruption or user speech is detected.
 */

import { EventEmitter } from 'node:events';
import type { TextToSpeech, TtsOptions } from './types.js';

export interface PlaybackSentence {
  id: string;
  text: string;
  index: number;
}

export class AudioPlaybackController extends EventEmitter {
  private tts: TextToSpeech;
  private queue: PlaybackSentence[] = [];
  private isPlaying = false;
  private isInterrupted = false;
  private currentSentence?: PlaybackSentence;
  private playedSentences: string[] = [];

  constructor(tts: TextToSpeech) {
    super();
    this.tts = tts;
  }

  public setTts(tts: TextToSpeech): void {
    this.tts = tts;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getCurrentSentence(): PlaybackSentence | undefined {
    return this.currentSentence;
  }

  public getPlayedSentences(): string[] {
    return [...this.playedSentences];
  }

  /**
   * Enqueues a new sentence for playback. Starts queue processing if idle.
   */
  public enqueue(text: string, index = 0, options?: TtsOptions): void {
    if (this.isInterrupted) return;

    this.queue.push({
      id: `sent_${Date.now()}_${index}`,
      text,
      index,
    });

    if (!this.isPlaying) {
      void this.processQueue(options);
    }
  }

  /**
   * Immediately stops active speech playback and flushes pending queue.
   */
  public interrupt(reason = 'user_speech'): { cutOffSentence?: string; timestamp: number } {
    const cutOff = this.currentSentence?.text;
    const timestamp = Date.now();

    this.isInterrupted = true;
    this.queue = [];

    if (this.tts.stop) {
      try {
        this.tts.stop();
      } catch {
        // Safe ignore
      }
    }

    this.isPlaying = false;
    this.currentSentence = undefined;

    this.emit('interrupted', {
      reason,
      cutOffSentence: cutOff,
      timestamp,
    });

    return { cutOffSentence: cutOff, timestamp };
  }

  /**
   * Resets interrupted state for new turns.
   */
  public reset(): void {
    this.isInterrupted = false;
    this.queue = [];
    this.isPlaying = false;
    this.currentSentence = undefined;
    this.playedSentences = [];
  }

  /**
   * Awaits all currently queued and playing sentences to finish playing.
   */
  public async waitForCompletion(): Promise<void> {
    if (!this.isPlaying && this.queue.length === 0) {
      return;
    }
    return new Promise((resolve) => {
      const finish = () => {
        this.off('playback_end', finish);
        this.off('interrupted', finish);
        resolve();
      };
      this.once('playback_end', finish);
      this.once('interrupted', finish);
    });
  }

  private async processQueue(options?: TtsOptions): Promise<void> {
    if (this.isPlaying || this.queue.length === 0 || this.isInterrupted) {
      return;
    }

    this.isPlaying = true;
    this.emit('playback_start');

    while (this.queue.length > 0 && !this.isInterrupted) {
      const item = this.queue.shift();
      if (!item) break;

      this.currentSentence = item;
      this.emit('sentence_start', item);

      try {
        if (this.tts.speak) {
          await this.tts.speak(item.text, options);
        } else {
          await this.tts.synthesize(item.text, options);
        }
        this.playedSentences.push(item.text);
        this.emit('sentence_end', item);
      } catch (err: any) {
        if (this.isInterrupted) {
          break;
        }
        this.emit('playback_error', { item, error: err.message });
      } finally {
        this.currentSentence = undefined;
      }
    }

    this.isPlaying = false;
    this.emit('playback_end', { playedCount: this.playedSentences.length });
  }
}
