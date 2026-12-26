import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { BaseAdapter } from './base.js';

export interface AnthropicConfig {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  usageRecorder?: any;
  costCalculator?: any;
  networkMode?: 'standard' | 'local-only';
}

export class AnthropicAdapter extends BaseAdapter {
  readonly name = 'anthropic';
  readonly isLocal = false;
  defaultModel: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: AnthropicConfig) {
    super(config);
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://api.anthropic.com/v1').replace(/\/$/, '');
    this.defaultModel = config.defaultModel || 'claude-3-7-sonnet-latest';
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const model = request.model || this.defaultModel;
    const start = Date.now();
    const systemMsg = request.messages.find((m) => m.role === 'system')?.content;
    const messages = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

    const res = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: request.maxTokens ?? 1024,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages,
      }),
    });

    if (!res.ok) {
      throw new Error(`Anthropic API error (${res.status}): ${await res.text()}`);
    }
    const data: any = await res.json();
    const content = Array.isArray(data.content)
      ? data.content.map((c: any) => c.text || '').join('')
      : '';
    const inputTokens = data.usage?.input_tokens ?? this.estimateTokens(JSON.stringify(messages));
    const outputTokens = data.usage?.output_tokens ?? this.estimateTokens(content);
    const latencyMs = Date.now() - start;

    await this.recordUsage({
      model,
      inputTokens,
      outputTokens,
      tokenCountType: data.usage ? 'provider' : 'estimated',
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

  async embed(): Promise<number[][]> {
    throw new Error('Anthropic does not provide a native embeddings endpoint.');
  }
}
