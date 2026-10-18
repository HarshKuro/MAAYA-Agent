import { Memory } from './types.js';
import { MemoryRepository } from './repository.js';

export interface DecayConfig {
  halfLifeDays?: number; // Days until confidence halves if untouched (default 90)
  minConfidenceFloor?: number; // Minimum confidence boundary (default 0.15)
  exemptTypes?: string[]; // Types that never decay (default: IDENTITY)
  exemptMinImportance?: number; // Importance threshold above which memories never decay (default 0.9)
}

export class MemoryDecayManager {
  private repository: MemoryRepository;
  private config: Required<DecayConfig>;

  constructor(repository: MemoryRepository, config: DecayConfig = {}) {
    this.repository = repository;
    this.config = {
      halfLifeDays: config.halfLifeDays || 90,
      minConfidenceFloor: config.minConfidenceFloor || 0.15,
      exemptTypes: config.exemptTypes || ['IDENTITY'],
      exemptMinImportance: config.exemptMinImportance || 0.9,
    };
  }

  /**
   * Calculate decayed confidence for a memory given days elapsed since last accessed.
   */
  calculateDecayedConfidence(memory: Memory, now: Date = new Date()): number {
    // Exempt identity or critical memories from decaying
    if (this.config.exemptTypes.includes(memory.type)) {
      return memory.confidence;
    }
    if (memory.importance >= this.config.exemptMinImportance) {
      return memory.confidence;
    }

    const elapsedMs = Math.max(0, now.getTime() - memory.lastAccessedAt.getTime());
    const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);

    if (elapsedDays <= 1) {
      return memory.confidence; // No decay within 24 hours
    }

    // Exponential decay: C(t) = C0 * 2^(-t / halfLife)
    const decayFactor = Math.pow(2, -elapsedDays / this.config.halfLifeDays);
    const decayed = memory.confidence * decayFactor;

    return Math.max(this.config.minConfidenceFloor, Number(decayed.toFixed(3)));
  }

  /**
   * Sweep and apply confidence decay across all active memories.
   */
  async sweep(now: Date = new Date()): Promise<{ decayedCount: number; updated: string[] }> {
    const all = await this.repository.list({ limit: 1000, includeExpired: false });
    const updated: string[] = [];

    for (const mem of all) {
      const newConfidence = this.calculateDecayedConfidence(mem, now);
      if (Math.abs(newConfidence - mem.confidence) >= 0.01) {
        await this.repository.update(mem.id, { confidence: newConfidence });
        updated.push(mem.id);
      }
    }

    return {
      decayedCount: updated.length,
      updated,
    };
  }
}
