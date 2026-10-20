import { PipelineContext } from '@maaya/core';
import { DecisionCategory, DecisionProposal, DecisionStakes } from './types.js';

export interface RouteClassification {
  isSimple: boolean;
  isDecision: boolean;
  intent: 'greeting' | 'factual_query' | 'decision_proposal' | 'planning' | 'tool_execution' | 'general';
  confidence: number;
  decisionProposal?: DecisionProposal;
}

export class DecisionClassifier {
  /**
   * Determine if input represents a meaningful decision proposal or a simple query.
   */
  classify(input: string, _context?: PipelineContext): DecisionProposal {
    const text = input.trim();
    const lower = text.toLowerCase();

    // 1. Check for simple factual questions or casual chit-chat
    const isGreeting = /^(hi|hello|hey|yo|greetings|good morning|good evening)\b/i.test(lower);
    const isFactualQuery = /^(what|who|when|where|why|how|can you explain|define|is it true)\b/i.test(lower);
    const isTimeOrDate = /what (time|date|day) is it/i.test(lower);

    if (isGreeting || isTimeOrDate || (isFactualQuery && !/\b(should I|can I|let's|decision|choose|migrate|invest)\b/i.test(lower))) {
      return {
        isDecision: false,
        intent: isGreeting ? 'greeting' : 'factual_query',
        category: 'general',
        stakes: 'low',
        proposalSummary: text,
        assumptions: [],
      };
    }

    // 2. Detect Decision Categories
    let category: DecisionCategory = 'general';
    let isDecision = false;
    let stakes: DecisionStakes = 'low';

    // A. Starting a new project / venture
    if (/\b(start|begin|launch|create|take on|kick off|open up)\b.*\b(project|client|venture|initiative|product|app|service|business)\b/i.test(lower) ||
        /\bwant to start another project\b/i.test(lower)) {
      category = 'new_project';
      isDecision = true;
      stakes = 'high';
    }
    // B. Financial commitment / investment / expenditure
    else if (/\b(spend|invest|allocate|budget|fund|buy|hire|purchase|\$|dollars|rupees|euros)\b/i.test(lower)) {
      category = 'financial';
      isDecision = true;
      const amountMatch = lower.match(/(?:[\$€£]|rs\.?)\s*(\d+(?:,\d+)*(?:\.\d+)?)|(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:dollars|rupees|k\b)/i);
      if (amountMatch) {
        const val = parseFloat((amountMatch[1] || amountMatch[2]).replace(/,/g, ''));
        stakes = val > 5000 ? 'critical' : 'high';
      } else {
        stakes = 'high';
      }
    }
    // C. Architectural shift or migration
    else if (/\b(rewrite|migrate|replace|switch from|refactor completely|drop support for)\b/i.test(lower)) {
      category = 'architectural';
      isDecision = true;
      stakes = 'high';
    }
    // D. Deletion or cancellation
    else if (/\b(delete|drop|remove|purge|cancel|terminate|abandon)\b/i.test(lower)) {
      category = 'deletion';
      isDecision = true;
      stakes = /\b(production|database|cluster|contract|client)\b/i.test(lower) ? 'critical' : 'medium';
    }
    // E. Workload / schedule commitment
    else if (/\b(promise|commit to|agree to deliver|deadline|work all weekend|take this on)\b/i.test(lower)) {
      category = 'workload';
      isDecision = true;
      stakes = 'medium';
    }
    // F. General explicit decision request
    else if (/\b(should i|i'm thinking of|i decide to|we must choose|my decision is)\b/i.test(lower)) {
      isDecision = true;
      stakes = 'medium';
    }

    // Extract basic assumptions implied by the proposal
    const assumptions: string[] = [];
    if (isDecision) {
      if (category === 'new_project') {
        assumptions.push('Current project commitments leave enough available capacity.');
        assumptions.push('Existing follow-ups and clients are not neglected.');
      } else if (category === 'financial') {
        assumptions.push('Expected return outweighs capital expenditure.');
        assumptions.push('Cash flow and pending receivables sustain this expense.');
      } else if (category === 'architectural') {
        assumptions.push('Migration cost and downtime risk are justified by performance or maintenance gains.');
      }
    }

    return {
      isDecision,
      intent: isDecision ? 'decision_proposal' : 'general',
      category,
      stakes,
      proposalSummary: text,
      assumptions,
    };
  }
}

export class AgentRouter {
  private classifier = new DecisionClassifier();

  classify(input: string, context?: PipelineContext): RouteClassification {
    const text = input.trim().toLowerCase();

    // Greetings
    if (/^(hi|hello|hey|yo|greetings|good morning|good evening)\b/i.test(text)) {
      return {
        isSimple: true,
        isDecision: false,
        intent: 'greeting',
        confidence: 0.95,
      };
    }

    // Simple time/date or factual queries
    if (/what (time|date|day) is it/i.test(text)) {
      return {
        isSimple: true,
        isDecision: false,
        intent: 'factual_query',
        confidence: 0.9,
      };
    }

    // Check decision classifier
    const decision = this.classifier.classify(input, context);
    if (decision.isDecision) {
      return {
        isSimple: false,
        isDecision: true,
        intent: 'decision_proposal',
        confidence: 0.9,
        decisionProposal: decision,
      };
    }

    // Explicit requests for planning or tools
    if (/plan|schedule|roadmap|build|create|execute|delete|modify/i.test(text)) {
      return {
        isSimple: false,
        isDecision: false,
        intent: 'planning',
        confidence: 0.85,
      };
    }

    // Default short queries without action verbs as simple
    const wordCount = text.split(/\s+/).length;
    if (wordCount <= 3 && !text.includes('?')) {
      return {
        isSimple: true,
        isDecision: false,
        intent: 'general',
        confidence: 0.7,
      };
    }

    return {
      isSimple: false,
      isDecision: false,
      intent: 'general',
      confidence: 0.8,
    };
  }
}
