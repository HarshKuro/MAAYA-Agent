import { Mode } from '@maaya/core';
import { PermissionClass, RiskLevel, PermissionEngine, ToolAuditLogger } from '@maaya/security';

export interface JSONSchema {
  type: string;
  properties?: Record<string, unknown>;
  required?: string[];
  description?: string;
  [key: string]: unknown;
}

export interface ExecutionContext {
  activeMode: Mode | string;
  sessionId?: string;
  workspaceRoot?: string;
  permissionEngine?: PermissionEngine;
  auditLogger?: ToolAuditLogger;
  env?: Record<string, string>;
  [key: string]: unknown;
}

export interface ToolResult<T = unknown> {
  success: boolean;
  output?: T;
  error?: string;
  metadata?: Record<string, unknown>;
}

export interface MaayaTool<TInput = any, TOutput = any> {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  permissions: PermissionClass[];
  riskLevel: RiskLevel;
  execute(input: TInput, ctx: ExecutionContext): Promise<ToolResult<TOutput>>;
}
