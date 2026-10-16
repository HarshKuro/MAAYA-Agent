/**
 * MAAYA Voice Engine Subsystem (Phase 10)
 */
export interface VoiceProvider {
  name: string;
  synthesizeSpeech(text: string): Promise<Buffer | Uint8Array>;
  transcribeAudio(audioStream: unknown): AsyncIterable<string>;
}
