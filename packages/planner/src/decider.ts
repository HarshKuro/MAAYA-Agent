/**
 * Fast Decision Engine: answers bounded micro-questions so the main planner
 * only plans:
 * - isForMe(utterance): is this speech directed at MAAYA?
 * - isDone(task, observations): is the current task complete?
 * - isRisky(action, context): risk score 0..1 for irreversible/high-risk actions
 * - isStale(frameAgeMs, changed): is the current plan stale?
 * Inspired by Freefall decide/ (MIT License — see THIRD_PARTY_NOTICES.md).
 */

export interface DecisionAnswer {
  yes: boolean;
  score: number; // 0..1
  reason: string;
  source: 'local' | 'model' | 'fake';
}

export interface Decider {
  readonly name: string;
  isForMe(utterance: string, activeSession?: boolean): Promise<DecisionAnswer>;
  isDone(task: string, recentResults: string[]): Promise<DecisionAnswer>;
  isRisky(commandRaw: string, targetLabel?: string): Promise<DecisionAnswer>;
  isStale(frameAgeMs: number, screenChangedSincePlan: boolean): Promise<DecisionAnswer>;
}

const RISKY_WORDS = /\b(send|delete|remove|trash|pay|buy|purchase|checkout|transfer|wire|password|credential|sign\s*in|submit|publish|shutdown|restart|format|rm\s+-rf|alt\+f4|cmd\+q)\b/i;
const DIRECT_VERBS = /^(?:open|click|scroll|type|press|find|search|close|go|switch|zoom|show|tell|check|read|draft|remind|capture|note|maaya|hey\s+maaya|please)\b/i;

export class LocalHeuristicDecider implements Decider {
  readonly name = 'local';

  async isForMe(utterance: string, activeSession = false): Promise<DecisionAnswer> {
    const clean = utterance.trim();
    if (!clean) return { yes: false, score: 0, reason: 'Empty utterance', source: 'local' };
    if (/\bmaaya\b/i.test(clean)) {
      return { yes: true, score: 0.98, reason: 'Directly addressed MAAYA', source: 'local' };
    }
    if (DIRECT_VERBS.test(clean)) {
      return { yes: true, score: 0.85, reason: 'Matches imperative command verb', source: 'local' };
    }
    if (activeSession && clean.split(/\s+/).length >= 2) {
      return { yes: true, score: 0.72, reason: 'Active session continuation', source: 'local' };
    }
    return { yes: false, score: 0.2, reason: 'Ambient or non-command speech', source: 'local' };
  }

  async isDone(task: string, recentResults: string[]): Promise<DecisionAnswer> {
    const joined = recentResults.join(' ').toLowerCase();
    if (joined.includes('done ') || joined.includes('verified open') || joined.includes('completed')) {
      return { yes: true, score: 0.9, reason: 'Observed completion signal', source: 'local' };
    }
    return { yes: false, score: 0.25, reason: `Task '${task.slice(0, 40)}' still in progress`, source: 'local' };
  }

  async isRisky(commandRaw: string, targetLabel = ''): Promise<DecisionAnswer> {
    const combined = `${commandRaw} ${targetLabel}`;
    if (RISKY_WORDS.test(combined)) {
      return { yes: true, score: 0.9, reason: 'Matches irreversible/sensitive action keyword', source: 'local' };
    }
    return { yes: false, score: 0.1, reason: 'Routine non-destructive action', source: 'local' };
  }

  async isStale(frameAgeMs: number, screenChangedSincePlan: boolean): Promise<DecisionAnswer> {
    if (screenChangedSincePlan && frameAgeMs > 500) {
      return { yes: true, score: 0.85, reason: 'Screen changed after plan was generated', source: 'local' };
    }
    if (frameAgeMs > 10_000) {
      return { yes: true, score: 0.8, reason: 'Frame older than 10 seconds', source: 'local' };
    }
    return { yes: false, score: 0.1, reason: 'Plan is fresh', source: 'local' };
  }
}

export class StructuredModelDecider implements Decider {
  readonly name = 'structured';
  private readonly fallback = new LocalHeuristicDecider();
  private readonly askModel: (prompt: string) => Promise<string>;
  private readonly timeoutMs: number;

  constructor(askModel: (prompt: string) => Promise<string>, timeoutMs = 1500) {
    this.askModel = askModel;
    this.timeoutMs = timeoutMs;
  }

  private async query(prompt: string, fallbackFn: () => Promise<DecisionAnswer>): Promise<DecisionAnswer> {
    try {
      const text = await Promise.race([
        this.askModel(prompt),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('decider_timeout')), this.timeoutMs)),
      ]);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const score = Math.max(0, Math.min(1, Number(parsed.score ?? (parsed.yes ? 0.9 : 0.1))));
        return {
          yes: Boolean(parsed.yes),
          score,
          reason: String(parsed.reason ?? 'Model decision'),
          source: 'model',
        };
      }
    } catch {
      // Timeout or malformed output falls back safely to deterministic local heuristic
    }
    return fallbackFn();
  }

  isForMe(utterance: string, activeSession = false): Promise<DecisionAnswer> {
    return this.query(
      `Reply JSON {"yes":bool,"score":0..1,"reason":str}. Is this speech directed at the AI assistant? "${utterance}"`,
      () => this.fallback.isForMe(utterance, activeSession)
    );
  }

  isDone(task: string, recentResults: string[]): Promise<DecisionAnswer> {
    return this.query(
      `Reply JSON {"yes":bool,"score":0..1,"reason":str}. Is task "${task}" complete given results: ${recentResults.join('; ')}?`,
      () => this.fallback.isDone(task, recentResults)
    );
  }

  isRisky(commandRaw: string, targetLabel = ''): Promise<DecisionAnswer> {
    return this.query(
      `Reply JSON {"yes":bool,"score":0..1,"reason":str}. Does "${commandRaw}" on "${targetLabel}" send, delete, pay, or enter credentials?`,
      () => this.fallback.isRisky(commandRaw, targetLabel)
    );
  }

  isStale(frameAgeMs: number, screenChangedSincePlan: boolean): Promise<DecisionAnswer> {
    return this.fallback.isStale(frameAgeMs, screenChangedSincePlan);
  }
}

export class FakeDecider implements Decider {
  readonly name = 'fake';
  overrides: Partial<Record<'isForMe' | 'isDone' | 'isRisky' | 'isStale', DecisionAnswer>> = {};

  async isForMe(): Promise<DecisionAnswer> {
    return this.overrides.isForMe ?? { yes: true, score: 1, reason: 'fake', source: 'fake' };
  }
  async isDone(): Promise<DecisionAnswer> {
    return this.overrides.isDone ?? { yes: false, score: 0, reason: 'fake', source: 'fake' };
  }
  async isRisky(): Promise<DecisionAnswer> {
    return this.overrides.isRisky ?? { yes: false, score: 0, reason: 'fake', source: 'fake' };
  }
  async isStale(): Promise<DecisionAnswer> {
    return this.overrides.isStale ?? { yes: false, score: 0, reason: 'fake', source: 'fake' };
  }
}
