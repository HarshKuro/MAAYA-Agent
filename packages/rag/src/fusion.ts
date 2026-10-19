import { RankedContext } from './types.js';
import {
  calculateEntityScore,
  calculateProjectScore,
  calculateTemporalScore,
  RelevanceContext,
} from './signals/relevance.js';

export interface RRFOptions {
  k?: number; // Smoothing factor, default 60
  vectorWeight?: number; // default 1.0
  keywordWeight?: number; // default 1.0
  relevanceContext?: RelevanceContext;
  halfLifeDays?: number;
}

/**
 * Combine multiple retrieval signal rankings using Reciprocal Rank Fusion (RRF).
 * Formula: RRF(d) = sum( w_s / (k + rank_s(d)) )
 * Enriched with entity, project, and temporal recency multipliers.
 */
export function fuseRankings(
  vectorItems: RankedContext[],
  keywordItems: RankedContext[],
  options: RRFOptions = {}
): RankedContext[] {
  const k = options.k ?? 60;
  const vectorWeight = options.vectorWeight ?? 1.0;
  const keywordWeight = options.keywordWeight ?? 1.0;
  const relCtx = options.relevanceContext ?? {};
  const halfLifeDays = options.halfLifeDays ?? 30;

  const itemMap = new Map<
    string,
    {
      item: RankedContext;
      vectorRank?: number;
      keywordRank?: number;
    }
  >();

  // 1. Index vector items by rank (1-indexed)
  vectorItems.forEach((item, index) => {
    itemMap.set(item.id, {
      item: { ...item },
      vectorRank: index + 1,
    });
  });

  // 2. Index keyword items by rank (1-indexed)
  keywordItems.forEach((item, index) => {
    const existing = itemMap.get(item.id);
    if (existing) {
      existing.keywordRank = index + 1;
      // Merge signals and metadata
      existing.item.signals.keywordScore = item.signals.keywordScore;
      existing.item.metadata = { ...existing.item.metadata, ...item.metadata };
    } else {
      itemMap.set(item.id, {
        item: { ...item },
        keywordRank: index + 1,
      });
    }
  });

  // 3. Compute RRF score + relevance multipliers
  const fusedItems: RankedContext[] = [];

  for (const entry of itemMap.values()) {
    const { item, vectorRank, keywordRank } = entry;

    let rrfScore = 0;
    if (vectorRank !== undefined) {
      rrfScore += vectorWeight / (k + vectorRank);
    }
    if (keywordRank !== undefined) {
      rrfScore += keywordWeight / (k + keywordRank);
    }

    // Calculate relevance multipliers
    const temporalScore = calculateTemporalScore(item.createdAt, halfLifeDays);
    const entityScore = calculateEntityScore(item, relCtx);
    const projectScore = calculateProjectScore(item, relCtx);

    const relevanceBoost = 0.3 * entityScore + 0.3 * projectScore + 0.1 * temporalScore;
    const finalScore = Number((rrfScore * (1.0 + relevanceBoost)).toFixed(6));

    fusedItems.push({
      ...item,
      score: finalScore,
      signals: {
        ...item.signals,
        temporalScore,
        entityScore,
        projectScore,
      },
    });
  }

  // 4. Sort descending by combined fused score
  fusedItems.sort((a, b) => b.score - a.score);

  return fusedItems;
}
