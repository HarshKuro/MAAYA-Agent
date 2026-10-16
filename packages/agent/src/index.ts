import { PipelineContext } from '@maaya/core';

export interface RouteClassification {
  isSimple: boolean;
  intent: 'greeting' | 'query' | 'planning' | 'tool_execution' | 'unknown';
  confidence: number;
}

export class AgentRouter {
  classify(input: string, context?: PipelineContext): RouteClassification {
    const text = input.trim().toLowerCase();

    // Check for greetings and simple queries
    if (/^(hi|hello|hey|yo|greetings|good morning|good evening)\b/i.test(text)) {
      return { isSimple: true, intent: 'greeting', confidence: 0.95 };
    }

    if (/what (time|date|day) is it/i.test(text)) {
      return { isSimple: true, intent: 'query', confidence: 0.9 };
    }

    // Explicit requests for planning or tools
    if (/plan|schedule|roadmap|build|create|execute|delete|modify/i.test(text)) {
      return { isSimple: false, intent: 'planning', confidence: 0.85 };
    }

    // Default short queries without verbs as simple
    const wordCount = text.split(/\s+/).length;
    if (wordCount <= 3 && !text.includes('?')) {
      return { isSimple: true, intent: 'query', confidence: 0.7 };
    }

    return { isSimple: false, intent: 'unknown', confidence: 0.8 };
  }
}
