import pg from 'pg';
import { Memory, MemoryDomain, MemoryType, CorrectionEvent } from './types.js';
import { MemoryRepository } from './repository.js';
import { MemoryCorrectionManager, CorrectionResult } from './corrections.js';
import { getPool } from './db/connection.js';

export interface MemoryReviewItem {
  memory: Memory;
  isLowConfidence: boolean;
  needsConfirmation: boolean;
  contradictionNotice?: string;
}

export interface MemoryReviewGroup {
  domain: MemoryDomain;
  type: MemoryType;
  items: MemoryReviewItem[];
}

export interface MemoryReviewDigest {
  periodDays: number;
  totalMemories: number;
  lowConfidenceCount: number;
  correctionsCount: number;
  groups: MemoryReviewGroup[];
  recentCorrections: CorrectionEvent[];
}

export class MemoryReviewDigestService {
  private repository: MemoryRepository;
  private correctionManager: MemoryCorrectionManager;
  private pool: pg.Pool;

  constructor(repository?: MemoryRepository, pool?: pg.Pool) {
    this.pool = pool || getPool();
    this.repository = repository || new MemoryRepository(this.pool);
    this.correctionManager = new MemoryCorrectionManager(this.repository, this.pool);
  }

  /**
   * Generates a comprehensive digest of memories recorded or updated in the specified period (default 7 days).
   * Groups items by domain and type, and flags low-confidence items (<0.6).
   */
  async getDigest(periodDays: number = 7): Promise<MemoryReviewDigest> {
    const sinceDate = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);

    // 1. Fetch memories from period
    const memQuery = `
      SELECT * FROM memories
      WHERE updated_at >= $1 OR created_at >= $1
      ORDER BY domain ASC, type ASC, updated_at DESC
    `;
    const memRes = await this.pool.query(memQuery, [sinceDate]);
    const memories: Memory[] = memRes.rows.map((row) => ({
      id: row.id,
      domain: row.domain as MemoryDomain,
      type: row.type as MemoryType,
      content: row.content,
      importance: parseFloat(row.importance),
      confidence: parseFloat(row.confidence),
      source: row.source,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      lastAccessedAt: new Date(row.last_accessed_at),
      expiresAt: row.expires_at ? new Date(row.expires_at) : null,
      relatedEntities: typeof row.related_entities === 'string' ? JSON.parse(row.related_entities) : (row.related_entities || []),
      projectRelation: row.project_relation || null,
      personRelation: row.person_relation || null,
      embedding: null,
      metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {}),
    }));

    // 2. Fetch correction events from period
    const corrQuery = `
      SELECT * FROM correction_events
      WHERE created_at >= $1
      ORDER BY created_at DESC
    `;
    const corrRes = await this.pool.query(corrQuery, [sinceDate]);
    const recentCorrections: CorrectionEvent[] = corrRes.rows.map((row) => ({
      id: row.id,
      memoryId: row.memory_id,
      oldContent: row.old_content,
      newContent: row.new_content,
      reason: row.reason,
      createdAt: new Date(row.created_at),
      previousConfidence: parseFloat(row.previous_confidence),
      attenuatedSource: row.attenuated_source,
    }));

    // 3. Group memories and flag low confidence
    const groupMap = new Map<string, MemoryReviewGroup>();
    let lowConfidenceCount = 0;

    for (const mem of memories) {
      const isLowConfidence = mem.confidence < 0.6;
      if (isLowConfidence) {
        lowConfidenceCount++;
      }

      const key = `${mem.domain}:${mem.type}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          domain: mem.domain,
          type: mem.type,
          items: [],
        });
      }

      groupMap.get(key)!.items.push({
        memory: mem,
        isLowConfidence,
        needsConfirmation: isLowConfidence,
        contradictionNotice: mem.metadata?.contradictionWarning,
      });
    }

    return {
      periodDays,
      totalMemories: memories.length,
      lowConfidenceCount,
      correctionsCount: recentCorrections.length,
      groups: Array.from(groupMap.values()),
      recentCorrections,
    };
  }

  /**
   * Confirms a memory: marks confidence 1.0 (verified by user) and records timestamp.
   */
  async confirm(memoryId: string): Promise<Memory> {
    const existing = await this.repository.get(memoryId);
    if (!existing) {
      throw new Error(`Memory with id "${memoryId}" not found.`);
    }

    const metadata = {
      ...existing.metadata,
      userVerified: true,
      lastReviewedAt: new Date().toISOString(),
    };

    const updated = await this.repository.update(memoryId, {
      confidence: 1.0,
      metadata,
    });

    if (!updated) {
      throw new Error(`Failed to confirm memory "${memoryId}".`);
    }

    return updated;
  }

  /**
   * Edits memory content directly.
   */
  async edit(memoryId: string, newContent: string): Promise<Memory> {
    const existing = await this.repository.get(memoryId);
    if (!existing) {
      throw new Error(`Memory with id "${memoryId}" not found.`);
    }

    const metadata = {
      ...existing.metadata,
      editedByUser: true,
      lastReviewedAt: new Date().toISOString(),
    };

    const updated = await this.repository.update(memoryId, {
      content: newContent.trim(),
      metadata,
    });

    if (!updated) {
      throw new Error(`Failed to edit memory "${memoryId}".`);
    }

    return updated;
  }

  /**
   * Corrects a memory through Phase 3 correction flow (supersedes old memory, records audit event, attenuates).
   */
  async correct(memoryId: string, newContent: string, reason: string = 'User review correction'): Promise<CorrectionResult> {
    return this.correctionManager.correct(memoryId, newContent, reason);
  }

  /**
   * Forgets a memory: removes from active recall and records review tombstone.
   */
  async forget(memoryId: string, reason: string = 'User review forget'): Promise<boolean> {
    const existing = await this.repository.get(memoryId);
    if (!existing) {
      return false;
    }

    // Record tombstone in correction_events or delete directly
    await this.pool.query(
      `INSERT INTO correction_events (
         id, memory_id, old_content, new_content, reason, created_at, previous_confidence, attenuated_source
       ) VALUES ($1, $2, $3, '[FORGOTTEN]', $4, NOW(), $5, $6)`,
      [
        `corr_forget_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        memoryId,
        existing.content,
        reason,
        existing.confidence,
        existing.source,
      ]
    );

    return this.repository.delete(memoryId);
  }
}
