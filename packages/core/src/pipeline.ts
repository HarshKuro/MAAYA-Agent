import { Mode, ModeConfig } from './mode.js';
import { NormalizedUserMessage } from './message.js';

export interface PipelineContext {
  message: NormalizedUserMessage;
  mode: Mode;
  modeConfig: ModeConfig;
  sessionId: string;
  isSimple: boolean;
  retrievedMemory: string[];
  builtContext: string;
  plan?: string;
  toolCalls?: Array<{ name: string; params: unknown }>;
  criticism?: string;
  ragResult?: any;
  executedStages: string[];
}

export interface PipelineStage<TInput = unknown, TOutput = unknown> {
  name: string;
  execute(context: PipelineContext, input?: TInput): Promise<TOutput>;
}

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelRequest {
  messages: ModelMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  mode?: string;
  sessionId?: string;
  taskType?: string;
}

export interface ModelResponse {
  content: string;
  model: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface ModelStreamChunk {
  delta: string;
  done: boolean;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface ModelProvider {
  name: string;
  isLocal?: boolean;
  defaultModel?: string;
  chat?(request: ModelRequest): Promise<ModelResponse>;
  stream?(request: ModelRequest): AsyncIterable<ModelStreamChunk>;
  embed?(input: string | string[]): Promise<number[][]>;
  generateText?(prompt: string, context?: PipelineContext): Promise<string>;
  streamText?(prompt: string, context?: PipelineContext): AsyncIterable<string>;
}

/**
 * Default mock/test ModelProvider for Phase 1
 */
export class DefaultModelProvider implements ModelProvider {
  name = 'default-test-provider';
  isLocal = true;
  defaultModel = 'default-test-model';

  async chat(request: ModelRequest): Promise<ModelResponse> {
    const lastMsg = request.messages[request.messages.length - 1]?.content || '';
    const content = `[${request.mode || 'work'}] Response to: "${lastMsg}"`;
    return { content, model: this.defaultModel };
  }

  async *stream(request: ModelRequest): AsyncIterable<ModelStreamChunk> {
    const res = await this.chat(request);
    const tokens = res.content.split(/(\s+)/);
    for (const token of tokens) {
      if (token) yield { delta: token, done: false };
    }
    yield { delta: '', done: true };
  }

  async generateText(prompt: string, context?: PipelineContext): Promise<string> {
    const mode = context?.mode || 'work';
    return `[${mode}] Response to: "${prompt}"`;
  }

  async *streamText(prompt: string, context?: PipelineContext): AsyncIterable<string> {
    const text = await this.generateText(prompt, context);
    const tokens = text.split(/(\s+)/);
    for (const token of tokens) {
      yield token;
    }
  }

  async embed(input: string | string[]): Promise<number[][]> {
    const inputs = Array.isArray(input) ? input : [input];
    return inputs.map(() => new Array(1536).fill(0.01));
  }
}

// Stage 1: Input Normalization Stage
export class InputNormalizationStage implements PipelineStage {
  name = 'input-normalization';

  async execute(context: PipelineContext): Promise<void> {
    context.executedStages.push(this.name);
    // Already normalized into context.message
  }
}

// Stage 2: Intent / Complexity Router Stage
export class RouterStage implements PipelineStage {
  name = 'intent-router';

  async execute(context: PipelineContext): Promise<boolean> {
    context.executedStages.push(this.name);
    const text = context.message.normalizedText.toLowerCase();

    // Check for complex task indicators first
    const isActionOrComplex = /\b(build|create|plan|refactor|implement|migrate|fix|debug|delete|modify|analyze|execute|schedule)\b/i.test(text);
    if (isActionOrComplex) {
      context.isSimple = false;
      return false;
    }

    // Simple heuristic: Greetings, time/date, or brief single-word casual queries
    const isGreeting = /^(hi|hello|hey|greetings|good morning|good evening|yo)\b/i.test(text);
    const isTimeOrDate = /what (time|date|day) is it/i.test(text);
    const isCasualShort = text.split(/\s+/).length <= 2 && !text.includes('?');

    context.isSimple = isGreeting || isTimeOrDate || isCasualShort;
    return context.isSimple;
  }
}

export interface MemoryStore {
  retrieve(query: string, domain: string, limit?: number): Promise<string[]>;
  saveAsync?(userMessage: string, assistantResponse: string, context: PipelineContext): Promise<void>;
}

export interface HybridRetrieverLike {
  retrieve(query: {
    query: string;
    sessionMode: string;
    filters?: {
      domains?: any[];
      allowCrossMode?: boolean;
      sourceTypes?: string[];
      project?: string;
      person?: string;
    };
    budget?: {
      maxTokens?: number;
      maxResults?: number;
      minScore?: number;
    };
    currentContext?: {
      project?: string;
      person?: string;
    };
  }): Promise<{
    items: Array<{
      id: string;
      content: string;
      sourceType: string;
      domain: string;
      score: number;
      metadata?: Record<string, any>;
    }>;
    totalTokens: number;
    crossMode: boolean;
    retrievedDomains: string[];
    truncated: boolean;
  }>;
}

// Stage 3: Memory Retrieval Stage
export class MemoryRetrievalStage implements PipelineStage {
  name = 'memory-retrieval';
  private memoryStore?: MemoryStore;

  constructor(memoryStore?: MemoryStore) {
    this.memoryStore = memoryStore;
  }

  async execute(context: PipelineContext): Promise<string[]> {
    context.executedStages.push(this.name);
    if (this.memoryStore) {
      context.retrievedMemory = await this.memoryStore.retrieve(
        context.message.normalizedText,
        context.mode,
        5
      );
    } else if (!context.retrievedMemory || context.retrievedMemory.length === 0) {
      context.retrievedMemory = [`[stub memory for domain: ${context.mode}]`];
    }
    return context.retrievedMemory;
  }
}

// Stage 4: Context Builder Stage
export class ContextBuilderStage implements PipelineStage {
  name = 'context-builder';
  private hybridRetriever?: HybridRetrieverLike;

  constructor(hybridRetriever?: HybridRetrieverLike) {
    this.hybridRetriever = hybridRetriever;
  }

  setRetriever(hybridRetriever: HybridRetrieverLike): void {
    this.hybridRetriever = hybridRetriever;
  }

  async execute(context: PipelineContext): Promise<string> {
    context.executedStages.push(this.name);
    let contextStr = `Mode: ${context.mode} (${context.modeConfig.tone})\nUser: ${context.message.normalizedText}`;

    // On complex request paths, invoke full hybrid ranker (skips simple-request short-circuits)
    if (!context.isSimple && this.hybridRetriever) {
      try {
        const ragRes = await this.hybridRetriever.retrieve({
          query: context.message.normalizedText,
          sessionMode: context.mode,
          filters: {
            domains: [context.mode, 'global'],
          },
        });
        context.ragResult = ragRes;
        if (ragRes.items && ragRes.items.length > 0) {
          const ragEntries = ragRes.items.map(
            (item) => `[${item.sourceType}:${item.domain}] ${item.content}`
          );
          context.retrievedMemory = ragEntries;
        }
      } catch (err) {
        // Fallback gracefully without throwing
      }
    }

    if (
      context.retrievedMemory &&
      context.retrievedMemory.length > 0 &&
      !context.retrievedMemory[0].startsWith('[stub')
    ) {
      contextStr += `\nRelevant Memories & Knowledge:\n${context.retrievedMemory
        .map((m) => `- ${m}`)
        .join('\n')}`;
    }
    context.builtContext = contextStr;
    return context.builtContext;
  }
}

// Stage 5: Planning Stage (Skipped for simple requests!)
export class PlanStage implements PipelineStage {
  name = 'planning';

  async execute(context: PipelineContext): Promise<string | undefined> {
    if (context.isSimple) {
      return undefined;
    }
    context.executedStages.push(this.name);
    context.plan = `Plan for complex task in mode: ${context.mode}`;
    return context.plan;
  }
}

// Stage 6: Tool Selection Stage (Stub for Phase 7)
export class ToolSelectionStage implements PipelineStage {
  name = 'tool-selection';

  async execute(context: PipelineContext): Promise<void> {
    if (context.isSimple) {
      return;
    }
    context.executedStages.push(this.name);
  }
}

// Stage 7: Permission Check Stage (Stub for Phase 7)
export class PermissionCheckStage implements PipelineStage {
  name = 'permission-check';

  async execute(context: PipelineContext): Promise<void> {
    if (context.isSimple) {
      return;
    }
    context.executedStages.push(this.name);
  }
}

// Stage 8: Tool Execution Stage (Stub for Phase 7)
export class ToolExecutionStage implements PipelineStage {
  name = 'tool-execution';

  async execute(context: PipelineContext): Promise<void> {
    if (context.isSimple) {
      return;
    }
    context.executedStages.push(this.name);
  }
}

// Stage 9: Optional Decision Critic Stage (Stub for Phase 5)
export class CriticStage implements PipelineStage {
  name = 'critic';

  async execute(context: PipelineContext): Promise<string | undefined> {
    // Only runs for complex requests when modeConfig.opposition is active
    if (context.isSimple || !context.modeConfig.opposition) {
      return undefined;
    }
    context.executedStages.push(this.name);
    context.criticism = `MAAYA Insight: Evaluated proposal under ${context.mode} mode.`;
    return context.criticism;
  }
}

// Stage 10: Memory Update Stage
export class MemoryUpdateStage implements PipelineStage {
  name = 'memory-update';
  private memoryStore?: MemoryStore;

  constructor(memoryStore?: MemoryStore) {
    this.memoryStore = memoryStore;
  }

  async execute(context: PipelineContext): Promise<void> {
    context.executedStages.push(this.name);
  }

  async updateAsync(userMessage: string, assistantResponse: string, context: PipelineContext): Promise<void> {
    if (this.memoryStore && typeof this.memoryStore.saveAsync === 'function') {
      try {
        await this.memoryStore.saveAsync(userMessage, assistantResponse, context);
      } catch {
        // Non-blocking background catch
      }
    }
  }
}

