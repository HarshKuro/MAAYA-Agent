export interface UsageRecord {
  id: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  tokenCountType: 'provider' | 'estimated';
  latencyMs: number;
  taskType: string;
  mode: string;
  sessionId?: string;
  timestamp: Date;
  cost: number | null; // null if unknown, 0 if local
}

export interface ModelPricing {
  promptPerMillion: number;
  completionPerMillion: number;
}

export type PricingTable = Record<string, ModelPricing>;

// Default user-editable pricing table template (prices in USD per million tokens)
export const DEFAULT_PRICING_TABLE: PricingTable = {
  // Groq models
  'llama-3.3-70b-versatile': { promptPerMillion: 0.59, completionPerMillion: 0.79 },
  'llama-3.1-8b-instant': { promptPerMillion: 0.05, completionPerMillion: 0.08 },
  'mixtral-8x7b-32768': { promptPerMillion: 0.24, completionPerMillion: 0.24 },
  'openai/gpt-oss-20b': { promptPerMillion: 0.10, completionPerMillion: 0.10 },
  'openai/gpt-oss-120b': { promptPerMillion: 0.50, completionPerMillion: 0.50 },

  // OpenRouter popular models
  'anthropic/claude-3.5-sonnet': { promptPerMillion: 3.0, completionPerMillion: 15.0 },
  'openai/gpt-4o': { promptPerMillion: 2.5, completionPerMillion: 10.0 },
  'openai/gpt-4o-mini': { promptPerMillion: 0.15, completionPerMillion: 0.60 },
  'meta-llama/llama-3.3-70b-instruct': { promptPerMillion: 0.40, completionPerMillion: 0.40 },
};

export class CostCalculator {
  private pricing: PricingTable;

  constructor(customPricing?: PricingTable) {
    this.pricing = { ...DEFAULT_PRICING_TABLE, ...(customPricing || {}) };
  }

  calculateCost(model: string, isLocal: boolean, inputTokens: number, outputTokens: number): number | null {
    if (isLocal) {
      return 0; // Local models run on user hardware at 0 dollar cost
    }

    const price = this.pricing[model];
    if (!price) {
      return null; // Unknown model -> cost is null, never guess!
    }

    const inputCost = (inputTokens / 1_000_000) * price.promptPerMillion;
    const outputCost = (outputTokens / 1_000_000) * price.completionPerMillion;
    return Number((inputCost + outputCost).toFixed(8));
  }

  setPricing(model: string, pricing: ModelPricing): void {
    this.pricing[model] = pricing;
  }

  getPricing(model: string): ModelPricing | undefined {
    return this.pricing[model];
  }
}

export interface UsageRecorder {
  record(record: UsageRecord): Promise<void>;
  getRecords(): UsageRecord[];
  getTotalCost(): number;
  clear(): void;
}

export class InMemoryUsageRecorder implements UsageRecorder {
  private records: UsageRecord[] = [];

  async record(record: UsageRecord): Promise<void> {
    this.records.push(record);
  }

  getRecords(): UsageRecord[] {
    return [...this.records];
  }

  getTotalCost(): number {
    return this.records.reduce((sum, r) => sum + (r.cost || 0), 0);
  }

  clear(): void {
    this.records = [];
  }
}
