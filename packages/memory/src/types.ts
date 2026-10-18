import { MemoryDomain } from '@maaya/core';

export { MemoryDomain };

export type MemoryType =
  | 'IDENTITY'
  | 'PREFERENCE'
  | 'FACT'
  | 'DECISION'
  | 'EXPERIENCE'
  | 'FAILURE'
  | 'COMMITMENT'
  | 'RELATIONSHIP'
  | 'PROJECT'
  | 'FINANCIAL'
  | 'CONVERSATION';

export const MEMORY_TYPES: readonly MemoryType[] = [
  'IDENTITY',
  'PREFERENCE',
  'FACT',
  'DECISION',
  'EXPERIENCE',
  'FAILURE',
  'COMMITMENT',
  'RELATIONSHIP',
  'PROJECT',
  'FINANCIAL',
  'CONVERSATION',
] as const;

export interface EntityRef {
  id: string;
  name: string;
  type: 'person' | 'project' | 'organization' | 'topic' | 'tool' | string;
}

export interface Memory {
  id: string;
  domain: MemoryDomain;
  type: MemoryType;
  content: string;
  importance: number; // 0..1 scale (e.g. 0.8)
  confidence: number; // 0..1 scale (e.g. 0.95)
  source: string; // "conversation", "user_explicit", "import", "tool", etc.
  createdAt: Date;
  updatedAt: Date;
  lastAccessedAt: Date;
  expiresAt?: Date | null;
  relatedEntities: EntityRef[];
  projectRelation?: string | null;
  personRelation?: string | null;
  embedding?: number[] | null;
  metadata?: Record<string, any>;
}

export interface CreateMemoryInput {
  id?: string;
  domain: MemoryDomain;
  type: MemoryType;
  content: string;
  importance?: number;
  confidence?: number;
  source?: string;
  expiresAt?: Date | null;
  relatedEntities?: EntityRef[];
  projectRelation?: string | null;
  personRelation?: string | null;
  embedding?: number[] | null;
  metadata?: Record<string, any>;
}

export interface UpdateMemoryInput {
  content?: string;
  domain?: MemoryDomain;
  type?: MemoryType;
  importance?: number;
  confidence?: number;
  expiresAt?: Date | null;
  relatedEntities?: EntityRef[];
  projectRelation?: string | null;
  personRelation?: string | null;
  embedding?: number[] | null;
  metadata?: Record<string, any>;
}

export interface CorrectionEvent {
  id: string;
  memoryId: string;
  oldContent: string;
  newContent: string;
  reason: string;
  createdAt: Date;
  previousConfidence: number;
  attenuatedSource?: string;
}

export interface MemoryQuery {
  domain?: MemoryDomain | MemoryDomain[];
  types?: MemoryType[];
  minConfidence?: number;
  minImportance?: number;
  search?: string;
  limit?: number;
  offset?: number;
  includeExpired?: boolean;
  relatedEntityId?: string;
  projectRelation?: string;
  personRelation?: string;
}

export interface ContradictionResult {
  hasContradiction: boolean;
  conflictingMemory?: Memory;
  reason?: string;
}

export interface MemoryInspection {
  memory: Memory;
  provenance: {
    source: string;
    createdAt: Date;
    updatedAt: Date;
    accessCount?: number;
    confidence: number;
    importance: number;
    domain: MemoryDomain;
    correctionHistory: CorrectionEvent[];
  };
}
