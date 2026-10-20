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
  reasoning?: any;
  maayaInsight?: any;
  opposition?: any;
  tutorCheck?: any;
  operationalMetrics?: Record<string, any>;
  executedStages: string[];
}

export interface ReasoningEngineLike {
  execute(options: {
    query: string;
    mode: string;
    isSimple: boolean;
    evidence: any[];
    metrics?: Record<string, any>;
    modePolicies?: {
      oppositionEnabled?: boolean;
      insightEnabled?: boolean;
      tutorCheckEnabled?: boolean;
      forceCritique?: boolean;
    };
  }): Promise<{
    decisionProposal?: any;
    opposition?: any;
    insight?: any;
    tutorCheck?: any;
    criticReview?: any;
    synthesizedPlan?: string;
    explanation: string;
    evidenceUsed: any[];
    uncertaintyNotes?: string;
  }>;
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
    if (/what (time|date|day) is it/i.test(text)) {
      context.isSimple = true;
      return true;
    }

    // Pure greeting check: "hi", "hello there", "hey", etc. (not followed by questions/inquiries)
    const isPureGreeting = /^(hi|hello|hey|greetings|good morning|good evening|yo)(\s+(there|maaya|friend|how are you|what's up))?[.!?]?$/i.test(text);
    if (isPureGreeting) {
      context.isSimple = true;
      return true;
    }

    // Casual short phrase without question or inquiry: "ok", "thanks", "cool"
    const hasInquiry = /\b(what|who|which|where|when|why|how|list|show|check|find|tell|my|projects?|tasks?|memories|memory)\b|\?/i.test(text);
    const isCasualShort = text.split(/\s+/).length <= 2 && !hasInquiry;
    if (isCasualShort) {
      context.isSimple = true;
      return true;
    }

    context.isSimple = false;
    return false;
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
  private reasoningEngine?: ReasoningEngineLike;

  constructor(reasoningEngine?: ReasoningEngineLike) {
    this.reasoningEngine = reasoningEngine;
  }

  setReasoningEngine(engine: ReasoningEngineLike): void {
    this.reasoningEngine = engine;
  }

  async execute(context: PipelineContext): Promise<string | undefined> {
    if (context.isSimple) {
      return undefined;
    }
    context.executedStages.push(this.name);

    if (this.reasoningEngine) {
      try {
        const evidence = context.ragResult?.items || [];
        const res = await this.reasoningEngine.execute({
          query: context.message.normalizedText,
          mode: context.mode,
          isSimple: context.isSimple,
          evidence,
          metrics: context.operationalMetrics,
          modePolicies: {
            oppositionEnabled: context.modeConfig.opposition,
            insightEnabled: context.modeConfig.insight,
            tutorCheckEnabled: context.modeConfig.tutorCheck,
          },
        });

        context.reasoning = res;
        context.plan = res.synthesizedPlan || `Plan for complex task in mode: ${context.mode}`;
        context.maayaInsight = res.insight;
        context.opposition = res.opposition;
        context.tutorCheck = res.tutorCheck;

        // If opposition was triggered, inject into builtContext
        if (res.opposition?.oppose) {
          context.builtContext += `\n\n[MAAYA OPPOSITION]\n${res.opposition.reason}\nRecommendation: ${res.opposition.recommendation}`;
        }
        // If insight surfaced, inject into builtContext
        if (res.insight) {
          context.builtContext += `\n\n[MAAYA INSIGHT: ${res.insight.title}]\n${res.insight.summary}\nRecommendation: ${res.insight.recommendation}`;
        }
        // If tutor guidance surfaced, inject into builtContext
        if (res.tutorCheck?.isTutorMode) {
          const socratic = res.tutorCheck.socraticQuestions.map((q: string) => `• ${q}`).join('\n');
          context.builtContext += `\n\n[TUTOR GUIDANCE]\n${res.tutorCheck.recommendation}\nSocratic Inquiries:\n${socratic}`;
        }

        return context.plan;
      } catch (err) {
        // Fallback gracefully without breaking pipeline
      }
    }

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

// Stage 9: Conditional Decision Critic Stage
export class CriticStage implements PipelineStage {
  name = 'critic';

  async execute(context: PipelineContext): Promise<string | undefined> {
    // 1. Simple requests never trigger critic
    if (context.isSimple) {
      return undefined;
    }

    // 2. If modeConfig turns critic off, skip
    if (context.modeConfig.criticPolicy === 'off') {
      return undefined;
    }

    // 3. Conditional: if reasoning ran and critic review was not invoked, skip to save latency
    if (context.reasoning?.criticReview) {
      if (!context.reasoning.criticReview.invoked) {
        return undefined;
      }
      context.executedStages.push(this.name);
      context.criticism = context.reasoning.criticReview.critique || `Critic evaluated proposal under ${context.mode} mode.`;
      return context.criticism;
    }

    // 4. Default fallback when no reasoning engine was provided
    if (!context.modeConfig.opposition) {
      return undefined;
    }

    context.executedStages.push(this.name);
    context.criticism = `MAAYA Insight & Critic: Evaluated proposal under ${context.mode} mode.`;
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

