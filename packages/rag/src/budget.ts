import { RAGBudgetOptions, RankedContext } from './types.js';

export interface BudgetEnforcementResult {
  items: RankedContext[];
  totalTokens: number;
  truncated: boolean;
  totalCandidates: number;
}

/**
 * Enforce context token budget and result limits without cutting mid-chunk.
 * Items are evaluated in ranked order; once adding the next item would breach
 * the configured maxTokens budget, retrieval terminates cleanly.
 */
export function enforceContextBudget(
  rankedItems: RankedContext[],
  budget: RAGBudgetOptions = {}
): BudgetEnforcementResult {
  const maxTokens = budget.maxTokens ?? 2048;
  const maxResults = budget.maxResults ?? 10;
  const minScore = budget.minScore ?? 0.0;

  const selected: RankedContext[] = [];
  let currentTokens = 0;
  let truncated = false;

  for (let i = 0; i < rankedItems.length; i++) {
    const item = rankedItems[i];

    if (item.score < minScore) {
      continue;
    }

    if (selected.length >= maxResults) {
      truncated = true;
      break;
    }

    const itemTokens = item.tokenCount > 0 ? item.tokenCount : 1;

    // Check if adding this item exceeds the hard token limit
    if (currentTokens + itemTokens > maxTokens) {
      truncated = true;
      // Do not cut mid-chunk — preserve semantic completeness
      break;
    }

    selected.push(item);
    currentTokens += itemTokens;
  }

  return {
    items: selected,
    totalTokens: currentTokens,
    truncated: truncated || selected.length < rankedItems.length,
    totalCandidates: rankedItems.length,
  };
}
