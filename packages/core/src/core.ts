import { EventEmitter } from 'node:events';
import { Mode, ModeRegistry } from './mode.js';
import { normalizeInput } from './message.js';
import { Session, SessionManager } from './session.js';
import {
  PipelineContext,
  ModelProvider,
  DefaultModelProvider,
  MemoryStore,
  InputNormalizationStage,
  RouterStage,
  MemoryRetrievalStage,
  ContextBuilderStage,
  PlanStage,
  ToolSelectionStage,
  PermissionCheckStage,
  ToolExecutionStage,
  ObservationStage,
  CriticStage,
  MemoryUpdateStage,
  HybridRetrieverLike,
  ReasoningEngineLike,
  ToolRegistryLike,
  PermissionEngineLike,
} from './pipeline.js';

export interface MaayaCoreOptions {
  modelProvider?: ModelProvider;
  modeRegistry?: ModeRegistry;
  sessionManager?: SessionManager;
  memoryStore?: MemoryStore;
  hybridRetriever?: HybridRetrieverLike;
  reasoningEngine?: ReasoningEngineLike;
  toolRegistry?: ToolRegistryLike;
  permissionEngine?: PermissionEngineLike;
}

export class MaayaCore extends EventEmitter {
  readonly modeRegistry: ModeRegistry;
  readonly sessionManager: SessionManager;
  modelProvider: ModelProvider;

  // Stages
  readonly inputNormalizationStage = new InputNormalizationStage();
  readonly routerStage = new RouterStage();
  readonly memoryRetrievalStage: MemoryRetrievalStage;
  readonly contextBuilderStage: ContextBuilderStage;
  readonly planStage: PlanStage;
  readonly toolSelectionStage: ToolSelectionStage;
  readonly permissionCheckStage: PermissionCheckStage;
  readonly toolExecutionStage: ToolExecutionStage;
  readonly observationStage = new ObservationStage();
  readonly criticStage = new CriticStage();
  readonly memoryUpdateStage: MemoryUpdateStage;

  constructor(options: MaayaCoreOptions = {}) {
    super();
    this.modeRegistry = options.modeRegistry || new ModeRegistry();
    this.sessionManager = options.sessionManager || new SessionManager();
    this.modelProvider = options.modelProvider || new DefaultModelProvider();
    this.memoryRetrievalStage = new MemoryRetrievalStage(options.memoryStore);
    this.contextBuilderStage = new ContextBuilderStage(options.hybridRetriever);
    this.planStage = new PlanStage(options.reasoningEngine);
    this.toolSelectionStage = new ToolSelectionStage(options.toolRegistry);
    this.permissionCheckStage = new PermissionCheckStage(options.permissionEngine);
    this.toolExecutionStage = new ToolExecutionStage(options.toolRegistry, options.permissionEngine);
    this.memoryUpdateStage = new MemoryUpdateStage(options.memoryStore);

    // Bubble session mode events
    this.sessionManager.on('modeChanged', (event) => {
      this.emit('modeChanged', event);
    });
  }

  createSession(mode: Mode = 'work', id?: string): Session {
    return this.sessionManager.createSession(mode, id);
  }

  getSession(sessionId: string): Session | undefined {
    return this.sessionManager.getSession(sessionId);
  }

  setMode(sessionId: string, mode: Mode): Session {
    // Validate mode exists in registry
    this.modeRegistry.get(mode);
    return this.sessionManager.setMode(sessionId, mode);
  }

  setToolRegistry(registry: ToolRegistryLike): void {
    this.toolSelectionStage.setRegistry(registry);
    this.toolExecutionStage.setRegistry(registry);
  }

  setPermissionEngine(engine: PermissionEngineLike): void {
    this.permissionCheckStage.setEngine(engine);
    this.toolExecutionStage.setEngine(engine);
  }

