/**
 * MAAYA Core Runtime Module
 * Defines session modes, domains, and base pipeline interfaces.
 */

export type Mode = 'work' | 'personal' | 'study';
export type MemoryDomain = 'work' | 'personal' | 'study' | 'global';

export interface SessionContext {
  mode: Mode;
  sessionId: string;
  timestamp: Date;
}

export interface PipelineStage<TInput, TOutput> {
  name: string;
  execute(input: TInput, context: SessionContext): Promise<TOutput>;
}
