export type LiveProviderName = 'gemini-live' | 'openai-realtime' | 'qwen' | 'fake';

export type LiveToolName = 'act' | 'find' | 'check' | 'say' | 'task';

export interface LiveToolCall {
  id: string;
  name: LiveToolName;
  args: Record<string, unknown>;
}

export interface LiveToolResult {
  id: string;
  ok: boolean;
  output: unknown;
  error?: string;
}

export interface LiveConfig {
  enabled: boolean; // Off by default
  provider: LiveProviderName;
  model: string;
  localVoiceOnly?: boolean;
  maxQueuedAudioChunks?: number;
  frameRateIdleHz?: number;
  frameRateTalkingHz?: number;
}

export const DEFAULT_LIVE_CONFIG: LiveConfig = {
  enabled: false,
  provider: 'gemini-live',
  model: 'gemini-live-duplex-1',
  localVoiceOnly: false,
  maxQueuedAudioChunks: 16,
  frameRateIdleHz: 0.25,
  frameRateTalkingHz: 1.0,
};
