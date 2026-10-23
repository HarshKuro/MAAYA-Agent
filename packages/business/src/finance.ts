import { Pool } from 'pg';
import { randomUUID } from 'crypto';
import { Receivable, Payable, FinancialStatus } from './types.js';
import { StatusHistoryLogger } from './history.js';

export interface CreateReceivableInput {
  id?: string;
  clientId?: string;
  projectId?: string;
  title: string;
  amount: number;
  currency?: string;
  status?: FinancialStatus;
  dueDate: Date;
  paidAt?: Date;
  isConfirmed?: boolean;
}

export interface CreatePayableInput {
  id?: string;
  vendor: string;
  projectId?: string;
  title: string;
  amount: number;
  currency?: string;
  status?: FinancialStatus;
  dueDate: Date;
  paidAt?: Date;
  isConfirmed?: boolean;
}

export interface FinancialSummary {
  totalReceivables: number;
  totalPayables: number;
  pendingReceivables: number;
  overdueReceivables: number;
  paidReceivables: number;
  pendingPayables: number;
  netCashFlow: number;
  unconfirmedCount: number;
}

export class FinanceRepository {
  private historyLogger: StatusHistoryLogger;

  constructor(
    private readonly pool: Pool,
    historyLogger?: StatusHistoryLogger
  ) {
    this.historyLogger = historyLogger || new StatusHistoryLogger(pool);
  }

  // --- Receivables ---

  async createReceivable(input: CreateReceivableInput): Promise<Receivable> {
    const id = input.id || `recv_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'pending';
    const currency = input.currency || 'INR';
    const isConfirmed = input.isConfirmed ?? true;

    const query = `
      INSERT INTO receivables (
        id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      RETURNING id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.clientId || null,
      input.projectId || null,
      input.title.trim(),
      input.amount,
      currency,
      status,
      input.dueDate,
      input.paidAt || null,
      isConfirmed,
    ]);

