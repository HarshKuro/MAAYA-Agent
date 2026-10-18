import { BaseAdapter } from './base.js';
import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { CostCalculator, UsageRecorder } from '../usage.js';

export interface OllamaOptions {
  name?: string;
  baseUrl?: string;
  defaultModel?: string;
  defaultEmbeddingModel?: string;
  usageRecorder?: UsageRecorder;
  costCalculator?: CostCalculator;
  networkMode?: 'standard' | 'local-only';
  timeoutMs?: number;
}

export class OllamaAdapter extends BaseAdapter {
  readonly name: string;
  readonly isLocal = true;
  defaultModel: string;
  defaultEmbeddingModel: string;
  private baseUrl: string;
  private timeoutMs: number;

  constructor(options: OllamaOptions = {}) {
    super(options);
    this.name = options.name || 'ollama';
    this.baseUrl = (options.baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    this.defaultModel = options.defaultModel || 'llama3.2';
    this.defaultEmbeddingModel = options.defaultEmbeddingModel || 'nomic-embed-text';
    this.timeoutMs = options.timeoutMs || 30000;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const model = request.model || this.defaultModel;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: request.messages,
          stream: false,
          options: {
            temperature: request.temperature,
            num_predict: request.maxTokens,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`[ollama] HTTP ${response.status} ${response.statusText}: ${errorText}`);
      }

      const data = await response.json() as any;
      const content = data.message?.content || '';

      const inputTokens = data.prompt_eval_count ?? request.messages.reduce((s, m) => s + this.estimateTokens(m.content), 0);
      const outputTokens = data.eval_count ?? this.estimateTokens(content);
      const latencyMs = Date.now() - startTime;

      await this.recordUsage({
        model,
        inputTokens,
        outputTokens,
        tokenCountType: data.eval_count ? 'provider' : 'estimated',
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
        throw new Error(`[ollama] Request timed out after ${this.timeoutMs}ms`);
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
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: request.messages,
          stream: true,
          options: {
            temperature: request.temperature,
            num_predict: request.maxTokens,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`[ollama] HTTP ${response.status} ${response.statusText}: ${errorText}`);
      }

      if (!response.body) {
        throw new Error('[ollama] Response body is null');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let fullContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const json = JSON.parse(trimmed);
            const delta = json.message?.content || '';
            if (delta) {
              fullContent += delta;
              yield { delta, done: false };
            }

            if (json.done) {
              totalInputTokens = json.prompt_eval_count || this.estimateTokens(request.messages.map(m => m.content).join(' '));
              totalOutputTokens = json.eval_count || this.estimateTokens(fullContent);
            }
          } catch {
            // Partial JSON, continue
          }
        }
      }

      const latencyMs = Date.now() - startTime;
      const finalInputTokens = totalInputTokens || this.estimateTokens(request.messages.map(m => m.content).join(' '));
      const finalOutputTokens = totalOutputTokens || this.estimateTokens(fullContent);

      yield {
        delta: '',
        done: true,
        usage: {
          inputTokens: finalInputTokens,
          outputTokens: finalOutputTokens,
          totalTokens: finalInputTokens + finalOutputTokens,
        },
      };

      await this.recordUsage({
        model,
        inputTokens: finalInputTokens,
        outputTokens: finalOutputTokens,
        tokenCountType: totalOutputTokens ? 'provider' : 'estimated',
        latencyMs,
        taskType: request.taskType,
        mode: request.mode,
        sessionId: request.sessionId,
      });
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`[ollama] Request timed out after ${this.timeoutMs}ms`);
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
      // First try /api/embed (Ollama newer format)
      let response = await fetch(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.defaultEmbeddingModel,
          input: inputs,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Fallback to /api/embeddings (older format per item)
        const results: number[][] = [];
        for (const item of inputs) {
          const legacyRes = await fetch(`${this.baseUrl}/api/embeddings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: this.defaultEmbeddingModel,
              prompt: item,
            }),
            signal: controller.signal,
          });
          if (!legacyRes.ok) {
            throw new Error(`[ollama] Failed embedding request: HTTP ${legacyRes.status}`);
          }
          const legacyData = await legacyRes.json() as any;
          results.push(legacyData.embedding);
        }
        return results;
      }

      const data = await response.json() as any;
      const embeddings = data.embeddings || [];

      const inputTokens = inputs.reduce((s, text) => s + this.estimateTokens(text), 0);
      const latencyMs = Date.now() - startTime;

      await this.recordUsage({
        model: this.defaultEmbeddingModel,
        inputTokens,
        outputTokens: 0,
        tokenCountType: 'estimated',
        latencyMs,
        taskType: 'embedding',
      });

      return embeddings;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`[ollama] Request timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
