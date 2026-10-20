import { RankedContext } from '@maaya/rag';
import { MaayaInsight } from './types.js';

export interface InsightContext {
  mode: string;
  query: string;
  evidence: RankedContext[];
  activeProjects?: number;
  overdueItems?: number;
}

export class MaayaInsightGenerator {
  /**
   * Generate a MAAYA Insight ONLY when grounded in concrete retrieved evidence.
   * Never emits generic AI advice or ungrounded filler.
   */
  generate(context: InsightContext): MaayaInsight | null {
    const { query, evidence } = context;
    const lowerQuery = query.toLowerCase();

    if (!evidence || evidence.length === 0) {
      return null;
    }

    // Pattern 1: Dependency Bottleneck (e.g. schema/backend blocking frontend/UI tasks)
    const blockerItem = evidence.find((item) =>
      /\b(block(s|ing|ed)?|dependency|prerequisite|must finish first)\b/i.test(item.content)
    );

    if (blockerItem && /\b(ui|frontend|polish|admin|styling|animation|design)\b/i.test(lowerQuery)) {
      return {
        title: 'Bottleneck Precedence Warning',
        summary: `You are optimizing the presentation layer while a foundational dependency remains unresolved. Evidence indicates: "${blockerItem.content.trim()}"`,
        recommendation: 'Complete the blocking dependency before investing effort into the UI polish.',
        evidenceCitations: [blockerItem.id, `[${blockerItem.sourceType}:${blockerItem.domain}] ${blockerItem.content}`].filter(Boolean) as string[],
        confidence: 0.92,
      };
    }

    // Pattern 2: Contradicting Prior Architectural Decisions or Policies
    const decisionItem = evidence.find(
      (item) =>
        item.metadata.memoryType === 'DECISION' ||
        item.metadata.memoryType === 'RULE' ||
        /\b(decided|standard|policy|mandatory|we chose)\b/i.test(item.content)
    );

    if (decisionItem) {
      const lowerContent = decisionItem.content.toLowerCase();
      // Check if user's current proposal clashes with prior decision
      const conflicts =
        (/\b(mongodb|mysql|sqlite)\b/i.test(lowerQuery) && /\bpostgresql\b/i.test(lowerContent)) ||
        (/\b(local-only|no cloud)\b/i.test(lowerContent) && /\b(aws|openai|cloud)\b/i.test(lowerQuery));

      if (conflicts) {
        return {
          title: 'Architectural Inconsistency Detected',
          summary: `Current proposal directly conflicts with an established architectural decision: "${decisionItem.content.trim()}"`,
          recommendation: 'Review existing architectural decision before introducing conflicting technologies.',
          evidenceCitations: [decisionItem.id, `[${decisionItem.sourceType}:${decisionItem.domain}] ${decisionItem.content}`].filter(Boolean) as string[],
          confidence: 0.88,
        };
      }
    }

    // Pattern 3: Overdue Critical Dependencies / Follow-ups
    const overdueItem = evidence.find((item) =>
      /\b(overdue|unpaid|pending invoice|receivable|past deadline|late)\b/i.test(item.content)
    );

    if (overdueItem && /\b(start|new|launch|hire|expand|scale)\b/i.test(lowerQuery)) {
      return {
        title: 'Unresolved Operational Debt',
        summary: `Expansion proposal is compromised by overdue obligations: "${overdueItem.content.trim()}"`,
        recommendation: 'Clear existing overdue commitments before taking on new scope.',
        evidenceCitations: [overdueItem.id, `[${overdueItem.sourceType}:${overdueItem.domain}] ${overdueItem.content}`].filter(Boolean) as string[],
        confidence: 0.85,
      };
    }

    // If no grounded, evidence-backed pattern was detected, return null
    return null;
  }
}
