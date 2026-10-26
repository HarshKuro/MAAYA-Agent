import { Pool } from 'pg';
import {
  InboxItem,
  CreateInboxItemInput,
  InboxStatus,
  TriageSuggestion,
  CaptureResult,
} from './types.js';
import { OfflineQueueManager } from './offline-queue.js';

export class InboxRepository {
  private pool: Pool;
  private offlineQueue: OfflineQueueManager;

  constructor(pool: Pool, offlineQueue?: OfflineQueueManager) {
    this.pool = pool;
    this.offlineQueue = offlineQueue || new OfflineQueueManager();
  }

  getOfflineQueue(): OfflineQueueManager {
    return this.offlineQueue;
  }

  /**
   * Fast hot-path capture: saves directly to PostgreSQL.
   * STRICT ZERO-MODEL-CALL GUARANTEE.
   */
  async create(input: CreateInboxItemInput): Promise<InboxItem> {
    const id = input.id || `inbox_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const now = input.createdAt || new Date();
    const activeMode = String(input.activeMode || 'work');
    const source = input.source || 'cli';
    const rawText = input.rawText.trim();

    const sql = `
      INSERT INTO inbox_items (
        id, raw_text, active_mode, source, status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, 'unsorted', $5, $5)
      RETURNING *
    `;

    const res = await this.pool.query(sql, [id, rawText, activeMode, source, now]);
    return this.mapRow(res.rows[0]);
  }

  /**
   * Resilient capture method: attempts database insertion, and if the DB is down or unreachable,
   * falls back seamlessly to the local offline JSONL queue file.
   * Completely zero model calls on hot path.
   */
  async capture(input: CreateInboxItemInput): Promise<CaptureResult> {
    try {
      const item = await this.create(input);
      return {
        item,
        isOfflineQueue: false,
      };
    } catch {
      // Database unavailable or error: fallback to local JSONL queue file
      const queuedItem = await this.offlineQueue.enqueue(input);
      return {
        item: queuedItem,
        isOfflineQueue: true,
        queuePath: this.offlineQueue.getFilePath(),
      };
    }
  }

  /**
   * List inbox items with optional status and mode filters.
   */
  async list(filter?: {
    status?: InboxStatus;
    mode?: string;
    limit?: number;
  }): Promise<InboxItem[]> {
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (filter?.status) {
      conditions.push(`status = $${idx++}`);
      values.push(filter.status);
    }

    if (filter?.mode) {
      conditions.push(`active_mode = $${idx++}`);
      values.push(filter.mode);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = filter?.limit || 100;
    values.push(limit);

    const sql = `
      SELECT * FROM inbox_items
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${idx}
    `;

    const res = await this.pool.query(sql, values);
    return res.rows.map((r) => this.mapRow(r));
  }

  /**
   * Retrieve single item by ID.
   */
  async getById(id: string): Promise<InboxItem | null> {
    const res = await this.pool.query('SELECT * FROM inbox_items WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  /**
   * Update triage suggestion on an item.
   */
  async updateTriageSuggestion(id: string, suggestion: TriageSuggestion): Promise<InboxItem | null> {
    const sql = `
      UPDATE inbox_items
      SET triage_suggestion = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    const res = await this.pool.query(sql, [JSON.stringify(suggestion), id]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  /**
   * Update status (e.g. 'filed' or 'discarded') and destination pointer.
   * Discarded items are NEVER hard deleted.
   */
  async updateStatus(
    id: string,
    status: InboxStatus,
    destinationType?: string,
    destinationId?: string
  ): Promise<InboxItem | null> {
    const sql = `
      UPDATE inbox_items
      SET status = $1,
          destination_type = COALESCE($2, destination_type),
          destination_id = COALESCE($3, destination_id),
          updated_at = NOW()
      WHERE id = $4
      RETURNING *
    `;
    const res = await this.pool.query(sql, [status, destinationType || null, destinationId || null, id]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  /**
   * Flushes items stored in the offline JSONL queue into the database.
   */
  async flushOfflineQueue(): Promise<{ flushed: number; failed: number; remaining: number }> {
    return this.offlineQueue.flush(this);
  }

  /**
   * Returns count of queued items in offline file.
   */
  async getOfflineCount(): Promise<number> {
    const items = await this.offlineQueue.readAll();
    return items.length;
  }

  private mapRow(row: any): InboxItem {
    return {
      id: row.id,
      rawText: row.raw_text,
      activeMode: row.active_mode,
      source: row.source,
      status: row.status,
      destinationType: row.destination_type || undefined,
      destinationId: row.destination_id || undefined,
      triageSuggestion: row.triage_suggestion || undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
