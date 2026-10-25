import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { MaayaTool, ExecutionContext, ToolResult, JSONSchema } from './types.js';

const execAsync = promisify(exec);

export interface GitStatusInput {
  operation?: 'status' | 'log' | 'diff' | 'branch';
  limit?: number;
  args?: string[];
}

export interface GitCommitInput {
  message: string;
  all?: boolean;
}

export interface GitPushInput {
  remote?: string;
  branch?: string;
  setUpstream?: boolean;
}

/**
 * Git Status & Inspection Tool - AUTO permission
 */
export class GitStatusTool implements MaayaTool<GitStatusInput, any> {
  name = 'git.status';
  description = 'Inspect git working tree status, recent commit log, diffs, or branch info (AUTO).';
  riskLevel: 'low' = 'low';
  permissions: ['READ'] = ['READ'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        enum: ['status', 'log', 'diff', 'branch'],
        description: 'Git read operation to perform (default: status)',
      },
      limit: { type: 'number', description: 'Log count limit if operation=log (default: 5)' },
    },
  };

  async execute(input: GitStatusInput, ctx: ExecutionContext): Promise<ToolResult> {
    const cwd = ctx.workspaceRoot || process.cwd();
    const op = input?.operation || 'status';

    try {
      let cmd = 'git status --porcelain=v1 -b';
      if (op === 'log') {
        const limit = input?.limit || 5;
        cmd = `git log -n ${limit} --oneline`;
      } else if (op === 'diff') {
        cmd = 'git diff --stat';
      } else if (op === 'branch') {
        cmd = 'git branch --show-current';
      }

      const { stdout, stderr } = await execAsync(cmd, { cwd });
      return {
        success: true,
        output: {
          operation: op,
          output: stdout.trim(),
          raw: stdout,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `GitStatusError: ${err.message}`,
      };
    }
  }
}

/**
 * Git Commit Tool - ASK permission
 */
export class GitCommitTool implements MaayaTool<GitCommitInput, any> {
  name = 'git.commit';
  description = 'Record staged or working changes to the git repository (ASK).';
  riskLevel: 'medium' = 'medium';
  permissions: ['WRITE'] = ['WRITE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      message: { type: 'string', description: 'Git commit message' },
      all: { type: 'boolean', description: 'Automatically stage all tracked modified files' },
    },
    required: ['message'],
  };

  async execute(input: GitCommitInput, ctx: ExecutionContext): Promise<ToolResult> {
    const cwd = ctx.workspaceRoot || process.cwd();
    const message = input.message?.trim();

    if (!message) {
      return { success: false, error: 'GitCommitError: Commit message cannot be empty.' };
    }

    try {
      // Escape double quotes for shell execution
      const sanitizedMsg = message.replace(/"/g, '\\"');
      const allFlag = input.all ? '-a ' : '';
      const cmd = `git commit ${allFlag}-m "${sanitizedMsg}"`;

      const { stdout } = await execAsync(cmd, { cwd });
      return {
        success: true,
        output: {
          output: stdout.trim(),
          status: 'committed',
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `GitCommitError: ${err.message}`,
      };
    }
  }
}

/**
 * Git Push Tool - ASK permission (High risk / Network)
 */
export class GitPushTool implements MaayaTool<GitPushInput, any> {
  name = 'git.push';
  description = 'Push commits to remote git repository (ASK).';
  riskLevel: 'high' = 'high';
  permissions: ['NETWORK', 'WRITE'] = ['NETWORK', 'WRITE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      remote: { type: 'string', description: 'Remote repository name (default: origin)' },
      branch: { type: 'string', description: 'Branch to push' },
      setUpstream: { type: 'boolean', description: 'Set upstream tracking' },
    },
  };

  async execute(input: GitPushInput, ctx: ExecutionContext): Promise<ToolResult> {
    const cwd = ctx.workspaceRoot || process.cwd();
    const remote = input.remote || 'origin';
    const branch = input.branch || '';
    const uFlag = input.setUpstream ? '-u ' : '';

    try {
      const cmd = `git push ${uFlag}${remote} ${branch}`.trim();
      const { stdout, stderr } = await execAsync(cmd, { cwd });
      return {
        success: true,
        output: {
          output: stdout.trim() || stderr.trim(),
          status: 'pushed',
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `GitPushError: ${err.message}`,
      };
    }
  }
}
