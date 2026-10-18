import { MemoryRepository } from './repository.js';
import { MemoryExtractor } from './extractor.js';
import { MemoryDomain } from './types.js';

export interface MemoryStore {
  retrieve(query: string, domain: string, limit?: number): Promise<string[]>;
  saveAsync?(userMessage: string, assistantResponse: string, context: any): Promise<void>;
}

export class CoreMemoryAdapter implements MemoryStore {
  private repository: MemoryRepository;
  private extractor: MemoryExtractor;

  constructor(repository?: MemoryRepository, extractor?: MemoryExtractor) {
    this.repository = repository || new MemoryRepository();
    this.extractor = extractor || new MemoryExtractor(this.repository);
  }

  async retrieve(query: string, domain: string, limit = 5): Promise<string[]> {
    try {
      const validDomains: MemoryDomain[] = ['work', 'personal', 'study', 'global'];
      const targetDomain: MemoryDomain = validDomains.includes(domain as MemoryDomain)
        ? (domain as MemoryDomain)
        : 'global';

      const memories = await this.repository.search(query, {
        domain: targetDomain,
        limit,
        minConfidence: 0.5,
      });

      return memories.map((m) => `[${m.type}] ${m.content}`);
    } catch {
      // Degrade gracefully if DB is offline or unmigrated
      return [];
    }
  }

  async saveAsync(userMessage: string, assistantResponse: string, context: any): Promise<void> {
    try {
      const validDomains: MemoryDomain[] = ['work', 'personal', 'study', 'global'];
      const domain: MemoryDomain = validDomains.includes(context?.mode as MemoryDomain)
        ? (context?.mode as MemoryDomain)
        : 'work';

      const writePolicy = context?.modeConfig?.memoryWritePolicy || (domain === 'personal' ? 'explicit-only' : 'always');

      await this.extractor.extractAndSaveAsync(userMessage, assistantResponse, {
        domain,
        writePolicy,
        sessionId: context?.sessionId,
      });
    } catch (err: any) {
      // Async memory extraction should never crash the conversation
      console.warn(`[Memory async save warning]: ${err.message}`);
    }
  }
}
