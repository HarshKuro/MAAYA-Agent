import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { BaseAdapter } from './base.js';

export interface OpenAIResponsesConfig {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  usageRecorder?: any;
  costCalculator?: any;
  networkMode?: 'standard' | 'local-only';
}

export class OpenAIResponsesAdapter extends BaseAdapter {
  readonly name = 'openai';
  readonly isLocal = false;
  defaultModel: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: OpenAIResponsesConfig) {
    super(config);
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    this.defaultModel = config.defaultModel || 'gpt-4.1-mini';
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const model = request.model || this.defaultModel;
    const start = Date.now();

    const res = await fetch(`${this.baseUrl}/responses`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: request.messages.map((m) => ({ role: m.role, content: m.content })),
        max_output_tokens: request.maxTokens ?? 1024,
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenAI Responses API error (${res.status}): ${await res.text()}`);
    }
    const data: any = await res.json();
    const content =
      data.output_text ??
      data.output?.flatMap((o: any) => o.content || []).map((c: any) => c.text || '').join('') ??
      '';
    const inputTokens = data.usage?.input_tokens ?? this.estimateTokens(JSON.stringify(request.messages));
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

  async embed(input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    const res = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: 'text-embedding-3-small', input }),
    });
    if (!res.ok) throw new Error(`OpenAI embed error (${res.status}): ${await res.text()}`);
    const data: any = await res.json();
    return (data.data || []).map((d: any) => d.embedding);
  }
}
