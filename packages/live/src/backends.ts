/**
 * Realtime Live Backends: Gemini Live, OpenAI Realtime, Qwen Omni (experimental),
 * and FakeLiveBackend (offline test fixture).
 * Every cloud backend enforces EgressConsentManager before opening a stream.
 */

import { EgressConsentManager } from '@maaya/security';
import { LiveProviderName, LiveToolCall, LiveToolResult } from './types.js';

export interface LiveBackend {
  readonly provider: LiveProviderName;
  readonly isLocal: boolean;
  readonly endpoint: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  sendAudioChunk(pcm16: Buffer): Promise<void>;
  sendScreenFrame(jpeg: Buffer): Promise<void>;
  sendToolResult(result: LiveToolResult): Promise<void>;
  onToolCall(handler: (call: LiveToolCall) => Promise<LiveToolResult>): void;
  onTranscript(handler: (text: string, isFinal: boolean) => void): void;
}

abstract class CloudLiveBackendBase implements LiveBackend {
  abstract readonly provider: LiveProviderName;
  readonly isLocal = false;
  abstract readonly endpoint: string;
  protected connected = false;
  protected toolHandler?: (call: LiveToolCall) => Promise<LiveToolResult>;
  protected transcriptHandler?: (text: string, isFinal: boolean) => void;
  protected readonly consent: EgressConsentManager;
  protected readonly apiKey?: string;

  constructor(consent: EgressConsentManager, apiKey?: string) {
    this.consent = consent;
    this.apiKey = apiKey;
  }

  async connect(): Promise<void> {
    this.consent.requireConsent(this.provider, 'voice');
    this.consent.requireConsent(this.provider, 'screen');
    if (!this.apiKey) {
      throw new Error(`Missing API key for Live backend '${this.provider}'.`);
    }
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async sendAudioChunk(_pcm16: Buffer): Promise<void> {
    if (!this.connected) throw new Error(`${this.provider} is not connected.`);
    this.consent.requireConsent(this.provider, 'voice');
  }

  async sendScreenFrame(_jpeg: Buffer): Promise<void> {
    if (!this.connected) throw new Error(`${this.provider} is not connected.`);
    this.consent.requireConsent(this.provider, 'screen');
  }

  async sendToolResult(_result: LiveToolResult): Promise<void> {
    if (!this.connected) throw new Error(`${this.provider} is not connected.`);
  }

  onToolCall(handler: (call: LiveToolCall) => Promise<LiveToolResult>): void {
    this.toolHandler = handler;
  }

  onTranscript(handler: (text: string, isFinal: boolean) => void): void {
    this.transcriptHandler = handler;
  }
}

export class GeminiLiveBackend extends CloudLiveBackendBase {
  readonly provider: LiveProviderName = 'gemini-live';
  readonly endpoint = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
}

export class OpenAIRealtimeBackend extends CloudLiveBackendBase {
  readonly provider: LiveProviderName = 'openai-realtime';
  readonly endpoint = 'wss://api.openai.com/v1/realtime';
}

export class QwenOmniBackend extends CloudLiveBackendBase {
  readonly provider: LiveProviderName = 'qwen';
  readonly endpoint = 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';
}

export class FakeLiveBackend implements LiveBackend {
  readonly provider: LiveProviderName = 'fake';
  readonly isLocal = true;
  readonly endpoint = 'local://fake-live';
  connected = false;
  audioChunksReceived = 0;
  framesReceived = 0;
  toolResults: LiveToolResult[] = [];
  private toolHandler?: (call: LiveToolCall) => Promise<LiveToolResult>;
  private transcriptHandler?: (text: string, isFinal: boolean) => void;

  async connect(): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async sendAudioChunk(_pcm16: Buffer): Promise<void> {
    if (!this.connected) throw new Error('FakeLiveBackend not connected');
    this.audioChunksReceived++;
  }

  async sendScreenFrame(_jpeg: Buffer): Promise<void> {
    if (!this.connected) throw new Error('FakeLiveBackend not connected');
    this.framesReceived++;
  }

  async sendToolResult(result: LiveToolResult): Promise<void> {
    this.toolResults.push(result);
  }

  onToolCall(handler: (call: LiveToolCall) => Promise<LiveToolResult>): void {
    this.toolHandler = handler;
  }

  onTranscript(handler: (text: string, isFinal: boolean) => void): void {
    this.transcriptHandler = handler;
  }

  async simulateToolCall(call: LiveToolCall): Promise<LiveToolResult | undefined> {
    if (!this.toolHandler) return undefined;
    const res = await this.toolHandler(call);
    await this.sendToolResult(res);
    return res;
  }

  simulateTranscript(text: string, isFinal = true): void {
    this.transcriptHandler?.(text, isFinal);
  }
}
