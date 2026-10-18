import { ChatRequest, ChatResponse, ChatStreamChunk, ModelProvider } from '../types.js';
import { CostCalculator, UsageRecord, UsageRecorder } from '../usage.js';

export abstract class BaseAdapter implements ModelProvider {
  abstract readonly name: string;
  abstract readonly isLocal: boolean;
  abstract defaultModel: string;

  protected usageRecorder?: UsageRecorder;
  protected costCalculator: CostCalculator;
  protected networkMode: 'standard' | 'local-only';

  constructor(options: {
    usageRecorder?: UsageRecorder;
    costCalculator?: CostCalculator;
    networkMode?: 'standard' | 'local-only';
  } = {}) {
    this.usageRecorder = options.usageRecorder;
    this.costCalculator = options.costCalculator || new CostCalculator();
    this.networkMode = options.networkMode || 'standard';
  }

  protected verifyNetworkPermission(): void {
    if (this.networkMode === 'local-only' && !this.isLocal) {
      throw new Error(
        `Local-only mode is active (network.mode = "local-only"). Cloud provider '${this.name}' is blocked.`
      );
    }
  }

  protected estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
  }

  protected async recordUsage(params: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    tokenCountType: 'provider' | 'estimated';
    latencyMs: number;
    taskType?: string;
    mode?: string;
    sessionId?: string;
  }): Promise<void> {
    if (!this.usageRecorder) return;

    const cost = this.costCalculator.calculateCost(
      params.model,
      this.isLocal,
      params.inputTokens,
      params.outputTokens
    );

    const record: UsageRecord = {
      id: `usage_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      provider: this.name,
      model: params.model,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      tokenCountType: params.tokenCountType,
      latencyMs: params.latencyMs,
      taskType: params.taskType || 'chat',
      mode: params.mode || 'global',
      sessionId: params.sessionId,
      timestamp: new Date(),
      cost,
    };

    await this.usageRecorder.record(record);
  }

  abstract chat(request: ChatRequest): Promise<ChatResponse>;
  abstract stream(request: ChatRequest): AsyncIterable<ChatStreamChunk>;
  abstract embed(input: string | string[]): Promise<number[][]>;
}
