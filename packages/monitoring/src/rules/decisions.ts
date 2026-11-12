import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';

export class DecisionConflictDetectionRule implements BaseDetectionRule {
  readonly id = 'decision_conflict_rule';
  readonly name = 'Decision Contradiction and Conflict Monitor';
  readonly category: ProactiveCategory = 'decisions';
  readonly defaultPriority: ProactivePriority = 'high';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['work'];

  private pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const notifications: NewProactiveNotification[] = [];
    if (context.mode !== 'work') {
      return { triggered: false, notifications: [] };
    }

    const similarityThreshold = Number(context.thresholds?.similarityThreshold ?? 0.3);

    // Query recent decisions from the memories table (type = 'decision')
    const recentDecisionsQuery = `
      SELECT id, content, domain, project_relation, created_at
      FROM memories
      WHERE type = 'decision'
        AND domain IN ('work', 'global')
        AND created_at >= NOW() - INTERVAL '7 days'
      ORDER BY created_at DESC
      LIMIT 20;
    `;
    const recentRes = await this.pool.query(recentDecisionsQuery);

    for (const recent of recentRes.rows) {
      // Find earlier decisions that are textually or semantically related via pg_trgm similarity
      const candidatePriorQuery = `
        SELECT id, content, domain, project_relation, created_at,
               similarity(content, $2) as sim_score
        FROM memories
        WHERE type = 'decision'
          AND domain IN ('work', 'global')
          AND id != $1
          AND created_at < $3
          AND similarity(content, $2) >= $4
        ORDER BY sim_score DESC
        LIMIT 3;
      `;
      const priorRes = await this.pool.query(candidatePriorQuery, [
        recent.id,
        recent.content,
        recent.created_at,
        similarityThreshold,
      ]);

      for (const prior of priorRes.rows) {
        // Detect polarity contradiction or directive changes
        const hasConflict = this.detectSemanticConflict(recent.content, prior.content);
        if (hasConflict) {
          notifications.push({
            ruleId: this.id,
            category: this.category,
            evidenceType: 'decision',
            evidenceId: recent.id,
            title: `Contradictory Decision Detected`,
            message: `Recent decision "${recent.content}" (ID: ${recent.id}) contradicts earlier established decision (ID: ${prior.id}): "${prior.content}".`,
            activeMode: context.mode,
            priority: 'high',
          });
          break; // Stop after flagging one strong contradiction per recent decision
        }
      }
    }

    return {
      triggered: notifications.length > 0,
      notifications,
    };
  }

  /**
   * Evaluates whether two related decision statements contradict or conflict with each other.
   */
  private detectSemanticConflict(recent: string, prior: string): boolean {
    const rLower = recent.toLowerCase();
    const pLower = prior.toLowerCase();

    // 1. Explicit negation / opposition signals
    const conflictPhrases = [
      'instead of',
      'no longer',
      'switch to',
      'revert to',
      'replaced with',
      'deprecate',
      'not use',
      'do not use',
      'abandon',
      'remove',
      'contrary to',
    ];

    for (const phrase of conflictPhrases) {
      if (rLower.includes(phrase)) {
        return true;
      }
    }

    // 2. Direct technological / architectural opposition pairs
    const oppositionPairs: [string, string][] = [
      ['postgresql', 'mongodb'],
      ['mysql', 'mongodb'],
      ['sqlite', 'postgresql'],
      ['rest', 'graphql'],
      ['docker', 'baremetal'],
      ['cloud', 'local-only'],
      ['ollama', 'openrouter'],
      ['fastapi', 'express'],
      ['react', 'vue'],
    ];

    for (const [techA, techB] of oppositionPairs) {
      const recentHasA = rLower.includes(techA);
      const recentHasB = rLower.includes(techB);
      const priorHasA = pLower.includes(techA);
      const priorHasB = pLower.includes(techB);

      if ((recentHasA && priorHasB) || (recentHasB && priorHasA)) {
        return true;
      }
    }

    // 3. Negation flip check: one has "not" / "don't" / "never" while other does not
    const negationRegex = /\b(not|never|no|cannot|don't|won't)\b/i;
    const recentHasNeg = negationRegex.test(rLower);
    const priorHasNeg = negationRegex.test(pLower);

    if (recentHasNeg !== priorHasNeg) {
      return true;
    }

    return false;
  }
}

