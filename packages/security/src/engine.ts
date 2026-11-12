import { Mode } from '@maaya/core';
import {
  PermissionClass,
  PolicyAction,
  RiskLevel,
  ToolPermissionRule,
  PermissionCheckRequest,
  PermissionEvaluation,
  ConfirmationRequest,
  ConfirmationHandler,
  SecurityViolation,
  ModePolicyViolation,
} from './types.js';

export const HARD_FLOOR_ACTIONS: string[] = ['delete_file', 'filesystem.delete'];

export const DEFAULT_TOOL_RULES: Record<string, ToolPermissionRule> = {
  'filesystem.read': {
    toolName: 'filesystem.read',
    action: 'AUTO',
    permissionClasses: ['READ'],
    description: 'Read files and list directory contents',
  },
  'filesystem.write': {
    toolName: 'filesystem.write',
    action: 'ASK',
    permissionClasses: ['WRITE'],
    description: 'Create or overwrite files on the filesystem',
  },
  'filesystem.delete': {
    toolName: 'filesystem.delete',
    action: 'ALWAYS_ASK',
    permissionClasses: ['DELETE'],
    isHardFloor: true,
    description: 'Permanently delete files or directories',
  },
  'delete_file': {
    toolName: 'delete_file',
    action: 'ALWAYS_ASK',
    permissionClasses: ['DELETE'],
    isHardFloor: true,
    description: 'Permanently delete a file',
  },
  'terminal.execute': {
    toolName: 'terminal.execute',
    action: 'ASK',
    permissionClasses: ['EXECUTE'],
    description: 'Execute shell commands on the host machine',
  },
  'git.status': {
    toolName: 'git.status',
    action: 'AUTO',
    permissionClasses: ['READ'],
    description: 'Inspect git working tree, log, and branch state',
  },
  'git.push': {
    toolName: 'git.push',
    action: 'ASK',
    permissionClasses: ['NETWORK', 'WRITE'],
    description: 'Push commits to remote git repository',
  },
  'git.commit': {
    toolName: 'git.commit',
    action: 'ASK',
    permissionClasses: ['WRITE'],
    description: 'Record changes to the repository',
  },
  'send_email': {
    toolName: 'send_email',
    action: 'ASK',
    permissionClasses: ['COMMUNICATION', 'NETWORK'],
    description: 'Send outgoing email message',
  },
  'memory.read': {
    toolName: 'memory.read',
    action: 'AUTO',
    permissionClasses: ['READ'],
    description: 'Search and recall persistent memories',
  },
  'memory.write': {
    toolName: 'memory.write',
    action: 'AUTO',
    permissionClasses: ['WRITE'],
    description: 'Store or correct persistent memories',
  },
};

export class PermissionEngine {
  private customRules: Map<string, ToolPermissionRule> = new Map();
  private confirmationHandler?: ConfirmationHandler;

  constructor(options?: {
    customRules?: ToolPermissionRule[];
    confirmationHandler?: ConfirmationHandler;
  }) {
    if (options?.customRules) {
      for (const rule of options.customRules) {
        this.setRule(rule);
      }
    }
    this.confirmationHandler = options?.confirmationHandler;
  }

  /**
   * Set or update a tool permission rule, enforcing that hard floors (e.g. delete_file)
   * can never be lowered to AUTO.
   */
  setRule(rule: ToolPermissionRule): void {
    const action = (rule as any).action || (rule as any).policyAction;
    if (this.isHardFloor(rule.toolName, rule.permissionClasses) && action === 'AUTO') {
      throw new SecurityViolation(
        `SecurityViolation: Cannot reconfigure hard-floor operation '${rule.toolName}' to AUTO. Destructive operations are ALWAYS_ASK.`
      );
    }
    const resolvedRule = { ...rule, action };
    this.customRules.set(rule.toolName, resolvedRule);
  }

  /**
   * Set the interactive confirmation handler hook (CLI, Voice, or programmatic).
   */
  setConfirmationHandler(handler: ConfirmationHandler): void {
    this.confirmationHandler = handler;
  }

  /**
   * Evaluates permission and throws ModePolicyViolation or SecurityViolation if denied.
   */
  async enforcePermission(req: PermissionCheckRequest): Promise<void> {
    const evaluation = this.evaluate(req);
    if (!evaluation.allowed) {
      if (evaluation.reason?.includes('ModePolicyViolation')) {
        throw new ModePolicyViolation(evaluation.reason);
      }
      throw new SecurityViolation(evaluation.reason || 'Permission denied by security policy.');
    }
  }

