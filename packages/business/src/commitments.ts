import { Pool } from 'pg';
import { randomUUID } from 'crypto';
import { Commitment, CommitmentStatus } from './types.js';
import { StatusHistoryLogger } from './history.js';

export interface CreateCommitmentInput {
  id?: string;
  clientId?: string;
  projectId?: string;
  title: string;
  action: string;
  person?: string;
  dueAt: Date;
  status?: CommitmentStatus;
  reminderAt?: Date;
}

export class CommitmentRepository {
  private historyLogger: StatusHistoryLogger;

  constructor(
    private readonly pool: Pool,
    historyLogger?: StatusHistoryLogger
  ) {
    this.historyLogger = historyLogger || new StatusHistoryLogger(pool);
  }

  async createCommitment(input: CreateCommitmentInput): Promise<Commitment> {
    const id = input.id || `comm_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'pending';

    const query = `
      INSERT INTO commitments (
        id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
      RETURNING id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.clientId || null,
      input.projectId || null,
      input.title.trim(),
      input.action.trim(),
      input.person?.trim() || null,
      input.dueAt,
      status,
      input.reminderAt || null,
    ]);

    const commitment = this.mapCommitmentRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: commitment.id,
      entityType: 'commitment',
      newStatus: commitment.status,
      reason: 'Commitment created',
    });

    return commitment;
  }

  async getCommitment(id: string): Promise<Commitment | null> {
    const query = `
      SELECT id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
      FROM commitments
      WHERE id = $1
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapCommitmentRow(res.rows[0]);
  }

  async listCommitments(options?: {
    status?: CommitmentStatus;
    clientId?: string;
    projectId?: string;
    limit?: number;
  }): Promise<Commitment[]> {
    let query = `
      SELECT id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
      FROM commitments
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (options?.status) {
      params.push(options.status);
      query += ` AND status = $${params.length}`;
    }

    if (options?.clientId) {
      params.push(options.clientId);
      query += ` AND client_id = $${params.length}`;
    }

    if (options?.projectId) {
      params.push(options.projectId);
      query += ` AND project_id = $${params.length}`;
    }

    query += ` ORDER BY due_at ASC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapCommitmentRow(row));
  }

  async updateCommitmentStatus(
    id: string,
    newStatus: CommitmentStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Commitment | null> {
    const existing = await this.getCommitment(id);
    if (!existing) return null;

    if (existing.status === newStatus) return existing;

    const query = `
      UPDATE commitments
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapCommitmentRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'commitment',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  /**
   * Overdue detection: Finds all commitments that are still pending but past due.
   */
  async getOverdueCommitments(referenceDate?: Date): Promise<Commitment[]> {
    const now = referenceDate || new Date();
    const query = `
      SELECT id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
      FROM commitments
      WHERE status = 'pending' AND due_at < $1
      ORDER BY due_at ASC
    `;
    const res = await this.pool.query(query, [now]);
    return res.rows.map((row) => this.mapCommitmentRow(row));
  }

  /**
   * Automatically marks pending past-due commitments as missed and records audit entries.
   */
  async markOverdueCommitments(referenceDate?: Date): Promise<Commitment[]> {
    const overdues = await this.getOverdueCommitments(referenceDate);
    const updated: Commitment[] = [];

    for (const comm of overdues) {
      const res = await this.updateCommitmentStatus(comm.id, 'missed', {
        reason: 'Auto-marked missed due to elapsed deadline',
        actor: 'system',
      });
      if (res) updated.push(res);
    }

    return updated;
  }

  private mapCommitmentRow(row: any): Commitment {
    return {
      id: row.id,
      clientId: row.client_id || undefined,
      projectId: row.project_id || undefined,
      title: row.title,
      action: row.action,
      person: row.person || undefined,
      dueAt: new Date(row.due_at),
      status: row.status,
      reminderAt: row.reminder_at ? new Date(row.reminder_at) : undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