  async runPipeline(
    rawInput: string,
    sessionId?: string,
    requestedMode?: Mode,
    operationalMetrics?: Record<string, any>,
    initialToolCalls?: Array<{ name: string; params: unknown }>
  ): Promise<{ context: PipelineContext; prompt: string }> {
    const session = sessionId
      ? this.sessionManager.getOrCreateSession(sessionId, requestedMode || 'work')
      : this.createSession(requestedMode || 'work');

    const effectiveMode = requestedMode || session.mode;
    const modeConfig = this.modeRegistry.get(effectiveMode);
    const normalizedMessage = normalizeInput(rawInput, effectiveMode, session.id);

    // Initial pipeline context carrying mode
    const context: PipelineContext = {
      message: normalizedMessage,
      mode: effectiveMode,
      modeConfig,
      sessionId: session.id,
      isSimple: false,
      retrievedMemory: [],
      builtContext: '',
      toolCalls: initialToolCalls ? [...initialToolCalls] : undefined,
      operationalMetrics,
      executedStages: [],
    };

    // Stage 1: Input Normalization
    await this.inputNormalizationStage.execute(context);

    // Stage 2: Intent / Complexity Router
    const isSimple = await this.routerStage.execute(context);

    // Stage 3 & 4: Memory Retrieval & Context Building
    await this.memoryRetrievalStage.execute(context);
    await this.contextBuilderStage.execute(context);

    // If complex request: execute full pipeline stages
    if (!isSimple) {
      await this.planStage.execute(context);
      await this.toolSelectionStage.execute(context);
      await this.permissionCheckStage.execute(context);
      await this.toolExecutionStage.execute(context);
      await this.observationStage.execute(context);
      await this.criticStage.execute(context);
      if (context.reasoning) {
        this.emit('reasoning', context.reasoning, context);
      }
    }

    // Stage: Memory Update (async / background)
    await this.memoryUpdateStage.execute(context);

    // Store in session history
    this.sessionManager.addMessage(session.id, {
      role: 'user',
      content: rawInput,
      timestamp: new Date(),
      mode: effectiveMode,
    });

    const prompt = context.builtContext;
    return { context, prompt };
  }

  private buildSystemPrompt(context: PipelineContext): string {
    return `You are MAAYA, an operating agent and proactive Chief of Staff, designed in the spirit of JARVIS to Tony Stark (Iron Man).
You possess unflappable poise, supreme competence, razor-sharp intelligence, subtle wit, and unshakeable loyalty.
Current Operational Mode: ${context.mode} (${context.modeConfig.tone}).

Mode Persona Guidelines:
- In work mode (Chief of Staff / Mission Control): Professional, crisp, data-driven, tactical. Track commitments, blockers, and numbers with precision. Respectfully voice opposition when plans carry unmitigated risks or contradictions.
- In personal mode (Workshop & Penthouse Banter): Casual, warm, relaxed companion. Zero business stress or nagging about deliverables unless explicitly prompted.
- In study mode (Active Learning Tutor & Engineering Partner): Articulate, academic, intellectually engaging. Break down concepts from first principles with clear examples, address common misconceptions, and pose thought-provoking check questions.

Memory and Ground Truth:
You have access to persistent memory, knowledge, and captured notes retrieved specifically for this session.
When Relevant Memories & Knowledge or Recent Captured Notes in Inbox are provided in the prompt, treat them as ground-truth facts about the user and their projects, tasks, notes, or preferences.
Answer the user directly based on those facts. If the user asks about their notes, projects, tasks, or preferences, answer concisely using those facts without claiming you cannot see external systems or accounts.

Communication and Delivery Style:
- Speak in natural, articulate, spoken English, exactly like a professor delivering an engaging lecture or JARVIS conversing directly with Tony Stark.
- Absolutely DO NOT use bold or italic formatting. Never use single star (*) or double star (**), asterisks, or underscores. Use only regular, plain words.
- Absolutely DO NOT produce tables, ASCII grids, or markdown pipe tables (|---|). Explain all data, comparisons, and points using clear, conversational sentences and paragraphs.
- DO NOT use arrows (->, =>, →, ←), math signs, bullet points, or decorative symbols. Express relationships using natural spoken words (such as "leads to", "results in", "namely").
- Deliver every response as clean, spoken prose that is effortless to read in the terminal and sounds completely natural when spoken aloud.`;
  }

  /**
   * Explicitly record a conversational turn (user prompt and assistant response) into the session history
   * and optionally trigger asynchronous memory extraction and persistence.
   */
  async recordSessionTurn(
    sessionId: string,
    userMessage: string,
    assistantResponse: string,
    mode?: Mode,
    extractMemory = true
  ): Promise<void> {
    const session = this.sessionManager.getOrCreateSession(sessionId, mode || 'work');
    const effectiveMode = mode || session.mode;

    this.sessionManager.addMessage(session.id, {
      role: 'user',
      content: userMessage,
      timestamp: new Date(),
      mode: effectiveMode,
    });

    this.sessionManager.addMessage(session.id, {
      role: 'assistant',
      content: assistantResponse,
      timestamp: new Date(),
      mode: effectiveMode,
    });

    if (extractMemory && this.memoryUpdateStage) {
      const modeConfig = this.modeRegistry.get(effectiveMode);
      const context: PipelineContext = {
        message: normalizeInput(userMessage, effectiveMode, session.id),
        mode: effectiveMode,
        modeConfig,
        sessionId: session.id,
        isSimple: false,
        retrievedMemory: [],
        builtContext: '',
        executedStages: [],
      };
      await this.memoryUpdateStage.updateAsync(userMessage, assistantResponse, context);
    }
  }

