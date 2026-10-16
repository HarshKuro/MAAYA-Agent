import { MemoryDomain } from '@maaya/core';

/**
 * MAAYA Memory Subsystem (Phase 3)
 */
export interface MemoryRecord {
  id: string;
  domain: MemoryDomain;
  content: string;
  category: string;
  confidence: number;
  createdAt: Date;
}