  /**
   * Evaluates a tool call against mode policies, hard floors, and configured permission rules.
   */
  evaluate(req: PermissionCheckRequest): PermissionEvaluation {
    const { toolName, permissionClasses, riskLevel, activeMode } = req;
    const mode = (activeMode || 'work') as Mode;

    // 1. Mode-Aware Narrowing (modes can only narrow permissions, never widen hard floors)
    const modeViolation = this.checkModeRestrictions(toolName, permissionClasses, mode, req.parameters);
    if (modeViolation) {
      return {
        allowed: false,
        policyAction: 'DENIED',
        requiresConfirmation: false,
        reason: modeViolation,
        isHardFloor: false,
      };
    }

    // 2. Hard Floor Enforcement (delete_file, DELETE class)
    if (this.isHardFloor(toolName, permissionClasses)) {
      return {
        allowed: true,
        policyAction: 'ALWAYS_ASK',
        requiresConfirmation: true,
        isHardFloor: true,
        reason: `Destructive operation '${toolName}' is governed by a mandatory security hard floor (ALWAYS_ASK).`,
        confirmationPrompt: this.generateConfirmationPrompt(toolName, req.parameters, 'ALWAYS_ASK'),
      };
    }

    // 3. Resolve Configured Rule or Fallback Default
    const rule = this.customRules.get(toolName) || DEFAULT_TOOL_RULES[toolName];
    let policyAction: PolicyAction;

    if (rule) {
      policyAction = rule.action;
    } else {
      // Default heuristic based on declared risk level
      switch (riskLevel) {
        case 'low':
          policyAction = 'AUTO';
          break;
        case 'medium':
          policyAction = 'ASK';
          break;
        case 'high':
        default:
          policyAction = 'ALWAYS_ASK';
          break;
      }
    }

    if (policyAction === 'DENIED') {
      return {
        allowed: false,
        policyAction: 'DENIED',
        requiresConfirmation: false,
        isHardFloor: false,
        reason: `Operation '${toolName}' is DENIED by configured security policy.`,
      };
    }

    const requiresConfirmation = policyAction === 'ASK' || policyAction === 'ALWAYS_ASK';

    return {
      allowed: true,
      policyAction,
      requiresConfirmation,
      isHardFloor: false,
      reason: requiresConfirmation
        ? `Operation '${toolName}' requires user confirmation under policy (${policyAction}).`
        : `Operation '${toolName}' is authorized for automatic execution (AUTO).`,
      confirmationPrompt: requiresConfirmation
        ? this.generateConfirmationPrompt(toolName, req.parameters, policyAction)
        : undefined,
    };
  }

  /**
   * Executes permission check with interactive confirmation if required.
   * Returns true if operation is authorized (either AUTO or user approved), false if denied.
   */
  async requestPermission(req: PermissionCheckRequest): Promise<{
    granted: boolean;
    approval: 'auto' | 'granted' | 'denied';
    reason?: string;
  }> {
    const evaluation = this.evaluate(req);

    if (!evaluation.allowed) {
      return {
        granted: false,
        approval: 'denied',
        reason: evaluation.reason,
      };
    }

    if (!evaluation.requiresConfirmation) {
      return {
        granted: true,
        approval: 'auto',
      };
    }

    // Confirmation needed: trigger confirmation hook
    if (!this.confirmationHandler) {
      return {
        granted: false,
        approval: 'denied',
        reason: `Confirmation required for '${req.toolName}' (${evaluation.policyAction}), but no ConfirmationHandler is registered.`,
      };
    }

    const confirmationRequest: ConfirmationRequest = {
      id: `conf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      toolName: req.toolName,
      permissionClasses: req.permissionClasses,
      riskLevel: req.riskLevel,
      parameters: req.parameters || {},
      summary: req.description || `Execute ${req.toolName}`,
      prompt: evaluation.confirmationPrompt || `Authorize ${req.toolName}?`,
      activeMode: String(req.activeMode || 'work'),
      createdAt: new Date(),
    };

    const userApproved = await this.confirmationHandler(confirmationRequest);

    return {
      granted: userApproved,
      approval: userApproved ? 'granted' : 'denied',
      reason: userApproved ? 'User explicitly granted permission' : 'User explicitly denied permission',
    };
  }

  private isHardFloor(toolName: string, permissionClasses: PermissionClass[]): boolean {
    if (HARD_FLOOR_ACTIONS.includes(toolName)) return true;
    if (permissionClasses.includes('DELETE')) return true;
    return false;
  }

  private checkModeRestrictions(
    toolName: string,
    permissionClasses: PermissionClass[],
    mode: Mode,
    parameters?: Record<string, unknown>
  ): string | null {
    // 1. Personal mode: business-entity tools DENIED
    if (mode === 'personal') {
      const isBusinessTool =
        toolName.startsWith('business.') ||
        toolName.startsWith('clients.') ||
        toolName.startsWith('projects.') ||
        toolName.startsWith('finance.') ||
        toolName.startsWith('invoices.') ||
        toolName.startsWith('commitments.');

      if (isBusinessTool || permissionClasses.includes('FINANCIAL')) {
        return `ModePolicyViolation: Business and financial tools are denied in personal mode (requested '${toolName}').`;
      }
    }

    // 2. Study mode: terminal.execute DENIED
    if (mode === 'study') {
      if (toolName === 'terminal.execute' || permissionClasses.includes('EXECUTE')) {
        return `ModePolicyViolation: Terminal execution is denied in study mode to preserve pedagogical focus.`;
      }

      // Filesystem write restricted in study mode
      if (toolName === 'filesystem.write' && parameters?.path) {
        const pathStr = String(parameters.path).toLowerCase();
        const isStudyPath = pathStr.includes('study') || pathStr.includes('notes') || pathStr.includes('exercises');
        if (!isStudyPath) {
          return `ModePolicyViolation: Filesystem modifications in study mode are restricted to study workspaces and notes.`;
        }
      }
    }

    return null;
  }

  private generateConfirmationPrompt(
    toolName: string,
    parameters: Record<string, unknown> | undefined,
    action: PolicyAction
  ): string {
    const paramStr = parameters ? JSON.stringify(parameters, null, 2) : '{}';
    return `[SECURITY CONFIRMATION - ${action}]\nMAAYA requests permission to execute:\nTool: ${toolName}\nArguments:\n${paramStr}\n\nDo you authorize this action?`;
  }
}
