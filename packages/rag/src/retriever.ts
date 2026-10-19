import pg from 'pg';
import { MemoryDomain } from '@maaya/core';
import { ModelProvider } from '@maaya/models';
import { getPool } from '@maaya/memory';
import {
  KnowledgeSourceType,
  RAGQuery,
  RAGResult,
  RankedContext,
} from './types.js';
import { VectorSignalRetriever } from './signals/vector.js';
import { KeywordSignalRetriever } from './signals/keyword.js';
import { fuseRankings } from './fusion.js';
import { enforceContextBudget } from './budget.js';

export interface HybridRetrieverOptions {
  pool?: pg.Pool;
  modelProvider?: ModelProvider;
  vectorRetriever?: VectorSignalRetriever;
  keywordRetriever?: KeywordSignalRetriever;
}

export class HybridRetriever {
  private pool: pg.Pool;
  private modelProvider?: ModelProvider;
  private vectorRetriever: VectorSignalRetriever;
  private keywordRetriever: KeywordSignalRetriever;

  constructor(options: HybridRetrieverOptions = {}) {
    this.pool = options.pool || getPool();
    this.modelProvider = options.modelProvider;
    this.vectorRetriever =
      options.vectorRetriever || new VectorSignalRetriever({ pool: this.pool });
    this.keywordRetriever =
      options.keywordRetriever || new KeywordSignalRetriever({ pool: this.pool });
  }

  /**
   * Determine authorized retrieval domains based on sessionMode and allowCrossMode policy.
   * Default: [sessionMode, 'global'].
   * Reading across modes without explicit allowCrossMode is strictly blocked to prevent data leakage.
   */
  private resolveDomains(
    sessionMode: string,
    requestedDomains?: MemoryDomain[],
    allowCrossMode = false
  ): { domains: MemoryDomain[]; crossMode: boolean } {
    const validMode = (sessionMode?.toLowerCase() || 'personal') as MemoryDomain;
    const defaultScope: MemoryDomain[] = [validMode, 'global'];

    if (!requestedDomains || requestedDomains.length === 0) {
      return { domains: defaultScope, crossMode: false };
    }

    const uniqueRequested = Array.from(new Set(requestedDomains));
    const foreignDomains = uniqueRequested.filter((d) => d !== validMode && d !== 'global');

    if (foreignDomains.length > 0) {
      if (allowCrossMode) {
        // Explicitly authorized cross-mode retrieval
        return { domains: uniqueRequested, crossMode: true };
      } else {
        // Strictly isolate: strip unauthorized domains
        const safeDomains = uniqueRequested.filter((d) => d === validMode || d === 'global');
        return {
          domains: safeDomains.length > 0 ? safeDomains : defaultScope,
          crossMode: false,
        };
      }
    }

    return { domains: uniqueRequested, crossMode: false };
  }

  /**
   * Embed query string using model provider if available.
   */
  private async getEmbedding(query: string): Promise<number[] | undefined> {
    if (this.modelProvider && typeof this.modelProvider.embed === 'function') {
      try {
        const res = await this.modelProvider.embed(query);
        if (Array.isArray(res) && res.length > 0 && Array.isArray(res[0])) {
          return res[0];
        }
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  /**
   * Execute hybrid retrieval across pgvector similarity and full-text keyword search,
   * merged via Reciprocal Rank Fusion, enriched with relevance signals, and bounded by context budget.
   */
  async retrieve(ragQuery: RAGQuery): Promise<RAGResult> {
    const filters = ragQuery.filters || {};
    const { domains, crossMode } = this.resolveDomains(
      ragQuery.sessionMode,
      filters.domains,
      filters.allowCrossMode
    );

    const candidateLimit = Math.max((ragQuery.budget?.maxResults ?? 10) * 3, 30);

    // 1. Resolve embedding
    let embedding = ragQuery.embedding;
    if (!embedding) {
      embedding = await this.getEmbedding(ragQuery.query);
    }

    // 2. Concurrently fetch vector candidates and keyword candidates
    const [vectorCandidates, keywordCandidates] = await Promise.all([
      embedding && embedding.length > 0
        ? this.vectorRetriever.search(embedding, domains, filters, candidateLimit)
        : Promise.resolve([] as RankedContext[]),
      this.keywordRetriever.search(ragQuery.query, domains, filters, candidateLimit),
    ]);

    // 3. Reciprocal Rank Fusion
    const fused = fuseRankings(vectorCandidates, keywordCandidates, {
      relevanceContext: {
        project: ragQuery.currentContext?.project || filters.project,
        person: ragQuery.currentContext?.person || filters.person,
        query: ragQuery.query,
      },
    });

    // 4. Budget enforcement
    const budgeted = enforceContextBudget(fused, ragQuery.budget);

    // 5. Compute metadata
    const sourcesUsedSet = new Set<KnowledgeSourceType>();
    const retrievedDomainsSet = new Set<MemoryDomain>();

    for (const item of budgeted.items) {
      sourcesUsedSet.add(item.sourceType);
      retrievedDomainsSet.add(item.domain);
    }

    return {
      items: budgeted.items,
      totalTokens: budgeted.totalTokens,
      sourcesUsed: Array.from(sourcesUsedSet),
      crossMode,
      retrievedDomains: Array.from(retrievedDomainsSet),
      truncated: budgeted.truncated,
    };
  }

  /**
   * Query a single source independently (for targeted retrieval or inspection).
   */
  async queryBySource(
    sourceType: KnowledgeSourceType,
    ragQuery: RAGQuery
  ): Promise<RAGResult> {
    const filteredQuery: RAGQuery = {
      ...ragQuery,
      filters: {
        ...ragQuery.filters,
        sourceTypes: [sourceType],
      },
    };
    return this.retrieve(filteredQuery);
  }
}
