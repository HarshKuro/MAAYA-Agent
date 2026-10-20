import { TutorCheckResult } from './types.js';

export interface TutorEvaluationContext {
  query: string;
  assumptions?: string[];
  evidenceText?: string[];
}

export class TutorCheck {
  /**
   * Conduct a pedagogical Socratic evaluation for study mode.
   * Replaces adversarial opposition with constructive inquiry, flagging
   * unsupported claims, factual uncertainties, and likely misconceptions.
   */
  evaluate(context: TutorEvaluationContext): TutorCheckResult {
    const { query, assumptions = [] } = context;
    const lower = query.toLowerCase();

    const factualUncertainty: string[] = [];
    const unsupportedClaims: string[] = [];
    const likelyMisconceptions: string[] = [];
    const socraticQuestions: string[] = [];

    // Check for common conceptual confusions
    if (/\b(async|asynchronous)\b/i.test(lower) && /\bparallel(ism)?\b/i.test(lower)) {
      likelyMisconceptions.push(
        'Concurrency vs. Parallelism: Asynchronous execution does not necessarily mean code is executing in parallel on multiple CPU cores.'
      );
      socraticQuestions.push(
        'How does the single-threaded event loop in Node.js achieve concurrency without multi-core parallel execution?'
      );
    }

    if (/\b(nosql|mongo)\b/i.test(lower) && /\bfaster than (sql|postgres)\b/i.test(lower)) {
      likelyMisconceptions.push(
        'Database Performance vs Schema Flexibility: NoSQL is not inherently faster than relational databases; performance depends on access patterns and indexing.'
      );
      socraticQuestions.push(
        'Under what specific read/write profiles does a document store outperform an indexed relational table?'
      );
    }

    if (/\b(start|launch|take on)\b.*\bproject\b/i.test(lower)) {
      unsupportedClaims.push(
        'Assumes capacity and baseline velocity without reviewing prior milestone completions.'
      );
      socraticQuestions.push(
        'What criteria will you use to measure whether your current learning objectives are met before splitting attention?'
      );
    }

    // Evaluate user-provided assumptions
    for (const a of assumptions) {
      unsupportedClaims.push(`Premise requires empirical proof: "${a}"`);
    }

    // Default Socratic question if none specific was triggered
    if (socraticQuestions.length === 0) {
      socraticQuestions.push(
        'What edge cases or constraints might challenge the primary assumption in your proposal?'
      );
    }

    const recommendation =
      likelyMisconceptions.length > 0
        ? 'Review core concepts through targeted experimentation before committing to this mental model.'
        : 'Explore the underlying trade-offs using Socratic questions.';

    return {
      isTutorMode: true,
      factualUncertainty: factualUncertainty.length > 0 ? factualUncertainty : undefined,
      unsupportedClaims: unsupportedClaims.length > 0 ? unsupportedClaims : undefined,
      likelyMisconceptions: likelyMisconceptions.length > 0 ? likelyMisconceptions : undefined,
      socraticQuestions,
      recommendation,
    };
  }
}
