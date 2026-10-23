import { Pool } from 'pg';
import { randomUUID } from 'crypto';
import { Client, ClientStatus, Requirement, RequirementStatus } from './types.js';
import { StatusHistoryLogger } from './history.js';

export interface CreateClientInput {
  id?: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  status?: ClientStatus;
  notes?: string;
}

export interface CreateRequirementInput {
  id?: string;
  clientId?: string;
  projectId?: string;
  title: string;
  description: string;
  status?: RequirementStatus;
}

export class ClientRepository {
  private historyLogger: StatusHistoryLogger;

  constructor(
    private readonly pool: Pool,
    historyLogger?: StatusHistoryLogger
  ) {
    this.historyLogger = historyLogger || new StatusHistoryLogger(pool);
  }

  async createClient(input: CreateClientInput): Promise<Client> {
    const id = input.id || `client_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'active';

    const query = `
      INSERT INTO clients (id, domain, name, company, email, phone, status, notes, created_at, updated_at)
      VALUES ($1, 'work', $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING id, name, company, email, phone, status, notes, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.name.trim(),
      input.company?.trim() || null,
      input.email?.trim() || null,
      input.phone?.trim() || null,
      status,
      input.notes?.trim() || null,
    ]);

    const row = res.rows[0];
    const client = this.mapClientRow(row);

    await this.historyLogger.logChange({
      entityId: client.id,
      entityType: 'client',
      newStatus: client.status,
      reason: 'Client created',
    });

    return client;
  }

  async getClient(id: string): Promise<Client | null> {
    const query = `
      SELECT id, name, company, email, phone, status, notes, created_at, updated_at
      FROM clients
      WHERE id = $1 AND domain = 'work'
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapClientRow(res.rows[0]);
  }

  async findClientByName(name: string): Promise<Client | null> {
    const query = `
      SELECT id, name, company, email, phone, status, notes, created_at, updated_at
      FROM clients
      WHERE domain = 'work' AND (
        LOWER(name) = LOWER($1) OR
        LOWER(name) LIKE LOWER($2) OR
        LOWER(company) LIKE LOWER($2)
      )
      ORDER BY 
        CASE WHEN LOWER(name) = LOWER($1) THEN 1 ELSE 2 END,
        created_at DESC
      LIMIT 1
    `;
    const cleanName = name.trim();
    const res = await this.pool.query(query, [cleanName, `%${cleanName}%`]);
    if (res.rows.length === 0) return null;
    return this.mapClientRow(res.rows[0]);
  }

  async listClients(options?: { status?: ClientStatus; limit?: number }): Promise<Client[]> {
    let query = `
      SELECT id, name, company, email, phone, status, notes, created_at, updated_at
      FROM clients
      WHERE domain = 'work'
    `;
    const params: unknown[] = [];

    if (options?.status) {
      params.push(options.status);
      query += ` AND status = $${params.length}`;
    }

    query += ` ORDER BY created_at DESC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapClientRow(row));
  }

  async updateClientStatus(
    id: string,
    newStatus: ClientStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Client | null> {
    const existing = await this.getClient(id);
    if (!existing) return null;

    if (existing.status === newStatus) return existing;

    const query = `
      UPDATE clients
      SET status = $1, updated_at = NOW()
      WHERE id = $2 AND domain = 'work'
      RETURNING id, name, company, email, phone, status, notes, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapClientRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'client',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  async createRequirement(input: CreateRequirementInput): Promise<Requirement> {
    const id = input.id || `req_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'draft';

    const query = `
      INSERT INTO requirements (id, client_id, project_id, title, description, status, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING id, client_id, project_id, title, description, status, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.clientId || null,
      input.projectId || null,
      input.title.trim(),
      input.description.trim(),
      status,
    ]);

    const req = this.mapRequirementRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: req.id,
      entityType: 'requirement',
      newStatus: req.status,
      reason: 'Requirement created',
    });

    return req;
  }

  async updateRequirementStatus(
    id: string,
    newStatus: RequirementStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Requirement | null> {
    const queryOld = `SELECT status FROM requirements WHERE id = $1`;
    const oldRes = await this.pool.query(queryOld, [id]);
    if (oldRes.rows.length === 0) return null;
    const oldStatus = oldRes.rows[0].status as RequirementStatus;

    const query = `
      UPDATE requirements
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id, client_id, project_id, title, description, status, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapRequirementRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'requirement',
      oldStatus,
      newStatus,
      reason: options?.reason || 'Status updated',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  /**
   * Retrieves the most recent requirement for a client by ID or Client Name
   * directly satisfying: "What was [Client X]'s last requirement?"
   */
  async getLatestRequirementForClient(clientIdOrName: string): Promise<Requirement | null> {
    // If it doesn't look like an ID, attempt to resolve client first
    let clientId = clientIdOrName;
    const client = await this.findClientByName(clientIdOrName);
    if (client) {
      clientId = client.id;
    }

    const query = `
      SELECT id, client_id, project_id, title, description, status, created_at, updated_at
      FROM requirements
      WHERE client_id = $1
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const res = await this.pool.query(query, [clientId]);
    if (res.rows.length === 0) return null;
    return this.mapRequirementRow(res.rows[0]);
  }

  async listRequirementsForClient(clientId: string): Promise<Requirement[]> {
    const query = `
      SELECT id, client_id, project_id, title, description, status, created_at, updated_at
      FROM requirements
      WHERE client_id = $1
      ORDER BY created_at DESC
    `;
    const res = await this.pool.query(query, [clientId]);
    return res.rows.map((row) => this.mapRequirementRow(row));
  }

  private mapClientRow(row: any): Client {
    return {
      id: row.id,
      name: row.name,
      company: row.company || undefined,
      email: row.email || undefined,
      phone: row.phone || undefined,
      status: row.status,
      notes: row.notes || undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapRequirementRow(row: any): Requirement {
    return {
      id: row.id,
      clientId: row.client_id || undefined,
      projectId: row.project_id || undefined,
      title: row.title,
      description: row.description,
      status: row.status,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
