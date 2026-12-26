import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { BaseAdapter } from './base.js';

export interface SimpleOpenAICompatConfig {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  usageRecorder?: any;
  costCalculator?: any;
  networkMode?: 'standard' | 'local-only';
}

export class DeepSeekAdapter extends BaseAdapter {
  readonly name = 'deepseek';
  readonly isLocal = false;
  defaultModel: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: SimpleOpenAICompatConfig) {
    super(config);
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://api.deepseek.com/v1').replace(/\/$/, '');
    this.defaultModel = config.defaultModel || 'deepseek-chat';
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const model = request.model || this.defaultModel;
    const start = Date.now();
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model, messages: request.messages, max_tokens: request.maxTokens ?? 1024 }),
    });
    if (!res.ok) throw new Error(`DeepSeek API error (${res.status}): ${await res.text()}`);
    const data: any = await res.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    const inputTokens = data.usage?.prompt_tokens ?? this.estimateTokens(JSON.stringify(request.messages));
    const outputTokens = data.usage?.completion_tokens ?? this.estimateTokens(content);
    await this.recordUsage({
      model,
      inputTokens,
      outputTokens,
      tokenCountType: data.usage ? 'provider' : 'estimated',
      latencyMs: Date.now() - start,
      mode: request.mode,
      sessionId: request.sessionId,
    });
    return { content, model, usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens } };
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    const res = await this.chat(request);
    yield { delta: res.content, done: true };
  }

  async embed(): Promise<number[][]> {
    throw new Error('DeepSeek does not expose a native embeddings endpoint.');
  }
}

export class VercelGatewayAdapter extends BaseAdapter {
  readonly name = 'vercel';
  readonly isLocal = false;
  defaultModel: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: SimpleOpenAICompatConfig) {
    super(config);
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://ai-gateway.vercel.sh/v1').replace(/\/$/, '');
    this.defaultModel = config.defaultModel || 'openai/gpt-4.1-mini';
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const model = request.model || this.defaultModel;
    const start = Date.now();
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model, messages: request.messages, max_tokens: request.maxTokens ?? 1024 }),
    });
    if (!res.ok) throw new Error(`Vercel AI Gateway error (${res.status}): ${await res.text()}`);
    const data: any = await res.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    const inputTokens = data.usage?.prompt_tokens ?? this.estimateTokens(JSON.stringify(request.messages));
    const outputTokens = data.usage?.completion_tokens ?? this.estimateTokens(content);
    await this.recordUsage({
      model,
      inputTokens,
      outputTokens,
      tokenCountType: data.usage ? 'provider' : 'estimated',
      latencyMs: Date.now() - start,
      mode: request.mode,
      sessionId: request.sessionId,
    });
    return { content, model, usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens } };
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    const res = await this.chat(request);
    yield { delta: res.content, done: true };
  }

  async embed(): Promise<number[][]> {
    throw new Error('Vercel AI Gateway embeddings not configured.');
  }
}
