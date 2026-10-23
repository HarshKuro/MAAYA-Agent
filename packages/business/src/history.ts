import pg from 'pg';
import { getPool } from '@maaya/memory';
import { BusinessEntityType, EntityStatusHistory } from './types.js';

export interface RecordStatusChangeInput {
  entityId: string;
  entityType: BusinessEntityType;
  oldStatus?: string;
  newStatus: string;
  reason?: string;
  actor?: string;
  changedAt?: Date;
}

export class StatusHistoryLogger {
  private pool: pg.Pool;

  constructor(pool?: pg.Pool) {
    this.pool = pool || getPool();
  }

  async logChange(input: RecordStatusChangeInput): Promise<EntityStatusHistory> {
    return this.recordStatusChange(input);
  }

  /**
   * Log an immutable, timestamped status transition for any business entity.
   */
  async recordStatusChange(input: RecordStatusChangeInput): Promise<EntityStatusHistory> {
    const id = `hist_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const changedAt = input.changedAt || new Date();
    const actor = input.actor || 'system';
    const oldStatus = input.oldStatus || 'none';

    const sql = `
      INSERT INTO entity_status_history (
        id, entity_id, entity_type, old_status, new_status, reason, changed_at, actor
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;
    `;

    const res = await this.pool.query(sql, [
      id,
      input.entityId,
      input.entityType,
      oldStatus,
      input.newStatus,
      input.reason || null,
      changedAt,
      actor,
    ]);

    const row = res.rows[0];
    return {
      id: row.id,
      entityId: row.entity_id,
      entityType: row.entity_type,
      oldStatus: row.old_status,
      newStatus: row.new_status,
      reason: row.reason || undefined,
      changedAt: new Date(row.changed_at),
      actor: row.actor || undefined,
    };
  }

  /**
   * Retrieve complete audit trail for a specific entity.
   */
  async getHistoryForEntity(entityId: string, entityType?: BusinessEntityType): Promise<EntityStatusHistory[]> {
    let sql = 'SELECT * FROM entity_status_history WHERE entity_id = $1';
    const params: any[] = [entityId];

    if (entityType) {
      sql += ' AND entity_type = $2';
      params.push(entityType);
    }
    sql += ' ORDER BY changed_at ASC';

    const res = await this.pool.query(sql, params);
    return res.rows.map((row) => ({
      id: row.id,
      entityId: row.entity_id,
      entityType: row.entity_type,
      oldStatus: row.old_status,
      newStatus: row.new_status,
      reason: row.reason || undefined,
      changedAt: new Date(row.changed_at),
      actor: row.actor || undefined,
    }));
  }

  /**
   * Query status changes within a time window (used by reviews and monitors).
   */
  async getHistoryByDateRange(
    startDate: Date,
    endDate: Date,
    entityType?: BusinessEntityType
  ): Promise<EntityStatusHistory[]> {
    let sql = 'SELECT * FROM entity_status_history WHERE changed_at >= $1 AND changed_at <= $2';
    const params: any[] = [startDate, endDate];

    if (entityType) {
      sql += ' AND entity_type = $3';
      params.push(entityType);
    }
    sql += ' ORDER BY changed_at ASC';

    const res = await this.pool.query(sql, params);
    return res.rows.map((row) => ({
      id: row.id,
      entityId: row.entity_id,
      entityType: row.entity_type,
      oldStatus: row.old_status,
      newStatus: row.new_status,
      reason: row.reason || undefined,
      changedAt: new Date(row.changed_at),
      actor: row.actor || undefined,
    }));
  }
}
