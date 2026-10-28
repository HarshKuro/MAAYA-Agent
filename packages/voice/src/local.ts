/**
 * Local Voice Provider (Kokoro-82M TTS & faster-whisper STT on RTX 3050 GPU)
 */

import type { SpeechToText, TextToSpeech, VoiceProvider } from './types.js';
import { KokoroTtsProvider, KokoroVoiceConfig } from './kokoro.js';
import { FasterWhisperSttProvider, FasterWhisperConfig } from './faster-whisper.js';

export interface LocalVoiceConfig {
  tts?: KokoroVoiceConfig;
  stt?: FasterWhisperConfig;
}

export class LocalVoiceProvider implements VoiceProvider {
  public id = 'local';
  public name = 'Local Voice (Kokoro-82M TTS & faster-whisper STT on RTX 3050 GPU)';
  public stt: SpeechToText;
  public tts: TextToSpeech;

  constructor(config: LocalVoiceConfig = {}) {
    this.stt = new FasterWhisperSttProvider(config.stt);
    this.tts = new KokoroTtsProvider(config.tts);
  }
}

