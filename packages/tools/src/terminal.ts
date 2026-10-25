import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { MaayaTool, ExecutionContext, ToolResult, JSONSchema } from './types.js';

const execAsync = promisify(exec);

export interface TerminalExecuteInput {
  command: string;
  cwd?: string;
  timeoutMs?: number;
  env?: Record<string, string>;
}

export interface TerminalExecuteOutput {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

/**
 * Host Terminal Execution Tool - ASK permission (DENIED in study mode)
 */
export class TerminalExecuteTool implements MaayaTool<TerminalExecuteInput, TerminalExecuteOutput> {
  name = 'terminal.execute';
  description = 'Execute a shell command safely on the host system with timeout controls.';
  riskLevel: 'high' = 'high';
  permissions: ['EXECUTE'] = ['EXECUTE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      command: { type: 'string', description: 'The shell command line string to execute' },
      cwd: { type: 'string', description: 'Optional working directory for command execution' },
      timeoutMs: { type: 'number', description: 'Execution timeout in milliseconds (default: 30000ms)' },
      env: { type: 'object', description: 'Optional custom environment variables' },
    },
    required: ['command'],
  };

  async execute(input: TerminalExecuteInput, ctx: ExecutionContext): Promise<ToolResult<TerminalExecuteOutput>> {
    const startTime = Date.now();
    const command = input.command?.trim();

    if (!command) {
      return {
        success: false,
        error: 'TerminalExecuteError: Command string cannot be empty.',
      };
    }

    const cwd = input.cwd || ctx.workspaceRoot || process.cwd();
    const timeout = input.timeoutMs || 30000;
    const isWindows = process.platform === 'win32';

    // On Windows, use PowerShell to support standard modern scripting commands reliably
    const shell = isWindows ? 'powershell.exe' : '/bin/sh';

    try {
      const mergedEnv = {
        ...process.env,
        ...ctx.env,
        ...input.env,
      };

      const { stdout, stderr } = await execAsync(command, {
        cwd,
        timeout,
        shell,
        env: mergedEnv,
        maxBuffer: 5 * 1024 * 1024, // 5MB buffer
      });

      const durationMs = Date.now() - startTime;

      return {
        success: true,
        output: {
          command,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode: 0,
          durationMs,
        },
      };
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      const exitCode = typeof err.code === 'number' ? err.code : 1;
      const isTimeout = Boolean(err.killed || err.signal === 'SIGTERM' || /timed?\s*out/i.test(err.message || ''));
      const stdout = err.stdout ? String(err.stdout).trim() : '';
      const stderr = err.stderr ? String(err.stderr).trim() : '';
      const errorDetail = isTimeout
        ? `Execution timed out after ${timeout}ms: ${err.message || stderr}`
        : (stderr || err.message || stdout);

      return {
        success: false,
        error: `TerminalExecuteError (exit ${exitCode}): ${errorDetail}`,
        output: {
          command,
          stdout,
          stderr,
          exitCode,
          durationMs,
        },
      };
    }
  }
}
