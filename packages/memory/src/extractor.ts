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

    // 1. Explicit memory directives
    // Suffix: "... keep it in you(r)? memory", "... remember this", "... keep this in mind"
    const suffixDirectiveMatch = text.match(
      /^(.*?)(?:,\s*|\s+)(?:(?:hey|hi|hello)\s+)?(?:maaya[,:\s]+)?(?:please\s+)?(?:keep|store|save|hold)(?:\s+(?:it|this|that))?\s*(?:in|to)?\s*(?:your|you|the)?\s*(?:memory|mind)\b[.!?]*$/i
    ) || text.match(
      /^(.*?)(?:,\s*|\s+)(?:(?:hey|hi|hello)\s+)?(?:maaya[,:\s]+)?(?:please\s+)?(?:remember|note)\s*(?:this|that|it)?\b[.!?]*$/i
    );

    // Prefix: "remember that ...", "just remember ...", "remember of ...", "keep in memory that ...", "Maaya, note that ...", "please remember ..."
    const prefixDirectiveMatch = text.match(
      /^(?:(?:hey|hi|hello)\s+)?(?:maaya[,:\s]+)?(?:(?:just|please|kindly|make sure to|can you|could you)\s+)*(?:remember(?:\s+(?:that|this|of|about))?|(?:keep|store|save|hold)(?:\s+(?:it|this|that))?\s*(?:in|to)?\s*(?:your|you|the)?\s*(?:memory|mind)(?:\s+(?:that|this|of|about))?|keep in mind(?:\s+(?:that|this|of|about))?|don'?t forget(?:\s+(?:that|this|to|about|of))?|take\s+a\s+note(?:\s+(?:that|this|of))?|capture(?:\s+(?:that|this))?|note(?:\s+(?:that|this|down))?)(?::|\s+)?(.+)$/i
    );

    let rawStatement = '';
    let isExplicit = false;

    if (suffixDirectiveMatch && suffixDirectiveMatch[1].trim().length > 3) {
      rawStatement = suffixDirectiveMatch[1].trim();
      isExplicit = true;
    } else if (prefixDirectiveMatch && prefixDirectiveMatch[1].trim().length > 3) {
      let raw = prefixDirectiveMatch[1].trim();
      raw = raw.replace(/^(?:that|this|of|about)\s+/i, '').trim();
      rawStatement = raw;
      isExplicit = true;
    }

    // 2. Project declarations (e.g. "I am working on Aerovault right now", "my project is Aerovault")
    const projectRegex = /(?:i\s+(?:am|'m)\s+(?:currently\s+)?working on|my\s+(?:current\s+)?project\s+(?:is|name is)|we\s+are\s+(?:building|developing|working on))\s+([a-zA-Z0-9_\-]+)(?:\s+right now|\s+currently)?/i;
    const projectMatch = (rawStatement || text).match(projectRegex);
    if (projectMatch && projectMatch[1].trim().length > 1) {
      const projName = projectMatch[1].trim();
      candidates.push({
        domain,
        type: 'FACT',
        content: `Working on project: ${projName}`,
        projectRelation: projName.toLowerCase(),
        importance: isExplicit ? 0.95 : 0.85,
        confidence: isExplicit ? 1.0 : 0.95,
        source: isExplicit ? 'user_explicit' : 'conversation',
      });
      if (isExplicit) {
        return candidates;
      }
    }

    if (isExplicit) {
      // Check if statement contains a preference
      const prefMatch = rawStatement.match(/i (?:prefer|strongly prefer|always use|like)\s+(.+)/i);
      if (prefMatch && prefMatch[1].trim().length > 3) {
        candidates.push({
          domain,
          type: 'PREFERENCE',
          content: `I prefer ${prefMatch[1].trim()}`.replace(/[.!?]+$/, ''),
          importance: 0.9,
          confidence: 1.0,
          source: 'user_explicit',
        });
        return candidates;
      }

      const content = rawStatement.replace(/[.!?]+$/, '');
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

    // 3. Preference statements ("I prefer ...", "I like ...", "I love ...", "My favorite ...")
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

    // 4. Identity statements ("I am a ...", "My name is ...", "I live in ...", "I work as ...")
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

    // 5. Commitment statements ("I will ... by ...", "I have to finish ...")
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
