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
  CriticStage,
  MemoryUpdateStage,
  HybridRetrieverLike,
  ReasoningEngineLike,
} from './pipeline.js';

export interface MaayaCoreOptions {
  modelProvider?: ModelProvider;
  modeRegistry?: ModeRegistry;
  sessionManager?: SessionManager;
  memoryStore?: MemoryStore;
  hybridRetriever?: HybridRetrieverLike;
  reasoningEngine?: ReasoningEngineLike;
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
  readonly toolSelectionStage = new ToolSelectionStage();
  readonly permissionCheckStage = new PermissionCheckStage();
  readonly toolExecutionStage = new ToolExecutionStage();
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

  async runPipeline(
    rawInput: string,
    sessionId?: string,
    requestedMode?: Mode,
    operationalMetrics?: Record<string, any>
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

  async handleMessage(
    rawInput: string,
    sessionId?: string,
    requestedMode?: Mode,
    operationalMetrics?: Record<string, any>
  ): Promise<{ response: string; context: PipelineContext }> {
    const { context, prompt } = await this.runPipeline(rawInput, sessionId, requestedMode, operationalMetrics);
    const provider = this.modelProvider as any;

    const systemPrompt = `You are MAAYA, an operating agent and proactive Chief of Staff.
Mode: ${context.mode} (${context.modeConfig.tone}).
You have access to persistent memory and knowledge retrieved specifically for this session.
When Relevant Memories & Knowledge are provided in the prompt, treat them as ground-truth facts about the user and their projects, tasks, or preferences.
Answer the user directly based on those facts. If the user asks about their projects, tasks, or preferences, answer concisely using those memories without claiming you cannot see external systems or accounts.`;

    const chatMessages = [
      { role: 'system' as const, content: systemPrompt },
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
    operationalMetrics?: Record<string, any>
  ): AsyncIterable<string> {
    const { context, prompt } = await this.runPipeline(rawInput, sessionId, requestedMode, operationalMetrics);
    const provider = this.modelProvider as any;

    const systemPrompt = `You are MAAYA, an operating agent and proactive Chief of Staff.
Mode: ${context.mode} (${context.modeConfig.tone}).
You have access to persistent memory and knowledge retrieved specifically for this session.
When Relevant Memories & Knowledge are provided in the prompt, treat them as ground-truth facts about the user and their projects, tasks, or preferences.
Answer the user directly based on those facts. If the user asks about their projects, tasks, or preferences, answer concisely using those memories without claiming you cannot see external systems or accounts.`;

    const chatMessages = [
      { role: 'system' as const, content: systemPrompt },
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

