import { RankedContext } from '../types.js';

export interface RelevanceContext {
  project?: string;
  person?: string;
  query?: string;
}

/**
 * Calculate temporal recency score using exponential half-life decay.
 * @param createdAt Creation date of memory or chunk
 * @param halfLifeDays Half-life in days (default: 30 days)
 * @returns Score in [0, 1] where 1 is brand new
 */
export function calculateTemporalScore(createdAt?: Date, halfLifeDays = 30): number {
  if (!createdAt) {
    return 0.5; // neutral baseline if unrecorded
  }

  const now = Date.now();
  const createdTime = createdAt instanceof Date ? createdAt.getTime() : new Date(createdAt).getTime();
  const diffDays = Math.max(0, (now - createdTime) / (1000 * 60 * 60 * 24));

  const lambda = Math.LN2 / halfLifeDays;
  const score = Math.exp(-lambda * diffDays);
  return Math.min(1, Math.max(0, Number(score.toFixed(4))));
}

/**
 * Check if string contains target token as whole word or substring.
 */
function matchesWord(text?: string, target?: string): boolean {
  if (!text || !target) return false;
  const lowerText = text.toLowerCase();
  const lowerTarget = target.toLowerCase();
  return lowerText.includes(lowerTarget);
}

/**
 * Calculate entity relevance score based on person relation and related entities.
 */
export function calculateEntityScore(item: RankedContext, context: RelevanceContext = {}): number {
  let score = 0;
  const itemPerson = item.metadata.personRelation || item.metadata.person || item.metadata.author;
  const itemEntities: string[] = Array.isArray(item.metadata.relatedEntities)
    ? item.metadata.relatedEntities
    : [];

  // Match target person in context
  if (context.person) {
    if (itemPerson && matchesWord(itemPerson, context.person)) {
      score += 0.8;
    }
    for (const ent of itemEntities) {
      if (matchesWord(ent, context.person)) {
        score += 0.6;
        break;
      }
    }
  }

  // Match entities against query text
  if (context.query) {
    if (itemPerson && matchesWord(context.query, itemPerson)) {
      score += 0.5;
    }
    for (const ent of itemEntities) {
      if (matchesWord(context.query, ent)) {
        score += 0.4;
        break;
      }
    }
  }

  return Math.min(1.0, score);
}

/**
 * Calculate project relevance score based on project relation or document title.
 */
export function calculateProjectScore(item: RankedContext, context: RelevanceContext = {}): number {
  let score = 0;
  const itemProject =
    item.metadata.projectRelation ||
    item.metadata.project ||
    item.metadata.documentTitle ||
    item.metadata.title;

  if (context.project) {
    if (itemProject && matchesWord(itemProject, context.project)) {
      score += 1.0;
    }
  }

  if (context.query && itemProject) {
    if (matchesWord(context.query, itemProject)) {
      score += 0.6;
    }
  }

  return Math.min(1.0, score);
}

/**
 * Enrich ranked context items with temporal, entity, and project relevance signals.
 */
export function applyRelevanceSignals(
  items: RankedContext[],
  context: RelevanceContext = {},
  halfLifeDays = 30
): RankedContext[] {
  return items.map((item) => {
    const temporalScore = calculateTemporalScore(item.createdAt, halfLifeDays);
    const entityScore = calculateEntityScore(item, context);
    const projectScore = calculateProjectScore(item, context);

    return {
      ...item,
      signals: {
        ...item.signals,
        temporalScore,
        entityScore,
        projectScore,
      },
    };
  });
}
