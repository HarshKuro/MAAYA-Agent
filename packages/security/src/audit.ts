import pg from 'pg';
import { getPool } from '@maaya/memory';
import { ToolAuditRecord, UserApprovalStatus, AuditExecutionStatus, PermissionClass } from './types.js';

export interface AuditRecordInput {
  id?: string;
  timestamp?: Date;
  toolName: string;
  arguments: Record<string, unknown>;
  permissionClasses: PermissionClass[];
  userApproval: UserApprovalStatus;
  status: AuditExecutionStatus;
  activeMode: string;
  result?: unknown;
  error?: string;
  executionTimeMs?: number;
}

const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /api[_-]?key/i,
  /auth(orization)?/i,
  /private[_-]?key/i,
  /bearer/i,
];

const SECRET_VALUE_PATTERNS = [
  /Bearer\s+[A-Za-z0-9_\-\.]{15,}/i,
  /gsk_[A-Za-z0-9]{20,}/i,
  /sk-[A-Za-z0-9]{20,}/i,
  /ghp_[A-Za-z0-9]{20,}/i,
  /glpat-[A-Za-z0-9]{20,}/i,
];

/**
 * Sanitizes arguments and outputs to prevent plaintext leakage of credentials
 * in audit logs or context reflections.
 */
export function sanitizeSecrets(data: unknown): unknown {
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    let sanitized = data;
    for (const pattern of SECRET_VALUE_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[REDACTED_SECRET]');
    }
    return sanitized;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeSecrets(item));
  }

  if (typeof data === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const isSensitiveKey = SENSITIVE_KEY_PATTERNS.some((pat) => pat.test(key));
      if (isSensitiveKey) {
        copy[key] = '[REDACTED_SECRET]';
      } else {
        copy[key] = sanitizeSecrets(value);
      }
    }
    return copy;
  }

  return data;
}

export class ToolAuditLogger {
  private pool: pg.Pool;

  constructor(pool?: pg.Pool) {
    this.pool = pool || getPool();
  }

  /**
   * Persists an immutable, sanitized audit record of a tool execution.
   */
  async log(input: AuditRecordInput): Promise<ToolAuditRecord> {
    const id = input.id || `audit_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const timestamp = input.timestamp || new Date();
    const sanitizedArgs = sanitizeSecrets(input.arguments) as Record<string, unknown>;
    const sanitizedResult = input.result !== undefined ? sanitizeSecrets(input.result) : null;

    const sql = `
      INSERT INTO tool_audit_log (
        id, tool_name, arguments, permission_classes, user_approval, status,
        active_mode, result, error, execution_time_ms, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *;
    `;

    try {
      const res = await this.pool.query(sql, [
        id,
        input.toolName,
        JSON.stringify(sanitizedArgs),
        input.permissionClasses,
        input.userApproval,
        input.status,
        input.activeMode,
        sanitizedResult ? JSON.stringify(sanitizedResult) : null,
        input.error || null,
        input.executionTimeMs || null,
        timestamp,
      ]);

      const row = res.rows[0];
      return this.mapRow(row);
    } catch (err: any) {
      // Return unpersisted in-memory record to avoid failing pipeline if DB is offline
      return {
        id,
        timestamp,
        toolName: input.toolName,
        arguments: sanitizedArgs,
        permissionClasses: input.permissionClasses,
        userApproval: input.userApproval,
        status: input.status,
        activeMode: input.activeMode,
        result: sanitizedResult,
        error: input.error,
        executionTimeMs: input.executionTimeMs,
      };
    }
  }

  async getRecentLogs(limit: number = 20, mode?: string): Promise<ToolAuditRecord[]> {
    let sql = 'SELECT * FROM tool_audit_log';
    const params: unknown[] = [];

    if (mode) {
      params.push(mode);
      sql += ` WHERE active_mode = $${params.length}`;
    }

    sql += ' ORDER BY created_at DESC LIMIT $' + (params.length + 1);
    params.push(limit);

    const res = await this.pool.query(sql, params);
    return res.rows.map((row) => this.mapRow(row));
  }

  async getLogsByTool(toolName: string, limit: number = 20): Promise<ToolAuditRecord[]> {
    const sql = `
      SELECT * FROM tool_audit_log
      WHERE tool_name = $1
      ORDER BY created_at DESC
      LIMIT $2;
    `;
    const res = await this.pool.query(sql, [toolName, limit]);
    return res.rows.map((row) => this.mapRow(row));
  }

  async getAuditSummary(): Promise<{
    total: number;
    auto: number;
    granted: number;
    denied: number;
    success: number;
    failure: number;
  }> {
    const sql = `
      SELECT
        COUNT(*) AS total,
        COUNT(CASE WHEN user_approval = 'auto' THEN 1 END) AS auto,
        COUNT(CASE WHEN user_approval = 'granted' THEN 1 END) AS granted,
        COUNT(CASE WHEN user_approval = 'denied' THEN 1 END) AS denied,
        COUNT(CASE WHEN status = 'success' THEN 1 END) AS success,
        COUNT(CASE WHEN status = 'failure' THEN 1 END) AS failure
      FROM tool_audit_log;
    `;
    const res = await this.pool.query(sql);
    const row = res.rows[0];
    return {
      total: parseInt(row.total, 10),
      auto: parseInt(row.auto, 10),
      granted: parseInt(row.granted, 10),
      denied: parseInt(row.denied, 10),
      success: parseInt(row.success, 10),
      failure: parseInt(row.failure, 10),
    };
  }

  private mapRow(row: any): ToolAuditRecord {
    return {
      id: row.id,
      timestamp: new Date(row.created_at),
      toolName: row.tool_name,
      arguments: typeof row.arguments === 'string' ? JSON.parse(row.arguments) : row.arguments,
      permissionClasses: row.permission_classes || [],
      userApproval: row.user_approval,
      status: row.status,
      activeMode: row.active_mode,
      result: row.result ? (typeof row.result === 'string' ? JSON.parse(row.result) : row.result) : undefined,
      error: row.error || undefined,
      executionTimeMs: row.execution_time_ms ? parseInt(row.execution_time_ms, 10) : undefined,
    };
  }
}
