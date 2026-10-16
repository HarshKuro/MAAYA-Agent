import { Mode } from './mode.js';

export type MessageRole = 'user' | 'assistant' | 'system';

export interface NormalizedUserMessage {
  id: string;
  rawText: string;
  normalizedText: string;
  mode: Mode;
  sessionId: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

export function normalizeInput(rawText: string, mode: Mode, sessionId: string): NormalizedUserMessage {
  return {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    rawText,
    normalizedText: rawText.trim(),
    mode,
    sessionId,
    timestamp: new Date(),
  };
}