    const receivable = this.mapReceivableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: receivable.id,
      entityType: 'receivable',
      newStatus: receivable.status,
      reason: isConfirmed ? 'Receivable created (confirmed)' : 'Receivable created (pending user confirmation)',
    });

    return receivable;
  }

  async getReceivable(id: string): Promise<Receivable | null> {
    const query = `
      SELECT id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      FROM receivables
      WHERE id = $1
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapReceivableRow(res.rows[0]);
  }

  async confirmReceivable(id: string): Promise<Receivable | null> {
    const query = `
      UPDATE receivables
      SET is_confirmed = TRUE, updated_at = NOW()
      WHERE id = $1
      RETURNING id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapReceivableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'receivable',
      newStatus: updated.status,
      reason: 'Confirmed by user',
      actor: 'user',
    });

    return updated;
  }

  async updateReceivableStatus(
    id: string,
    newStatus: FinancialStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Receivable | null> {
    const existing = await this.getReceivable(id);
    if (!existing) return null;

    const paidAt = newStatus === 'paid' ? new Date() : null;

    const query = `
      UPDATE receivables
      SET status = $1, paid_at = COALESCE($2, paid_at), updated_at = NOW()
      WHERE id = $3
      RETURNING id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, paidAt, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapReceivableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'receivable',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  async listReceivables(options?: {
    status?: FinancialStatus;
    clientId?: string;
    projectId?: string;
    onlyConfirmed?: boolean;
    limit?: number;
  }): Promise<Receivable[]> {
    let query = `
      SELECT id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      FROM receivables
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

    if (options?.onlyConfirmed) {
      query += ` AND is_confirmed = TRUE`;
    }

    query += ` ORDER BY due_date ASC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapReceivableRow(row));
  }

  async getOverdueReceivables(referenceDate?: Date): Promise<Receivable[]> {
    const now = referenceDate || new Date();
    const query = `
      SELECT id, client_id, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      FROM receivables
      WHERE status IN ('pending', 'overdue') AND due_date < $1
      ORDER BY due_date ASC
    `;
    const res = await this.pool.query(query, [now]);
    return res.rows.map((row) => this.mapReceivableRow(row));
  }

  // --- Payables ---

  async createPayable(input: CreatePayableInput): Promise<Payable> {
    const id = input.id || `pay_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'pending';
    const currency = input.currency || 'INR';
    const isConfirmed = input.isConfirmed ?? true;

    const query = `
      INSERT INTO payables (
        id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      RETURNING id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.vendor.trim(),
      input.projectId || null,
      input.title.trim(),
      input.amount,
      currency,
      status,
      input.dueDate,
      input.paidAt || null,
      isConfirmed,
    ]);

    const payable = this.mapPayableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: payable.id,
      entityType: 'payable',
      newStatus: payable.status,
      reason: isConfirmed ? 'Payable created (confirmed)' : 'Payable created (pending user confirmation)',
    });

    return payable;
  }

  async getPayable(id: string): Promise<Payable | null> {
    const query = `
      SELECT id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      FROM payables
      WHERE id = $1
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapPayableRow(res.rows[0]);
  }

  async confirmPayable(id: string): Promise<Payable | null> {
    const query = `
      UPDATE payables
      SET is_confirmed = TRUE, updated_at = NOW()
      WHERE id = $1
      RETURNING id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapPayableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'payable',
      newStatus: updated.status,
      reason: 'Confirmed by user',
      actor: 'user',
    });

    return updated;
  }

  async updatePayableStatus(
    id: string,
    newStatus: FinancialStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Payable | null> {
    const existing = await this.getPayable(id);
    if (!existing) return null;

    const paidAt = newStatus === 'paid' ? new Date() : null;

    const query = `
      UPDATE payables
      SET status = $1, paid_at = COALESCE($2, paid_at), updated_at = NOW()
      WHERE id = $3
      RETURNING id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, paidAt, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapPayableRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'payable',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  async listPayables(options?: {
    status?: FinancialStatus;
    vendor?: string;
    projectId?: string;
    onlyConfirmed?: boolean;
    limit?: number;
  }): Promise<Payable[]> {
    let query = `
      SELECT id, vendor, project_id, title, amount, currency, status, due_date, paid_at, is_confirmed, created_at, updated_at
      FROM payables
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (options?.status) {
      params.push(options.status);
      query += ` AND status = $${params.length}`;
    }

    if (options?.vendor) {
      params.push(`%${options.vendor}%`);
      query += ` AND vendor ILIKE $${params.length}`;
    }

    if (options?.projectId) {
      params.push(options.projectId);
      query += ` AND project_id = $${params.length}`;
    }

    if (options?.onlyConfirmed) {
      query += ` AND is_confirmed = TRUE`;
    }

    query += ` ORDER BY due_date ASC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapPayableRow(row));
  }

  // --- Comprehensive Financial Summary ---

  async getFinancialSummary(): Promise<FinancialSummary> {
    const recvRes = await this.pool.query(`
      SELECT
        COALESCE(SUM(amount), 0) AS total,
        COALESCE(SUM(CASE WHEN status = 'pending' AND due_date >= NOW() THEN amount ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN (status = 'overdue' OR (status = 'pending' AND due_date < NOW())) THEN amount ELSE 0 END), 0) AS overdue,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid,
        COUNT(CASE WHEN is_confirmed = FALSE THEN 1 END) AS unconfirmed_recvs
      FROM receivables
    `);

    const payRes = await this.pool.query(`
      SELECT
        COALESCE(SUM(amount), 0) AS total,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending,
        COUNT(CASE WHEN is_confirmed = FALSE THEN 1 END) AS unconfirmed_pays
      FROM payables
    `);

    const rRow = recvRes.rows[0];
    const pRow = payRes.rows[0];

    const totalReceivables = parseFloat(rRow.total);
    const totalPayables = parseFloat(pRow.total);
    const pendingReceivables = parseFloat(rRow.pending);
    const overdueReceivables = parseFloat(rRow.overdue);
    const paidReceivables = parseFloat(rRow.paid);
    const pendingPayables = parseFloat(pRow.pending);
    const unconfirmedCount = parseInt(rRow.unconfirmed_recvs, 10) + parseInt(pRow.unconfirmed_pays, 10);

    return {
      totalReceivables,
      totalPayables,
      pendingReceivables,
      overdueReceivables,
      paidReceivables,
      pendingPayables,
      netCashFlow: totalReceivables - totalPayables,
      unconfirmedCount,
    };
  }

  private mapReceivableRow(row: any): Receivable {
    return {
      id: row.id,
      clientId: row.client_id || undefined,
      projectId: row.project_id || undefined,
      title: row.title,
      amount: parseFloat(row.amount),
      currency: row.currency,
      status: row.status,
      dueDate: new Date(row.due_date),
      paidAt: row.paid_at ? new Date(row.paid_at) : undefined,
      isConfirmed: row.is_confirmed,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapPayableRow(row: any): Payable {
    return {
      id: row.id,
      vendor: row.vendor,
      projectId: row.project_id || undefined,
      title: row.title,
      amount: parseFloat(row.amount),
      currency: row.currency,
      status: row.status,
      dueDate: new Date(row.due_date),
      paidAt: row.paid_at ? new Date(row.paid_at) : undefined,
      isConfirmed: row.is_confirmed,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
