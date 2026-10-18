import { CreateMemoryInput, Memory, MemoryDomain, MemoryType } from './types.js';
import { MemoryRepository } from './repository.js';
import { ContradictionDetector } from './contradiction.js';

export interface ExtractionOptions {
  domain: MemoryDomain;
  writePolicy?: 'always' | 'explicit-only' | 'gated' | 'never';
  importanceThreshold?: number; // default 0.7 for personal mode
  sessionId?: string;
}

export class MemoryExtractor {
  private repository: MemoryRepository;
  private contradictionDetector: ContradictionDetector;

  constructor(repository: MemoryRepository) {
    this.repository = repository;
    this.contradictionDetector = new ContradictionDetector(repository);
  }

  /**
   * Determine whether a candidate memory passes the domain write policy.
   * Personal mode policy: store only if explicitly requested ("remember this")
   * or importance exceeds threshold (rejecting casual chatter).
   */
  shouldStore(
    candidate: CreateMemoryInput,
    options: ExtractionOptions
  ): boolean {
    const isExplicit = candidate.source === 'user_explicit';
    const policy = options.writePolicy || (options.domain === 'personal' ? 'explicit-only' : 'always');

    if (policy === 'never') return false;

    if (policy === 'explicit-only' || options.domain === 'personal') {
      const threshold = options.importanceThreshold ?? 0.75;
      if (isExplicit) return true;
      if ((candidate.importance ?? 0) >= threshold) return true;
      return false; // Casual chatter or low importance is ignored
    }

    // 'always' or 'gated' (work/study modes)
    return true;
  }

  /**
   * Extract memory candidates from user input and assistant response.
   */
  extractCandidates(
    userMessage: string,
    _assistantResponse: string,
    domain: MemoryDomain
  ): CreateMemoryInput[] {
    const candidates: CreateMemoryInput[] = [];
    const text = userMessage.trim();

    // 1. Explicit remember command ("remember that ...", "remember this: ...", "please remember ...")
    const explicitMatch = text.match(/(?:please\s+)?remember(?:\s+that|\s+this)?(?::|\s+)?(.+)/i);
    if (explicitMatch && explicitMatch[1].trim().length > 3) {
      const content = explicitMatch[1].trim().replace(/[.!?]+$/, '');
      candidates.push({
        domain,
        type: 'FACT',
        content,
        importance: 0.9,
        confidence: 1.0,
        source: 'user_explicit',
      });
      return candidates;
    }

    // 2. Preference statements ("I prefer ...", "I like ...", "I love ...", "My favorite ...")
    const prefMatch = text.match(/i (?:prefer|strongly prefer|always use|like)\s+(.+)/i);
    if (prefMatch && prefMatch[1].trim().length > 3) {
      const content = `I prefer ${prefMatch[1].trim()}`.replace(/[.!?]+$/, '');
      candidates.push({
        domain,
        type: 'PREFERENCE',
        content,
        importance: 0.8,
        confidence: 0.95,
        source: 'conversation',
      });
    }

    // 3. Identity statements ("I am a ...", "My name is ...", "I live in ...", "I work as ...")
    const identityMatch = text.match(/i (?:am a|work as|live in)\s+(.+)/i);
    if (identityMatch && identityMatch[1].trim().length > 2) {
      candidates.push({
        domain: 'global', // Identity applies globally
        type: 'IDENTITY',
        content: text.replace(/[.!?]+$/, ''),
        importance: 0.95,
        confidence: 0.98,
        source: 'conversation',
      });
    }

    // 4. Commitment statements ("I will ... by ...", "I have to finish ...")
    const commitMatch = text.match(/i (?:will|promise to|must|need to finish)\s+(.+)/i);
    if (commitMatch && commitMatch[1].trim().length > 3) {
      candidates.push({
        domain,
        type: 'COMMITMENT',
        content: text.replace(/[.!?]+$/, ''),
        importance: 0.85,
        confidence: 0.90,
        source: 'conversation',
      });
    }

    return candidates;
  }

  /**
   * Asynchronously extract, filter, and persist memories without blocking Core response generation.
   */
  async extractAndSaveAsync(
    userMessage: string,
    assistantResponse: string,
    options: ExtractionOptions
  ): Promise<Memory[]> {
    const candidates = this.extractCandidates(userMessage, assistantResponse, options.domain);
    const saved: Memory[] = [];

    for (const candidate of candidates) {
      if (!this.shouldStore(candidate, options)) {
        continue;
      }

      // Check for reinforcement first (duplicate statements reinforce existing memory)
      const reinforcementTarget = await this.contradictionDetector.findReinforcementTarget(candidate);
      if (reinforcementTarget) {
        const reinforced = await this.contradictionDetector.reinforce(reinforcementTarget.id, 0.05);
        if (reinforced) {
          saved.push(reinforced);
          continue;
        }
      }

      // Check for contradiction
      const contradiction = await this.contradictionDetector.detect(candidate);
      if (contradiction.hasContradiction) {
        // Record contradiction flag in metadata rather than silently overwriting
        candidate.metadata = {
          ...(candidate.metadata || {}),
          contradiction: {
            detectedAt: new Date().toISOString(),
            conflictingMemoryId: contradiction.conflictingMemory?.id,
            reason: contradiction.reason,
          },
        };
      }

      const created = await this.repository.create(candidate);
      saved.push(created);
    }

    return saved;
  }
}
