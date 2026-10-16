import { MemoryDomain } from '@maaya/core';

/**
 * MAAYA Hybrid RAG Subsystem (Phase 4)
 */
export interface RAGQuery {
  query: string;
  domain: MemoryDomain;
  limit?: number;
}
