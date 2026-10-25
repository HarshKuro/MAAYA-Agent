/**
 * MAAYA Host Tools (Phase 7)
 */
export * from './types.js';
export * from './registry.js';
export * from './filesystem.js';
export * from './terminal.js';
export * from './git.js';
export * from './memory.js';

import { ToolRegistry } from './registry.js';
import { FilesystemReadTool, FilesystemWriteTool, FilesystemDeleteTool } from './filesystem.js';
import { TerminalExecuteTool } from './terminal.js';
import { GitStatusTool, GitCommitTool, GitPushTool } from './git.js';
import { MemoryReadTool, MemoryWriteTool } from './memory.js';
import { PermissionEngine, ToolAuditLogger } from '@maaya/security';

/**
 * Creates and initializes a ToolRegistry populated with all default MAAYA host tools.
 */
export function createDefaultToolRegistry(options?: {
  permissionEngine?: PermissionEngine;
  auditLogger?: ToolAuditLogger;
}): ToolRegistry {
  const registry = new ToolRegistry(options);

  registry.register(new FilesystemReadTool());
  registry.register(new FilesystemWriteTool());
  registry.register(new FilesystemDeleteTool());
  registry.register(new TerminalExecuteTool());
  registry.register(new GitStatusTool());
  registry.register(new GitCommitTool());
  registry.register(new GitPushTool());
  registry.register(new MemoryReadTool());
  registry.register(new MemoryWriteTool());

  return registry;
}
