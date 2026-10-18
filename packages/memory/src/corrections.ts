import pg from 'pg';
import { CorrectionEvent, Memory } from './types.js';
import { MemoryRepository } from './repository.js';
import { getPool } from './db/connection.js';

export interface CorrectionResult {
  updatedMemory: Memory;
  event: CorrectionEvent;
  attenuatedCount: number;
  attenuatedMemories: Memory[];
}

export class MemoryCorrectionManager {
  private repository: MemoryRepository;
  private pool: pg.Pool;

  constructor(repository: MemoryRepository, pool?: pg.Pool) {
    this.repository = repository;
    this.pool = pool || getPool();
  }

  /**
   * Correct a memory: update its content, record a correction audit event,
   * and attenuate confidence of other memories derived from the same source.
   */
  async correct(
    memoryId: string,
    newContent: string,
    reason = 'User correction',
    attenuationRate = 0.15
  ): Promise<CorrectionResult> {
    const existing = await this.repository.get(memoryId);
    if (!existing) {
      throw new Error(`Memory with id '${memoryId}' not found.`);
    }

    const eventId = `corr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const oldContent = existing.content;
    const previousConfidence = existing.confidence;
    const source = existing.source;

    // 1. Update the corrected memory
    const updated = await this.repository.update(memoryId, {
      content: newContent,
      confidence: 1.0, // Corrected memory is now verified truth
      importance: Math.max(existing.importance, 0.7),
    });

    if (!updated) {
      throw new Error(`Failed to update memory '${memoryId}'.`);
    }

    // 2. Record the immutable correction audit event
    const eventQuery = `
      INSERT INTO correction_events (
        id, memory_id, old_content, new_content, reason,
        created_at, previous_confidence, attenuated_source
      ) VALUES ($1, $2, $3, $4, $5, NOW(), $6, $7)
      RETURNING *;
    `;
    const eventRes = await this.pool.query(eventQuery, [
      eventId,
      memoryId,
      oldContent,
      newContent,
      reason,
      previousConfidence,
      source,
    ]);

    const row = eventRes.rows[0];
    const event: CorrectionEvent = {
      id: row.id,
      memoryId: row.memory_id,
      oldContent: row.old_content,
      newContent: row.new_content,
      reason: row.reason,
      createdAt: new Date(row.created_at),
      previousConfidence: parseFloat(row.previous_confidence),
      attenuatedSource: row.attenuated_source,
    };

    // 3. Attenuate other memories sharing the same source (bounded between 0.10 and 1.0)
    // Never delete silently — lower confidence transparently!
    const attenuatedMemories: Memory[] = [];
    if (source && source !== 'user_explicit' && source !== 'correction') {
      const sameSourceQuery = `
        SELECT * FROM memories
        WHERE source = $1 AND id != $2;
      `;
      const sameSourceRes = await this.pool.query(sameSourceQuery, [source, memoryId]);

      for (const r of sameSourceRes.rows) {
        const currentConf = parseFloat(r.confidence);
        const newConf = Math.max(0.10, Number((currentConf - attenuationRate).toFixed(3)));
        const attUpdated = await this.repository.update(r.id, { confidence: newConf });
        if (attUpdated) {
          attenuatedMemories.push(attUpdated);
        }
      }
    }

    return {
      updatedMemory: updated,
      event,
      attenuatedCount: attenuatedMemories.length,
      attenuatedMemories,
    };
  }

  async getHistory(memoryId: string): Promise<CorrectionEvent[]> {
    const res = await this.pool.query(
      'SELECT * FROM correction_events WHERE memory_id = $1 ORDER BY created_at DESC',
      [memoryId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      memoryId: r.memory_id,
      oldContent: r.old_content,
      newContent: r.new_content,
      reason: r.reason,
      createdAt: new Date(r.created_at),
      previousConfidence: parseFloat(r.previous_confidence),
      attenuatedSource: r.attenuated_source,
    }));
  }
}
