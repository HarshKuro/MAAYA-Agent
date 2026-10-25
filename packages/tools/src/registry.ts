import { PermissionEngine, ToolAuditLogger } from '@maaya/security';
import { MaayaTool, ExecutionContext, ToolResult } from './types.js';

export class ToolRegistry {
  private tools: Map<string, MaayaTool> = new Map();
  private defaultEngine: PermissionEngine;
  private defaultLogger: ToolAuditLogger;

  constructor(options?: {
    permissionEngine?: PermissionEngine;
    auditLogger?: ToolAuditLogger;
    tools?: MaayaTool[];
  }) {
    this.defaultEngine = options?.permissionEngine || new PermissionEngine();
    this.defaultLogger = options?.auditLogger || new ToolAuditLogger();

    if (options?.tools) {
      for (const t of options.tools) {
        this.register(t);
      }
    }
  }

  register(tool: MaayaTool): void {
    this.tools.set(tool.name, tool);
  }

  get(name: string): MaayaTool | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): MaayaTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Securely executes a tool call, strictly enforced by the PermissionEngine
   * and audited via ToolAuditLogger.
   */
  async execute(name: string, input: unknown, ctx: ExecutionContext): Promise<ToolResult> {
    const tool = this.get(name);
    const engine = ctx.permissionEngine || this.defaultEngine;
    const logger = ctx.auditLogger || this.defaultLogger;
    const startTime = Date.now();
    const activeMode = String(ctx.activeMode || 'work');
    const inputObj = (input && typeof input === 'object' ? input : { value: input }) as Record<string, unknown>;

    if (!tool) {
      const errorMsg = `ToolNotFoundError: Tool '${name}' is not registered in the tool registry.`;
      await logger.log({
        toolName: name,
        arguments: inputObj,
        permissionClasses: [],
        userApproval: 'denied',
        status: 'failure',
        activeMode,
        error: errorMsg,
        executionTimeMs: Date.now() - startTime,
      });

      return {
        success: false,
        error: errorMsg,
      };
    }

    // 1. Mandatory Permission Check & Interactive Confirmation Flow
    const permResult = await engine.requestPermission({
      toolName: tool.name,
      permissionClasses: tool.permissions,
      riskLevel: tool.riskLevel,
      activeMode,
      parameters: inputObj,
      description: tool.description,
    });

    if (!permResult.granted) {
      const errorMsg = permResult.reason || `PermissionDenied: Execution of '${name}' was denied by security policy.`;
      await logger.log({
        toolName: name,
        arguments: inputObj,
        permissionClasses: tool.permissions,
        userApproval: 'denied',
        status: 'denied',
        activeMode,
        error: errorMsg,
        executionTimeMs: Date.now() - startTime,
      });

      return {
        success: false,
        error: errorMsg,
      };
    }

    // 2. Authorized Tool Execution
    try {
      const result = await tool.execute(input, ctx);
      const executionTimeMs = Date.now() - startTime;

      await logger.log({
        toolName: name,
        arguments: inputObj,
        permissionClasses: tool.permissions,
        userApproval: permResult.approval,
        status: result.success ? 'success' : 'failure',
        activeMode,
        result: result.output,
        error: result.error,
        executionTimeMs,
      });

      return result;
    } catch (err: any) {
      const executionTimeMs = Date.now() - startTime;
      const errorMsg = err?.message || String(err);

      await logger.log({
        toolName: name,
        arguments: inputObj,
        permissionClasses: tool.permissions,
        userApproval: permResult.approval,
        status: 'failure',
        activeMode,
        error: errorMsg,
        executionTimeMs,
      });

      return {
        success: false,
        error: errorMsg,
      };
    }
  }
}
