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
  toolResults?: Array<{ name: string; result?: any; error?: string; success: boolean }>;
  observations?: string[];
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

export interface BusinessBriefingProvider {
  getBriefing(mode?: string): Promise<string | null>;
}

export interface InboxProviderLike {
  getRecentNotes(mode?: string, limit?: number): Promise<string[]>;
}

// Stage 4: Context Builder Stage
export class ContextBuilderStage implements PipelineStage {
  name = 'context-builder';
  private hybridRetriever?: HybridRetrieverLike;
  private briefingProvider?: BusinessBriefingProvider;
  private inboxProvider?: InboxProviderLike;

  constructor(
    hybridRetriever?: HybridRetrieverLike,
    briefingProvider?: BusinessBriefingProvider,
    inboxProvider?: InboxProviderLike
  ) {
    this.hybridRetriever = hybridRetriever;
    this.briefingProvider = briefingProvider;
    this.inboxProvider = inboxProvider;
  }

  setRetriever(hybridRetriever: HybridRetrieverLike): void {
    this.hybridRetriever = hybridRetriever;
  }

  setBriefingProvider(provider: BusinessBriefingProvider): void {
    this.briefingProvider = provider;
  }

  setInboxProvider(provider: InboxProviderLike): void {
    this.inboxProvider = provider;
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

    // Work Mode: Chief-of-Staff Business Briefing
    if (context.mode === 'work') {
      if (this.briefingProvider) {
        try {
          const briefing = await this.briefingProvider.getBriefing(context.mode);
          if (briefing) {
            contextStr += `\n\n[CHIEF-OF-STAFF BUSINESS BRIEFING]\n${briefing}`;
          }
        } catch {}
      }
      contextStr += `\n\n[MODE DIRECTIVE: WORK (Chief-of-Staff)]\n- Direct, structured, evidence-led, and action-oriented, like JARVIS in mission control.\n- Report known business state accurately; ask plainly when missing data rather than fabricating facts.\n- Opposition & Insight enabled: respectfully flag risks and contradictions.`;
    }
    // Personal Mode: Relaxed & complete business silence
    else if (context.mode === 'personal') {
      contextStr += `\n\n[MODE DIRECTIVE: PERSONAL]\n- Tone is relaxed, warm, and concise, like JARVIS in the workshop.\n- Strictly NO business updates, overdue invoices, or critique unless explicitly requested.\n- Focus on personal interests, life events, relaxation, and banter.`;
    }
    // Study Mode: Patient active learning tutor
    else if (context.mode === 'study') {
      contextStr += `\n\n[MODE DIRECTIVE: STUDY (Active Tutor)]\n- Follow 4-part pedagogical pattern: 1 core fact, 1 concrete example, 1 misconception, and 1 check question.\n- Like JARVIS breaking down engineering physics, clarify intuition and test understanding.\n- Cite personal study notes if grounded; label unverified if relying on general knowledge.`;
    }

    if (
      context.retrievedMemory &&
      context.retrievedMemory.length > 0 &&
      !context.retrievedMemory[0].startsWith('[stub')
    ) {
      contextStr += `\n\nRelevant Memories & Knowledge:\n${context.retrievedMemory
        .map((m) => `- ${m}`)
        .join('\n')}`;
    }

    if (this.inboxProvider) {
      try {
        const recentNotes = await this.inboxProvider.getRecentNotes(context.mode, 5);
        if (recentNotes && recentNotes.length > 0) {
          contextStr += `\n\nRecent Captured Notes in Inbox:\n${recentNotes
            .map((n) => `- ${n}`)
            .join('\n')}`;
        }
      } catch {}
    }

    // Cross-mode retrieval banner
    const isCrossMode =
      context.ragResult?.crossMode ||
      (context.retrievedMemory &&
        context.retrievedMemory.some((m) => {
          if (context.mode === 'work' && m.includes(':personal]')) return true;
          if (context.mode === 'personal' && m.includes(':work]')) return true;
          return false;
        }));

    if (isCrossMode) {
      contextStr = `[CROSS-MODE RETRIEVAL: Foreign mode context accessed with user awareness]\n\n` + contextStr;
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

export interface ToolRegistryLike {
  get(name: string): any;
  has(name: string): boolean;
  list(): any[];
  execute(name: string, input: unknown, ctx: any): Promise<{ success: boolean; output?: any; error?: string }>;
}

export interface PermissionEngineLike {
  requestPermission(req: any): Promise<{ granted: boolean; approval: string; reason?: string }>;
}

// Stage 6: Tool Selection Stage
export class ToolSelectionStage implements PipelineStage {
  name = 'tool-selection';
  private toolRegistry?: ToolRegistryLike;

  constructor(toolRegistry?: ToolRegistryLike) {
    this.toolRegistry = toolRegistry;
  }

  setRegistry(toolRegistry: ToolRegistryLike): void {
    this.toolRegistry = toolRegistry;
  }

  async execute(context: PipelineContext): Promise<Array<{ name: string; params: unknown }>> {
    if (context.isSimple) {
      return [];
    }
    context.executedStages.push(this.name);

    if (!context.toolCalls) {
      context.toolCalls = [];
    }

    if (context.toolCalls.length > 0) {
      return context.toolCalls;
    }

    // Heuristic detection from normalizedText
    const text = context.message.normalizedText.trim();

    // Syntax: tool:<name> <json> or tool:<name>
    const explicitMatch = text.match(/^tool:([a-zA-Z0-9_.-]+)(?:\s+(.*))?$/s);
    if (explicitMatch) {
      const toolName = explicitMatch[1];
      const paramStr = (explicitMatch[2] || '').trim();
      let params: unknown = {};
      if (paramStr) {
        try {
          params = JSON.parse(paramStr);
        } catch {
          params = { input: paramStr };
        }
      }
      context.toolCalls.push({ name: toolName, params });
      return context.toolCalls;
    }

    // Common operational heuristics
    if (/^(git\s+status|check\s+git\s+status)/i.test(text)) {
      context.toolCalls.push({ name: 'git.status', params: {} });
    } else if (/^(git\s+push)/i.test(text)) {
      context.toolCalls.push({ name: 'git.push', params: {} });
    }

    const fsReadMatch = text.match(/^(?:read\s+file|cat|filesystem\.read)\s+([^\s]+)/i);
    if (fsReadMatch) {
      context.toolCalls.push({ name: 'filesystem.read', params: { path: fsReadMatch[1] } });
    }

    const fsDeleteMatch = text.match(/^(?:delete\s+file|rm|filesystem\.delete|delete_file)\s+([^\s]+)/i);
    if (fsDeleteMatch) {
      context.toolCalls.push({ name: 'filesystem.delete', params: { path: fsDeleteMatch[1] } });
    }

    return context.toolCalls;
  }
}

// Stage 7: Permission Check Stage
export class PermissionCheckStage implements PipelineStage {
  name = 'permission-check';
  private permissionEngine?: PermissionEngineLike;

  constructor(permissionEngine?: PermissionEngineLike) {
    this.permissionEngine = permissionEngine;
  }

  setEngine(permissionEngine: PermissionEngineLike): void {
    this.permissionEngine = permissionEngine;
  }

  async execute(context: PipelineContext): Promise<void> {
    if (context.isSimple) {
      return;
    }
    context.executedStages.push(this.name);
  }
}

// Stage 8: Tool Execution Stage
export class ToolExecutionStage implements PipelineStage {
  name = 'tool-execution';
  private toolRegistry?: ToolRegistryLike;
  private permissionEngine?: PermissionEngineLike;

  constructor(toolRegistry?: ToolRegistryLike, permissionEngine?: PermissionEngineLike) {
    this.toolRegistry = toolRegistry;
    this.permissionEngine = permissionEngine;
  }

  setRegistry(toolRegistry: ToolRegistryLike): void {
    this.toolRegistry = toolRegistry;
  }

  setEngine(permissionEngine: PermissionEngineLike): void {
    this.permissionEngine = permissionEngine;
  }

  async execute(context: PipelineContext): Promise<Array<{ name: string; result?: any; error?: string; success: boolean }>> {
    if (context.isSimple) {
      return [];
    }
    context.executedStages.push(this.name);

    if (!context.toolResults) {
      context.toolResults = [];
    }

    if (!this.toolRegistry || !context.toolCalls || context.toolCalls.length === 0) {
      return context.toolResults;
    }

    const execCtx = {
      activeMode: context.mode,
      permissionEngine: this.permissionEngine,
      workspaceRoot: process.cwd(),
      sessionId: context.sessionId,
    };

    for (const call of context.toolCalls) {
      try {
        const result = await this.toolRegistry.execute(call.name, call.params, execCtx);
        context.toolResults.push({
          name: call.name,
          result: result.output,
          error: result.error,
          success: result.success,
        });
      } catch (err: any) {
        context.toolResults.push({
          name: call.name,
          error: err?.message || String(err),
          success: false,
        });
      }
    }

    return context.toolResults;
  }
}

// Stage 9: Observation Stage
export class ObservationStage implements PipelineStage {
  name = 'observation';

  async execute(context: PipelineContext): Promise<string[]> {
    if (context.isSimple) {
      return [];
    }
    context.executedStages.push(this.name);

    const observations: string[] = [];
    if (context.toolResults && context.toolResults.length > 0) {
      for (const res of context.toolResults) {
        if (res.success) {
          const formatted = typeof res.result === 'object'
            ? JSON.stringify(res.result, null, 2)
            : String(res.result ?? 'Done');
          observations.push(`[TOOL RESULT: ${res.name}]\n${formatted}`);
        } else {
          observations.push(`[TOOL ERROR: ${res.name}]\n${res.error || 'Execution failed'}`);
        }
      }

      context.observations = observations;
      context.builtContext += `\n\n[OBSERVATIONS]\n${observations.join('\n\n')}`;
    }

    return observations;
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

