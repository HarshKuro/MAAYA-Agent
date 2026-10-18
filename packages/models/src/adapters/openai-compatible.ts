import { BaseAdapter } from './base.js';
import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { CostCalculator, UsageRecorder } from '../usage.js';

export interface OpenAICompatibleOptions {
  name?: string;
  isLocal?: boolean;
  baseUrl: string;
  apiKey?: string;
  defaultModel?: string;
  defaultEmbeddingModel?: string;
  headers?: Record<string, string>;
  usageRecorder?: UsageRecorder;
  costCalculator?: CostCalculator;
  networkMode?: 'standard' | 'local-only';
  timeoutMs?: number;
}

export class OpenAICompatibleAdapter extends BaseAdapter {
  readonly name: string;
  readonly isLocal: boolean;
  defaultModel: string;
  protected baseUrl: string;
  protected apiKey?: string;
  protected defaultEmbeddingModel: string;
  protected customHeaders: Record<string, string>;
  protected timeoutMs: number;

  constructor(options: OpenAICompatibleOptions) {
    super(options);
    this.name = options.name || 'openai-compatible';
    this.isLocal = options.isLocal ?? false;
    this.baseUrl = (options.baseUrl || 'http://127.0.0.1:8000/v1').replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel || 'gpt-4o-mini';
    this.defaultEmbeddingModel = options.defaultEmbeddingModel || 'text-embedding-3-small';
    this.customHeaders = options.headers || {};
    this.timeoutMs = options.timeoutMs || 30000;
  }

  protected getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.customHeaders,
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const model = request.model || this.defaultModel;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          model,
          messages: request.messages,
          temperature: request.temperature ?? 0.7,
          max_tokens: request.maxTokens,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`[${this.name}] HTTP ${response.status} ${response.statusText}: ${errorText}`);
      }

      const data = await response.json() as any;
      const content = data.choices?.[0]?.message?.content || '';
      const usage = data.usage;

      const inputTokens = usage?.prompt_tokens ?? request.messages.reduce((s, m) => s + this.estimateTokens(m.content), 0);
      const outputTokens = usage?.completion_tokens ?? this.estimateTokens(content);
      const latencyMs = Date.now() - startTime;

      await this.recordUsage({
        model,
        inputTokens,
        outputTokens,
        tokenCountType: usage ? 'provider' : 'estimated',
        latencyMs,
        taskType: request.taskType,
        mode: request.mode,
        sessionId: request.sessionId,
      });

      return {
        content,
        model,
        usage: {
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
        },
      };
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`[${this.name}] Request timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const model = request.model || this.defaultModel;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          model,
          messages: request.messages,
          temperature: request.temperature ?? 0.7,
          max_tokens: request.maxTokens,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`[${this.name}] HTTP ${response.status} ${response.statusText}: ${errorText}`);
      }

      if (!response.body) {
        throw new Error(`[${this.name}] Response body is null`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullContent = '';
      let providerUsage: any = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;
          if (trimmed === 'data: [DONE]') {
            continue;
          }

          if (trimmed.startsWith('data: ')) {
            try {
              const json = JSON.parse(trimmed.slice(6));
              const delta = json.choices?.[0]?.delta?.content || '';
              if (delta) {
                fullContent += delta;
                yield { delta, done: false };
              }
              if (json.usage || json.x_groq?.usage) {
                providerUsage = json.usage || json.x_groq?.usage;
              }
            } catch {
              // Partial line or JSON parse error, ignore and continue
            }
          }
        }
      }

      const inputTokens = providerUsage?.prompt_tokens ?? request.messages.reduce((s, m) => s + this.estimateTokens(m.content), 0);
      const outputTokens = providerUsage?.completion_tokens ?? this.estimateTokens(fullContent);
      const latencyMs = Date.now() - startTime;

      yield {
        delta: '',
        done: true,
        usage: {
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
        },
      };

      await this.recordUsage({
        model,
        inputTokens,
        outputTokens,
        tokenCountType: providerUsage ? 'provider' : 'estimated',
        latencyMs,
        taskType: request.taskType,
        mode: request.mode,
        sessionId: request.sessionId,
      });
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`[${this.name}] Request timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async embed(input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const inputs = Array.isArray(input) ? input : [input];

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/embeddings`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          model: this.defaultEmbeddingModel,
          input: inputs,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`[${this.name}] HTTP ${response.status} ${response.statusText}: ${errorText}`);
      }

      const data = await response.json() as any;
      const embeddings = (data.data || []).map((item: any) => item.embedding);

      const inputTokens = data.usage?.prompt_tokens ?? inputs.reduce((s, text) => s + this.estimateTokens(text), 0);
      const latencyMs = Date.now() - startTime;

      await this.recordUsage({
        model: this.defaultEmbeddingModel,
        inputTokens,
        outputTokens: 0,
        tokenCountType: data.usage ? 'provider' : 'estimated',
        latencyMs,
        taskType: 'embedding',
      });

      return embeddings;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`[${this.name}] Request timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
