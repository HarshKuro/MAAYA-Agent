import { BaseAdapter } from './base.js';
import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { CostCalculator, UsageRecorder } from '../usage.js';

export interface MockAdapterOptions {
  name?: string;
  isLocal?: boolean;
  defaultModel?: string;
  usageRecorder?: UsageRecorder;
  costCalculator?: CostCalculator;
  networkMode?: 'standard' | 'local-only';
  customResponse?: string;
  embeddingDimension?: number;
}

export class MockModelProvider extends BaseAdapter {
  readonly name: string;
  readonly isLocal: boolean;
  defaultModel: string;
  private customResponse?: string;
  private embeddingDimension: number;

  constructor(options: MockAdapterOptions = {}) {
    super(options);
    this.name = options.name || 'mock-provider';
    this.isLocal = options.isLocal ?? true;
    this.defaultModel = options.defaultModel || 'mock-model-v1';
    this.customResponse = options.customResponse;
    this.embeddingDimension = options.embeddingDimension || 1536;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const model = request.model || this.defaultModel;

    const lastMsg = request.messages[request.messages.length - 1]?.content || '';
    const content = this.customResponse || `[${request.mode || 'default'}] Mock response to: "${lastMsg}"`;

    const inputTokens = request.messages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);
    const outputTokens = this.estimateTokens(content);
    const latencyMs = Date.now() - startTime;

    await this.recordUsage({
      model,
      inputTokens,
      outputTokens,
      tokenCountType: 'estimated',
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
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const model = request.model || this.defaultModel;

    const lastMsg = request.messages[request.messages.length - 1]?.content || '';
    const fullText = this.customResponse || `[${request.mode || 'default'}] Mock streaming response to: "${lastMsg}"`;
    const tokens = fullText.split(/(\s+)/);

    for (const token of tokens) {
      if (token) {
        yield { delta: token, done: false };
      }
    }

    const inputTokens = request.messages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);
    const outputTokens = this.estimateTokens(fullText);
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
      tokenCountType: 'estimated',
      latencyMs,
      taskType: request.taskType,
      mode: request.mode,
      sessionId: request.sessionId,
    });
  }

  async embed(input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    const startTime = Date.now();
    const inputs = Array.isArray(input) ? input : [input];

    const embeddings = inputs.map(() => {
      // Deterministic normalized embedding vector
      const vec = new Array(this.embeddingDimension).fill(0).map((_, i) => Math.sin(i + 1) * 0.1);
      return vec;
    });

    const inputTokens = inputs.reduce((sum, text) => sum + this.estimateTokens(text), 0);
    const latencyMs = Date.now() - startTime;

    await this.recordUsage({
      model: 'embedding-mock',
      inputTokens,
      outputTokens: 0,
      tokenCountType: 'estimated',
      latencyMs,
      taskType: 'embedding',
    });

    return embeddings;
  }
}
