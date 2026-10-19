import { MemoryDomain } from '@maaya/core';

/**
 * The four distinct MAAYA knowledge sources (Phase 4 requirement: keep distinct).
 */
export type KnowledgeSourceType =
  | 'structured_memory'
  | 'semantic_memory'
  | 'conversation'
  | 'knowledge_base';

export interface SignalScores {
  vectorScore?: number;
  keywordScore?: number;
  temporalScore?: number;
  entityScore?: number;
  projectScore?: number;
}

export interface RankedContext {
  id: string;
  sourceType: KnowledgeSourceType;
  domain: MemoryDomain;
  content: string;
  score: number;
  tokenCount: number;
  signals: SignalScores;
  metadata: Record<string, any>;
  createdAt?: Date;
}

export interface RAGQueryFilters {
  /**
   * Explicit domains to retrieve from. Default is [sessionMode, 'global'].
   */
  domains?: MemoryDomain[];

  /**
   * Reading across modes needs an explicit user flag.
   * If false, queries requesting foreign domains are rejected or restricted to [sessionMode, 'global'].
   */
  allowCrossMode?: boolean;

  /**
   * Subset of knowledge sources to query (defaults to all 4).
   */
  sourceTypes?: KnowledgeSourceType[];

  /**
   * Specific memory types to filter by (e.g. ['FACT', 'DECISION']).
   */
  memoryTypes?: string[];

  /**
   * Specific project relation to filter by.
   */
  project?: string;

  /**
   * Specific person relation to filter by.
   */
  person?: string;

  /**
   * Temporal time range filter.
   */
  timeRange?: {
    start?: Date;
    end?: Date;
  };
}

export interface RAGBudgetOptions {
  /**
   * Maximum token budget for retrieved context (never exceeds this limit).
   * Default: 2048.
   */
  maxTokens?: number;

  /**
   * Maximum number of items returned. Default: 10.
   */
  maxResults?: number;

  /**
   * Minimum relevance score threshold.
   */
  minScore?: number;
}

export interface RAGQuery {
  query: string;
  sessionMode: string;
  filters?: RAGQueryFilters;
  budget?: RAGBudgetOptions;
  embedding?: number[];
  currentContext?: {
    project?: string;
    person?: string;
  };
}

export interface RAGResult {
  items: RankedContext[];
  totalTokens: number;
  sourcesUsed: KnowledgeSourceType[];
  crossMode: boolean;
  retrievedDomains: MemoryDomain[];
  truncated: boolean;
}

export interface DocumentRecord {
  id: string;
  domain: MemoryDomain;
  title: string;
  sourceType: string;
  sourcePath?: string;
  createdAt: Date;
  updatedAt: Date;
  metadata: Record<string, any>;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  domain: MemoryDomain;
  chunkIndex: number;
  content: string;
  tokenCount: number;
  embedding?: number[];
  createdAt: Date;
  metadata: Record<string, any>;
}

export interface IngestionOptions {
  domain: MemoryDomain;
  title: string;
  sourceType?: string;
  sourcePath?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  metadata?: Record<string, any>;
}
