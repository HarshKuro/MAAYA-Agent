import pg from 'pg';
import crypto from 'node:crypto';
import {
  ProactiveNotification,
  NewProactiveNotification,
  ProactiveCategory,
  ProactivePriority,
} from './types.js';

export interface NotificationFilter {
  activeMode?: 'work' | 'personal' | 'study';
  category?: ProactiveCategory;
  delivered?: boolean;
  limit?: number;
}

export class ProactiveNotificationRepository {
  private pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /**
   * Persists a newly generated proactive notification with complete provenance.
   */
  async saveNotification(notif: NewProactiveNotification): Promise<ProactiveNotification> {
    const id = `proact_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const query = `
      INSERT INTO proactive_notification_log (
        id, rule_id, category, evidence_type, evidence_id,
        title, message, active_mode, priority, delivered, delivery_channel
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *;
    `;
    const res = await this.pool.query(query, [
      id,
      notif.ruleId,
      notif.category,
      notif.evidenceType,
      notif.evidenceId,
      notif.title,
      notif.message,
      notif.activeMode,
      notif.priority,
      false,
      notif.deliveryChannel ?? null,
    ]);

    return this.mapRow(res.rows[0]);
  }

  /**
   * Retrieves notifications matching filters.
   */
  async getNotifications(filter: NotificationFilter = {}): Promise<ProactiveNotification[]> {
    const conditions: string[] = [];
    const params: (string | number | boolean)[] = [];
    let pIdx = 1;

    if (filter.activeMode) {
      conditions.push(`active_mode = $${pIdx++}`);
      params.push(filter.activeMode);
    }
    if (filter.category) {
      conditions.push(`category = $${pIdx++}`);
      params.push(filter.category);
    }
    if (filter.delivered !== undefined) {
      conditions.push(`delivered = $${pIdx++}`);
      params.push(filter.delivered);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitClause = filter.limit ? `LIMIT ${Number(filter.limit)}` : 'LIMIT 100';

    const sql = `
      SELECT * FROM proactive_notification_log
      ${whereClause}
      ORDER BY created_at DESC
      ${limitClause};
    `;

    const res = await this.pool.query(sql, params);
    return res.rows.map(this.mapRow);
  }

  /**
   * Retrieves undelivered proactive notifications for a given mode.
   */
  async getUndeliveredNotifications(mode?: 'work' | 'personal' | 'study'): Promise<ProactiveNotification[]> {
    return this.getNotifications({ activeMode: mode, delivered: false });
  }

  /**
   * Marks a notification as delivered across a specific delivery channel.
   */
  async markAsDelivered(id: string, channel: 'cli' | 'voice' | 'digest'): Promise<void> {
    const query = `
      UPDATE proactive_notification_log
      SET delivered = true, delivery_channel = $2, delivered_at = NOW()
      WHERE id = $1;
    `;
    await this.pool.query(query, [id, channel]);
  }

  /**
   * Marks a batch of notifications as delivered.
   */
  async markBatchAsDelivered(ids: string[], channel: 'cli' | 'voice' | 'digest'): Promise<void> {
    if (ids.length === 0) return;
    const query = `
      UPDATE proactive_notification_log
      SET delivered = true, delivery_channel = $2, delivered_at = NOW()
      WHERE id = ANY($1::text[]);
    `;
    await this.pool.query(query, [ids, channel]);
  }

  /**
   * Queries the most recent firing for a specific rule and evidence entity.
   */
  async getLastTrigger(ruleId: string, evidenceId: string): Promise<ProactiveNotification | null> {
    const query = `
      SELECT * FROM proactive_notification_log
      WHERE rule_id = $1 AND evidence_id = $2
      ORDER BY created_at DESC
      LIMIT 1;
    `;
    const res = await this.pool.query(query, [ruleId, evidenceId]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  /**
   * Counts how many notifications were created within the last N hours (for rate limiting).
   */
  async countNotificationsInWindow(hours: number): Promise<number> {
    const query = `
      SELECT COUNT(*)::int as count
      FROM proactive_notification_log
      WHERE created_at >= NOW() - ($1 || ' hours')::interval;
    `;
    const res = await this.pool.query(query, [hours]);
    return res.rows[0]?.count ?? 0;
  }

  /**
   * Inspects provenance of a notification (reusing Phase 3 memory inspection provenance pattern).
   */
  async inspectProvenance(id: string): Promise<Record<string, unknown> | null> {
    const query = `SELECT * FROM proactive_notification_log WHERE id = $1;`;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      notificationId: row.id,
      ruleId: row.rule_id,
      category: row.category,
      evidence: {
        type: row.evidence_type,
        id: row.evidence_id,
      },
      title: row.title,
      message: row.message,
      activeMode: row.active_mode,
      priority: row.priority,
      delivered: row.delivered,
      deliveryChannel: row.delivery_channel,
      createdAt: row.created_at,
      deliveredAt: row.delivered_at,
    };
  }

  /**
   * Cleans all notification logs (for test teardown).
   */
  async clearAll(): Promise<void> {
    await this.pool.query('DELETE FROM proactive_notification_log;');
  }

  private mapRow(row: any): ProactiveNotification {
    return {
      id: row.id,
      ruleId: row.rule_id,
      category: row.category as ProactiveCategory,
      evidenceType: row.evidence_type,
      evidenceId: row.evidence_id,
      title: row.title,
      message: row.message,
      activeMode: row.active_mode,
      priority: row.priority as ProactivePriority,
      delivered: Boolean(row.delivered),
      deliveryChannel: row.delivery_channel,
      createdAt: new Date(row.created_at),
      deliveredAt: row.delivered_at ? new Date(row.delivered_at) : undefined,
      provenance: {
        reason: `Triggered by rule ${row.rule_id} for ${row.evidence_type} '${row.evidence_id}'`,
        citableId: `${row.evidence_type}:${row.evidence_id}`,
        detectedAt: new Date(row.created_at),
      },
    };
  }
}

