import { MemoryStore } from '@maaya/core';
import { HybridRetriever } from './retriever.js';

/**
 * Adapter that presents a HybridRetriever as a Core-compatible MemoryStore.
 */
export class CoreHybridRetrieverAdapter implements MemoryStore {
  private retriever: HybridRetriever;

  constructor(retriever: HybridRetriever) {
    this.retriever = retriever;
  }

  getRetriever(): HybridRetriever {
    return this.retriever;
  }

  async retrieve(query: string, domain: string, limit = 5): Promise<string[]> {
    const res = await this.retriever.retrieve({
      query,
      sessionMode: domain,
      budget: { maxResults: limit },
    });
    return res.items.map((item) => `[${item.sourceType}:${item.domain}] ${item.content}`);
  }
}
