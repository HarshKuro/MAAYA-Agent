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
  executedStages: string[];
}

export interface PipelineStage<TInput = unknown, TOutput = unknown> {
  name: string;
  execute(context: PipelineContext, input?: TInput): Promise<TOutput>;
}

export interface ModelProvider {
  name: string;
  generateText(prompt: string, context?: PipelineContext): Promise<string>;
  streamText(prompt: string, context?: PipelineContext): AsyncIterable<string>;
}

/**
 * Default mock/test ModelProvider for Phase 1
 */
export class DefaultModelProvider implements ModelProvider {
  name = 'default-test-provider';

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


// Stage 3: Memory Retrieval Stage (Stub for Phase 3/4)
export class MemoryRetrievalStage implements PipelineStage {
  name = 'memory-retrieval';

  async execute(context: PipelineContext): Promise<string[]> {
    context.executedStages.push(this.name);
    // In Phase 1, memory retrieval is a stub returning mode-scoped dummy item
    context.retrievedMemory = [`[stub memory for domain: ${context.mode}]`];
    return context.retrievedMemory;
  }
}

// Stage 4: Context Builder Stage
export class ContextBuilderStage implements PipelineStage {
  name = 'context-builder';

  async execute(context: PipelineContext): Promise<string> {
    context.executedStages.push(this.name);
    context.builtContext = `Mode: ${context.mode} (${context.modeConfig.tone})\nUser: ${context.message.normalizedText}`;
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

// Stage 10: Memory Update Stage (Stub for Phase 3)
export class MemoryUpdateStage implements PipelineStage {
  name = 'memory-update';

  async execute(context: PipelineContext): Promise<void> {
    context.executedStages.push(this.name);
    // Stub
  }
}
