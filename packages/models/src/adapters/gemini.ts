import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { BaseAdapter } from './base.js';

export interface GeminiConfig {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  computerUse?: boolean;
  usageRecorder?: any;
  costCalculator?: any;
  networkMode?: 'standard' | 'local-only';
}

export class GeminiAdapter extends BaseAdapter {
  readonly name: string;
  readonly isLocal = false;
  defaultModel: string;
  protected readonly apiKey: string;
  protected readonly baseUrl: string;
  readonly computerUse: boolean;

  constructor(config: GeminiConfig) {
    super(config);
    this.computerUse = Boolean(config.computerUse);
    this.name = this.computerUse ? 'gemini-computer-use' : 'gemini';
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    this.defaultModel = config.defaultModel || (this.computerUse ? 'gemini-2.5-computer-use-preview' : 'gemini-2.5-flash');
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const model = request.model || this.defaultModel;
    const start = Date.now();
    const systemMsg = request.messages.find((m) => m.role === 'system')?.content;
    const contents = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const body: Record<string, unknown> = { contents };
    if (systemMsg) {
      body.systemInstruction = { parts: [{ text: systemMsg }] };
    }
    if (this.computerUse) {
      body.tools = [{ computerUse: { environment: 'ENVIRONMENT_BROWSER' } }];
    }

    const res = await fetch(`${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status}): ${await res.text()}`);
    }
    const data: any = await res.json();
    const content = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') ?? '';
    const inputTokens = data.usageMetadata?.promptTokenCount ?? this.estimateTokens(JSON.stringify(contents));
    const outputTokens = data.usageMetadata?.candidatesTokenCount ?? this.estimateTokens(content);
    const latencyMs = Date.now() - start;

    await this.recordUsage({
      model,
      inputTokens,
      outputTokens,
      tokenCountType: data.usageMetadata ? 'provider' : 'estimated',
      latencyMs,
      mode: request.mode,
      sessionId: request.sessionId,
    });

    return {
      content,
      model,
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
    };
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    const res = await this.chat(request);
    yield { delta: res.content, done: true };
  }

  async embed(input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    const texts = Array.isArray(input) ? input : [input];
    const results: number[][] = [];
    for (const text of texts) {
      const res = await fetch(`${this.baseUrl}/models/text-embedding-004:embedContent?key=${encodeURIComponent(this.apiKey)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: { parts: [{ text }] } }),
      });
      if (!res.ok) throw new Error(`Gemini embed error (${res.status}): ${await res.text()}`);
      const data: any = await res.json();
      results.push(data.embedding?.values ?? []);
    }
    return results;
  }
}

export class GeminiComputerUseAdapter extends GeminiAdapter {
  constructor(config: Omit<GeminiConfig, 'computerUse'>) {
    super({ ...config, computerUse: true });
  }
}
