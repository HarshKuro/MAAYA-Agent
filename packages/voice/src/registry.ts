/**
 * Voice Registry and Configuration Management (Phase 10)
 */

import type {
  SpeechToText,
  TextToSpeech,
  TtsOptions,
  TtsVoiceGender,
  VoiceProvider,
} from './types.js';

export interface VoiceConfig {
  defaultProvider: string;
  defaultSttProvider: string;
  defaultTtsProvider: string;
  defaultVoiceGender: TtsVoiceGender;
  defaultVoiceName?: string;
  defaultSpeechRate?: number;
  interruptionEnabled: boolean;
  wakeWords: string[];
  wakeWordEnabled: boolean;
  language: string;
}

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  defaultProvider: 'native',
  defaultSttProvider: 'native',
  defaultTtsProvider: 'native',
  defaultVoiceGender: 'female',
  defaultSpeechRate: 1.0,
  interruptionEnabled: true,
  wakeWords: ['maaya', 'maya', 'hey maaya'],
  wakeWordEnabled: true,
  language: 'en',
};

export class VoiceRegistry {
  private providers = new Map<string, VoiceProvider>();
  private sttAdapters = new Map<string, SpeechToText>();
  private ttsAdapters = new Map<string, TextToSpeech>();
  private config: VoiceConfig;

  constructor(config: Partial<VoiceConfig> = {}) {
    this.config = { ...DEFAULT_VOICE_CONFIG, ...config };
  }

  public getConfig(): VoiceConfig {
    return { ...this.config };
  }

  public updateConfig(updates: Partial<VoiceConfig>): void {
    this.config = { ...this.config, ...updates };
  }

  public registerProvider(provider: VoiceProvider): void {
    this.providers.set(provider.id, provider);
    this.registerStt(provider.stt);
    this.registerTts(provider.tts);
  }

  public getProvider(id?: string): VoiceProvider | undefined {
    if (!id) {
      try {
        return this.getActiveProvider();
      } catch {
        return undefined;
      }
    }
    return this.providers.get(id);
  }

  public getActiveProvider(): VoiceProvider {
    const provider = this.providers.get(this.config.defaultProvider);
    if (!provider) {
      // Fallback to first available provider
      const first = this.providers.values().next().value;
      if (!first) {
        throw new Error('No voice provider registered in VoiceRegistry');
      }
      return first;
    }
    return provider;
  }

  public registerStt(stt: SpeechToText): void {
    this.sttAdapters.set(stt.id, stt);
  }

  public getStt(id?: string): SpeechToText {
    const targetId = id || this.config.defaultSttProvider;
    const adapter = this.sttAdapters.get(targetId);
    if (!adapter) {
      const active = this.getActiveProvider();
      return active.stt;
    }
    return adapter;
  }

  public registerTts(tts: TextToSpeech): void {
    this.ttsAdapters.set(tts.id, tts);
  }

  public getTts(id?: string): TextToSpeech {
    const targetId = id || this.config.defaultTtsProvider;
    const adapter = this.ttsAdapters.get(targetId);
    if (!adapter) {
      const active = this.getActiveProvider();
      return active.tts;
    }
    return adapter;
  }

  public listProviders(): VoiceProvider[] {
    return Array.from(this.providers.values());
  }

  public getDefaultTtsOptions(): TtsOptions {
    return {
      gender: this.config.defaultVoiceGender,
      voice: this.config.defaultVoiceName,
      rate: this.config.defaultSpeechRate,
    };
  }

  private static defaultRegistryInstance = new VoiceRegistry();

  public static get(id?: string): VoiceProvider | undefined {
    return VoiceRegistry.defaultRegistryInstance.getProvider(id);
  }

  public static getDefault(): VoiceProvider {
    return VoiceRegistry.defaultRegistryInstance.getActiveProvider();
  }

  public static register(provider: VoiceProvider): void {
    VoiceRegistry.defaultRegistryInstance.registerProvider(provider);
  }
}

export { VoiceRegistry as VoiceProviderRegistry };

