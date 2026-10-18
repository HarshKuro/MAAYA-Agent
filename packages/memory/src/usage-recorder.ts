import pg from 'pg';
import { UsageRecord, UsageRecorder } from '@maaya/models';
import { getPool } from './db/connection.js';

export class PostgresUsageRecorder implements UsageRecorder {
  private pool: pg.Pool;
  private memoryCache: UsageRecord[] = [];

  constructor(pool?: pg.Pool) {
    this.pool = pool || getPool();
  }

  async record(record: UsageRecord): Promise<void> {
    this.memoryCache.push(record);

    const query = `
      INSERT INTO usage_records (
        id, provider, model, input_tokens, output_tokens, token_count_type,
        latency_ms, task_type, mode, session_id, timestamp, cost
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (id) DO NOTHING;
    `;

    const values = [
      record.id,
      record.provider,
      record.model,
      record.inputTokens,
      record.outputTokens,
      record.tokenCountType,
      record.latencyMs,
      record.taskType,
      record.mode,
      record.sessionId || null,
      record.timestamp,
      record.cost !== null ? record.cost : null,
    ];

    await this.pool.query(query, values);
  }

  getRecords(): UsageRecord[] {
    return [...this.memoryCache];
  }

  getTotalCost(): number {
    return this.memoryCache.reduce((sum, r) => sum + (r.cost || 0), 0);
  }

  clear(): void {
    this.memoryCache = [];
  }

  async getPersistedRecords(limit = 100, filter: { provider?: string; mode?: string } = {}): Promise<UsageRecord[]> {
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (filter.provider) {
      conditions.push(`provider = $${idx++}`);
      values.push(filter.provider);
    }
    if (filter.mode) {
      conditions.push(`mode = $${idx++}`);
      values.push(filter.mode);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    values.push(limit);

    const query = `
      SELECT id, provider, model, input_tokens, output_tokens, token_count_type,
             latency_ms, task_type, mode, session_id, timestamp, cost
      FROM usage_records
      ${whereClause}
      ORDER BY timestamp DESC
      LIMIT $${idx};
    `;

    const res = await this.pool.query(query, values);
    return res.rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      model: row.model,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      tokenCountType: row.token_count_type as 'provider' | 'estimated',
      latencyMs: row.latency_ms,
      taskType: row.task_type,
      mode: row.mode,
      sessionId: row.session_id || undefined,
      timestamp: new Date(row.timestamp),
      cost: row.cost !== null ? parseFloat(row.cost) : null,
    }));
  }

  async getPersistedTotalCost(filter: { provider?: string; mode?: string } = {}): Promise<number> {
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (filter.provider) {
      conditions.push(`provider = $${idx++}`);
      values.push(filter.provider);
    }
    if (filter.mode) {
      conditions.push(`mode = $${idx++}`);
      values.push(filter.mode);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `SELECT COALESCE(SUM(cost), 0) as total FROM usage_records ${whereClause};`;

    const res = await this.pool.query(query, values);
    return parseFloat(res.rows[0]?.total || '0');
  }

  async clearPersisted(): Promise<void> {
    this.clear();
    await this.pool.query('DELETE FROM usage_records;');
  }
}