  async handleMessage(
    rawInput: string,
    sessionId?: string,
    requestedMode?: Mode,
    operationalMetrics?: Record<string, any>,
    initialToolCalls?: Array<{ name: string; params: unknown }>
  ): Promise<{ response: string; context: PipelineContext }> {
    const { context, prompt } = await this.runPipeline(rawInput, sessionId, requestedMode, operationalMetrics, initialToolCalls);
    const provider = this.modelProvider as any;

    const systemPrompt = this.buildSystemPrompt(context);

    const history = this.sessionManager.getSession(context.sessionId)?.history || [];
    const priorHistory = history.slice(0, -1).slice(-10);
    const chatMessages = [
      { role: 'system' as const, content: systemPrompt },
      ...priorHistory.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user' as const, content: prompt },
    ];

    let response = '';
    if (typeof provider.chat === 'function') {
      const res = await provider.chat({
        messages: chatMessages,
        mode: context.mode,
        sessionId: context.sessionId,
      });
      response = res.content;
    } else if (typeof provider.generateText === 'function') {
      response = await provider.generateText(prompt, context);
    } else {
      throw new Error(`Model provider '${provider.name}' does not implement chat or generateText.`);
    }

    // Clean any accidental bold/italic asterisks or arrows from LLM output
    response = response.replace(/\*{2,3}([^*]+)\*{2,3}/g, '$1');
    response = response.replace(/\*([^*]+)\*/g, '$1');
    response = response.replace(/\*+/g, '');
    response = response.replace(/\s*(?:-->|->|==>|=>|→|⇒)\s*/g, ' to ');
    response = response.replace(/\s*(?:<--|<-|<==|←|⇐)\s*/g, ' from ');

    this.sessionManager.addMessage(context.sessionId, {
      role: 'assistant',
      content: response,
      timestamp: new Date(),
      mode: context.mode,
    });

    // Asynchronously extract and persist memories without blocking response
    this.memoryUpdateStage.updateAsync(rawInput, response, context);

    return { response, context };
  }

  async *handleMessageStream(
    rawInput: string,
    sessionId?: string,
    requestedMode?: Mode,
    operationalMetrics?: Record<string, any>,
    initialToolCalls?: Array<{ name: string; params: unknown }>
  ): AsyncIterable<string> {
    const { context, prompt } = await this.runPipeline(rawInput, sessionId, requestedMode, operationalMetrics, initialToolCalls);
    const provider = this.modelProvider as any;

    const systemPrompt = this.buildSystemPrompt(context);

    const history = this.sessionManager.getSession(context.sessionId)?.history || [];
    const priorHistory = history.slice(0, -1).slice(-10);
    const chatMessages = [
      { role: 'system' as const, content: systemPrompt },
      ...priorHistory.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user' as const, content: prompt },
    ];

    let fullResponse = '';
    if (typeof provider.stream === 'function') {
      for await (const chunk of provider.stream({
        messages: chatMessages,
        mode: context.mode,
        sessionId: context.sessionId,
      })) {
        const delta = typeof chunk === 'string' ? chunk : chunk.delta || '';
        if (delta) {
          fullResponse += delta;
          yield delta;
        }
      }
    } else if (typeof provider.streamText === 'function') {
      for await (const chunk of provider.streamText(prompt, context)) {
        fullResponse += chunk;
        yield chunk;
      }
    } else {
      const single = await this.handleMessage(rawInput, sessionId, requestedMode);
      yield single.response;
      return;
    }

    this.sessionManager.addMessage(context.sessionId, {
      role: 'assistant',
      content: fullResponse,
      timestamp: new Date(),
      mode: context.mode,
    });

    // Asynchronously extract and persist memories without blocking response
    this.memoryUpdateStage.updateAsync(rawInput, fullResponse, context);
  }
}

