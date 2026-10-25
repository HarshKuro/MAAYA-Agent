import { Mode } from '@maaya/core';

/**
 * Seven fundamental permission classes defining tool capabilities.
 */
export type PermissionClass =
  | 'READ'
  | 'WRITE'
  | 'EXECUTE'
  | 'NETWORK'
  | 'DELETE'
  | 'FINANCIAL'
  | 'COMMUNICATION';

/**
 * Three-tier policy action resolving how a tool call must be handled.
 */
export type PolicyAction = 'AUTO' | 'ASK' | 'ALWAYS_ASK' | 'DENIED';

export class SecurityViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecurityViolation';
  }
}

export class ModePolicyViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModePolicyViolation';
  }
}

/**
 * Risk level assigned to a tool.
 */
export type RiskLevel = 'low' | 'medium' | 'high';

/**
 * User approval state for audit logging.
 */
export type UserApprovalStatus = 'auto' | 'granted' | 'denied';

/**
 * Audit log entry status.
 */
export type AuditExecutionStatus = 'success' | 'failure' | 'denied';

/**
 * Policy definition for a specific tool or action.
 */
export interface ToolPermissionRule {
  toolName: string; // e.g. "filesystem.read", "terminal.execute", "delete_file"
  action: PolicyAction;
  permissionClasses: PermissionClass[];
  isHardFloor?: boolean; // If true, cannot be overridden to AUTO
  description?: string;
}

/**
 * Mode-scoped restrictions narrowing available tools.
 */
export interface ModePermissionPolicy {
  mode: Mode;
  deniedTools?: string[];
  deniedPermissionClasses?: PermissionClass[];
  allowedPathPrefixes?: string[]; // E.g., for study mode filesystem bounds
}

/**
 * Input request for permission evaluation before tool execution.
 */
export interface PermissionCheckRequest {
  toolName: string;
  permissionClasses: PermissionClass[];
  riskLevel: RiskLevel;
  activeMode: Mode | string;
  parameters?: Record<string, unknown>;
  description?: string;
}

/**
 * Result of evaluating a tool call against the permission engine.
 */
export interface PermissionEvaluation {
  allowed: boolean;
  policyAction: PolicyAction;
  requiresConfirmation: boolean;
  reason?: string;
  isHardFloor: boolean;
  confirmationPrompt?: string;
}

/**
 * Request payload when user confirmation is needed (ASK / ALWAYS_ASK).
 */
export interface ConfirmationRequest {
  id: string;
  toolName: string;
  permissionClasses: PermissionClass[];
  riskLevel: RiskLevel;
  parameters: Record<string, unknown>;
  summary: string;
  prompt: string;
  activeMode: string;
  createdAt: Date;
}

/**
 * Asynchronous confirmation hook implemented by interface (CLI, voice, headless).
 */
export type ConfirmationHandler = (req: ConfirmationRequest) => Promise<boolean>;

/**
 * Durable audit record for all tool operations.
 */
export interface ToolAuditRecord {
  id: string;
  timestamp: Date;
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
