/**
 * MAAYA Agent Module
 * Implements agent lifecycle and reasoning stages (Phase 1, 5).
 */
export interface AgentDecision {
  action: string;
  confidence: number;
  reasoning?: string;
}
