import { ContradictionResult, CreateMemoryInput, Memory } from './types.js';
import { MemoryRepository } from './repository.js';

export class ContradictionDetector {
  private repository: MemoryRepository;

  constructor(repository: MemoryRepository) {
    this.repository = repository;
  }

  /**
   * Check if an incoming memory candidate contradicts an existing memory of equal or higher confidence.
   */
  async detect(candidate: CreateMemoryInput): Promise<ContradictionResult> {
    // 1. Fetch relevant existing memories in the same domain or global
    const existing = await this.repository.list({
      domain: candidate.domain,
      types: [candidate.type],
      minConfidence: 0.5,
      limit: 50,
    });

    const candidateNorm = candidate.content.toLowerCase().trim();

    for (const mem of existing) {
      const existingNorm = mem.content.toLowerCase().trim();

      // Check for direct contradiction patterns:
      // Pattern A: "I prefer X" vs "I prefer Y"
      const preferMatchCand = candidateNorm.match(/^i (?:prefer|like|use)\s+(.+?)(?:\s+for\s+(.+))?$/i);
      const preferMatchExist = existingNorm.match(/^i (?:prefer|like|use)\s+(.+?)(?:\s+for\s+(.+))?$/i);

      if (preferMatchCand && preferMatchExist) {
        const itemCand = preferMatchCand[1].trim();
        const itemExist = preferMatchExist[1].trim();
        const contextCand = (preferMatchCand[2] || '').trim();
        const contextExist = (preferMatchExist[2] || '').trim();

        // Same context or no context, but different choice
        if (contextCand === contextExist && itemCand !== itemExist) {
          const candConf = candidate.confidence ?? 1.0;
          if (mem.confidence >= candConf - 0.05) {
            return {
              hasContradiction: true,
              conflictingMemory: mem,
              reason: `Contradicting statement regarding '${contextCand || 'preference'}': existing memory '${mem.content}' (confidence ${mem.confidence}) conflicts with '${candidate.content}'.`,
            };
          }
        }
      }

      // Pattern B: "I do not / never" vs "I always / do"
      const isCandNegative = candidateNorm.includes('not ') || candidateNorm.includes('never ');
      const isExistNegative = existingNorm.includes('not ') || existingNorm.includes('never ');

      if (isCandNegative !== isExistNegative) {
        // Check if both discuss the exact same subject/tool/topic
        const wordsCand = new Set(candidateNorm.split(/\s+/).filter((w) => w.length > 4));
        const wordsExist = new Set(existingNorm.split(/\s+/).filter((w) => w.length > 4));
        const overlap = [...wordsCand].filter((w) => wordsExist.has(w));

        if (overlap.length >= 2) {
          const candConf = candidate.confidence ?? 1.0;
          if (mem.confidence >= candConf - 0.05) {
            return {
              hasContradiction: true,
              conflictingMemory: mem,
              reason: `Direct polarity contradiction detected with existing memory #${mem.id}: '${mem.content}' conflicts with candidate '${candidate.content}'.`,
            };
          }
        }
      }
    }

    return { hasContradiction: false };
  }

  /**
   * Check if a candidate memory is essentially stating the same thing as an existing memory,
   * in which case it should reinforce the existing memory rather than duplicate.
   */
  async findReinforcementTarget(candidate: CreateMemoryInput): Promise<Memory | null> {
    const existing = await this.repository.list({
      domain: candidate.domain,
      types: [candidate.type],
      limit: 20,
    });

    const cNorm = candidate.content.toLowerCase().replace(/[^\w\s]/g, '').trim();

    for (const mem of existing) {
      const eNorm = mem.content.toLowerCase().replace(/[^\w\s]/g, '').trim();
      if (cNorm === eNorm) {
        return mem;
      }
    }

    return null;
  }

  /**
   * Reinforce an existing memory by boosting its confidence, importance, and touching lastAccessedAt.
   */
  async reinforce(memoryId: string, boost = 0.1): Promise<Memory | null> {
    const mem = await this.repository.get(memoryId);
    if (!mem) return null;

    const newConfidence = Math.min(1.0, mem.confidence + boost);
    const newImportance = Math.min(1.0, mem.importance + (boost * 0.5));

    return this.repository.update(memoryId, {
      confidence: newConfidence,
      importance: newImportance,
    });
  }
}
