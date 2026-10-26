import { TriageDestination, TriageSuggestion, InboxItem } from './types.js';

export interface TriageRule {
  pattern: RegExp;
  destination: TriageDestination;
  confidence: number;
  reason: string;
}

export class InboxTriageEngine {
  private rules: TriageRule[] = [
    {
      pattern: /^(discard|delete|test|asdf|junk|cancel)\b/i,
      destination: 'discard',
      confidence: 0.95,
      reason: 'Matches test/discard keyword pattern',
    },
    {
      pattern: /(promise[ds]?\s+to|committed\s+to|will\s+deliver\s+by|owe[s]?\s+|by\s+(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\s+week)|promised\s+[a-z]+)/i,
      destination: 'commitment',
      confidence: 0.88,
      reason: 'Contains commitment promise or interpersonal due date',
    },
    {
      pattern: /^(todo:?|task:?|need to|must\s+|remember to|fix\s+|implement\s+|deploy\s+|ship\s+|refactor\s+|schedule\s+)/i,
      destination: 'task',
      confidence: 0.85,
      reason: 'Imperative action verb or task prefix',
    },
    {
      pattern: /(definition:?|formula:?|theorem:?|concept:?|algorithm:?|study\s+|learn\s+|read\s+about|flashcard:?|quiz:?|in\s+(python|typescript|rust|math|physics|biology|chemistry))\b/i,
      destination: 'study_fact',
      confidence: 0.82,
      reason: 'Knowledge, concept definition, or academic study subject topic',
    },
    {
      pattern: /(prefer[s]?|favorite|birthday|lives in|works at|met with|talked with|contact\s+info|email is|phone is|loves|hates)\b/i,
      destination: 'memory',
      confidence: 0.80,
      reason: 'Personal fact, preference, or relational attribute',
    },
  ];

  /**
   * Classify a raw inbox note using fast deterministic heuristics.
   * Completely local and zero model overhead.
   */
  classify(text: string, activeMode: string = 'work'): TriageSuggestion {
    const trimmed = text.trim();

    for (const rule of this.rules) {
      if (rule.pattern.test(trimmed)) {
        return {
          destination: rule.destination,
          confidence: rule.confidence,
          reason: rule.reason,
          extractedDetails: this.extractMetadata(trimmed, rule.destination),
        };
      }
    }

    // Default heuristics based on active mode
    if (activeMode === 'study') {
      return {
        destination: 'study_fact',
        confidence: 0.65,
        reason: 'Captured while in study mode without explicit action prefixes',
        extractedDetails: this.extractMetadata(trimmed, 'study_fact'),
      };
    }

    if (activeMode === 'work') {
      return {
        destination: 'task',
        confidence: 0.60,
        reason: 'Captured while in work mode; default action item',
        extractedDetails: this.extractMetadata(trimmed, 'task'),
      };
    }

    return {
      destination: 'memory',
      confidence: 0.60,
      reason: 'General observation or thought suitable for persistent memory',
      extractedDetails: this.extractMetadata(trimmed, 'memory'),
    };
  }

  private extractMetadata(text: string, destination: TriageDestination): Record<string, unknown> {
    const details: Record<string, unknown> = {};

    if (destination === 'commitment' || destination === 'task') {
      // Extract possible due date keywords
      const dateMatch = text.match(/by\s+(tomorrow|next\s+week|[0-9]{4}-[0-9]{2}-[0-9]{2}|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i);
      if (dateMatch) {
        details.due = dateMatch[1];
      }
      // Extract possible person
      const personMatch = text.match(/(?:to|with|for)\s+([A-Z][a-z]+)/);
      if (personMatch) {
        details.person = personMatch[1];
      }
    }

    if (destination === 'study_fact') {
      // Extract possible subject tag like [Physics] or "in Python"
      const tagMatch = text.match(/\[([a-zA-Z0-9_\-\s]+)\]|in\s+([a-zA-Z0-9_\-]+)/i);
      if (tagMatch) {
        details.subject = tagMatch[1] || tagMatch[2];
      }
    }

    return details;
  }
}
