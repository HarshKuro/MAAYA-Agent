import pg from 'pg';
import {
  CreateMemoryInput,
  Memory,
  MemoryDomain,
  MemoryInspection,
  MemoryQuery,
  UpdateMemoryInput,
  CorrectionEvent,
} from './types.js';
import { getPool } from './db/connection.js';

export class MemoryRepository {
  private pool: pg.Pool;

  constructor(pool?: pg.Pool) {
    this.pool = pool || getPool();
  }

  private mapRowToMemory(row: any): Memory {
    return {
      id: row.id,
      domain: row.domain as MemoryDomain,
      type: row.type,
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
      embedding: row.embedding ? (typeof row.embedding === 'string' ? JSON.parse(row.embedding) : row.embedding) : null,
      metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {}),
    };
  }

  async create(input: CreateMemoryInput): Promise<Memory> {
    const id = input.id || `mem_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const importance = input.importance ?? 0.5;
    const confidence = input.confidence ?? 1.0;
    const source = input.source || 'conversation';
    const relatedEntities = JSON.stringify(input.relatedEntities || []);
    const metadata = JSON.stringify(input.metadata || {});

    const query = `
      INSERT INTO memories (
        id, domain, type, content, importance, confidence, source,
        expires_at, related_entities, project_relation, person_relation, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *;
    `;

    const values = [
      id,
      input.domain,
      input.type,
      input.content,
      importance,
      confidence,
      source,
      input.expiresAt || null,
      relatedEntities,
      input.projectRelation || null,
      input.personRelation || null,
      metadata,
    ];

    const res = await this.pool.query(query, values);
    return this.mapRowToMemory(res.rows[0]);
  }

  async get(id: string): Promise<Memory | null> {
    const res = await this.pool.query('SELECT * FROM memories WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapRowToMemory(res.rows[0]);
  }

  async update(id: string, input: UpdateMemoryInput): Promise<Memory | null> {
    const existing = await this.get(id);
    if (!existing) return null;

    const updates: string[] = ['updated_at = NOW()'];
    const values: any[] = [];
    let idx = 1;

    if (input.content !== undefined) {
      updates.push(`content = $${idx++}`);
      values.push(input.content);
    }
    if (input.domain !== undefined) {
      updates.push(`domain = $${idx++}`);
      values.push(input.domain);
    }
    if (input.type !== undefined) {
      updates.push(`type = $${idx++}`);
      values.push(input.type);
    }
    if (input.importance !== undefined) {
      updates.push(`importance = $${idx++}`);
      values.push(input.importance);
    }
    if (input.confidence !== undefined) {
      updates.push(`confidence = $${idx++}`);
      values.push(input.confidence);
    }
    if (input.expiresAt !== undefined) {
      updates.push(`expires_at = $${idx++}`);
      values.push(input.expiresAt);
    }
    if (input.relatedEntities !== undefined) {
      updates.push(`related_entities = $${idx++}`);
      values.push(JSON.stringify(input.relatedEntities));
    }
    if (input.projectRelation !== undefined) {
      updates.push(`project_relation = $${idx++}`);
      values.push(input.projectRelation);
    }
    if (input.personRelation !== undefined) {
      updates.push(`person_relation = $${idx++}`);
      values.push(input.personRelation);
    }
    if (input.metadata !== undefined) {
      updates.push(`metadata = $${idx++}`);
      values.push(JSON.stringify(input.metadata));
    }

    values.push(id);
    const query = `
      UPDATE memories
      SET ${updates.join(', ')}
      WHERE id = $${idx}
      RETURNING *;
    `;

    const res = await this.pool.query(query, values);
    return this.mapRowToMemory(res.rows[0]);
  }

  async delete(id: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM memories WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async touchAccess(id: string): Promise<void> {
    await this.pool.query('UPDATE memories SET last_accessed_at = NOW() WHERE id = $1', [id]);
  }

  async list(query: MemoryQuery = {}): Promise<Memory[]> {
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    // Domain filter (includes 'global' if single domain specified)
    if (query.domain) {
      if (Array.isArray(query.domain)) {
        conditions.push(`domain = ANY($${idx++})`);
        values.push(query.domain);
      } else {
        conditions.push(`domain IN ($${idx++}, 'global')`);
        values.push(query.domain);
      }
    }

    if (query.types && query.types.length > 0) {
      conditions.push(`type = ANY($${idx++})`);
      values.push(query.types);
    }

    if (query.minConfidence !== undefined) {
      conditions.push(`confidence >= $${idx++}`);
      values.push(query.minConfidence);
    }

    if (query.minImportance !== undefined) {
      conditions.push(`importance >= $${idx++}`);
      values.push(query.minImportance);
    }

    if (!query.includeExpired) {
      conditions.push('(expires_at IS NULL OR expires_at > NOW())');
    }

    if (query.projectRelation) {
      conditions.push(`project_relation = $${idx++}`);
      values.push(query.projectRelation);
    }

    if (query.personRelation) {
      conditions.push(`person_relation = $${idx++}`);
      values.push(query.personRelation);
    }

    if (query.search) {
      const rawTerm = query.search.trim();
      const stopWords = new Set([
        'which', 'should', 'i', 'for', 'the', 'a', 'an', 'is', 'in', 'of', 'to',
        'what', 'how', 'do', 'can', 'you', 'me', 'my', 'we', 'are', 'with', 'from',
        'tell', 'give', 'show', 'know'
      ]);

      const words = rawTerm
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w));

      const searchClauses: string[] = [];

      // Whole phrase match
      searchClauses.push(`content ILIKE $${idx++}`);
      values.push(`%${rawTerm}%`);

      // Token matches with stem support (e.g. transaction / transactional)
      for (const word of words) {
        const stem = word.length > 6 ? word.slice(0, 5) : word;
        searchClauses.push(`(content ILIKE $${idx} OR (project_relation IS NOT NULL AND project_relation ILIKE $${idx}))`);
        values.push(`%${stem}%`);
        idx++;
      }

      if (/\bprojects?\b/i.test(rawTerm)) {
        searchClauses.push(`(project_relation IS NOT NULL AND length(project_relation) > 0)`);
      }

      conditions.push(`(${searchClauses.join(' OR ')})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = query.limit || 50;
    const offset = query.offset || 0;

    values.push(limit);
    const limitIdx = idx++;
    values.push(offset);
    const offsetIdx = idx++;

    const sql = `
      SELECT * FROM memories
      ${whereClause}
      ORDER BY importance DESC, created_at DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx};
    `;

    const res = await this.pool.query(sql, values);
    return res.rows.map((r) => this.mapRowToMemory(r));
  }

  async search(
    queryText: string,
    options: {
      domain?: MemoryDomain | MemoryDomain[];
      limit?: number;
      minConfidence?: number;
    } = {}
  ): Promise<Memory[]> {
    return this.list({
      search: queryText,
      domain: options.domain,
      minConfidence: options.minConfidence,
      limit: options.limit || 10,
    });
  }

  async inspect(id: string): Promise<MemoryInspection | null> {
    const memory = await this.get(id);
    if (!memory) return null;

    const correctionRes = await this.pool.query<any>(
      'SELECT * FROM correction_events WHERE memory_id = $1 ORDER BY created_at DESC',
      [id]
    );

    const correctionHistory: CorrectionEvent[] = correctionRes.rows.map((row) => ({
      id: row.id,
      memoryId: row.memory_id,
      oldContent: row.old_content,
      newContent: row.new_content,
      reason: row.reason,
      createdAt: new Date(row.created_at),
      previousConfidence: parseFloat(row.previous_confidence),
      attenuatedSource: row.attenuated_source || undefined,
    }));

    return {
      memory,
      provenance: {
        source: memory.source,
        createdAt: memory.createdAt,
        updatedAt: memory.updatedAt,
        confidence: memory.confidence,
        importance: memory.importance,
        domain: memory.domain,
        correctionHistory,
      },
    };
  }

  async export(domain?: MemoryDomain): Promise<{ memories: Memory[]; exportedAt: string }> {
    const memories = await this.list({
      domain,
      limit: 10000,
      includeExpired: true,
    });

    return {
      memories,
      exportedAt: new Date().toISOString(),
    };
  }
}
