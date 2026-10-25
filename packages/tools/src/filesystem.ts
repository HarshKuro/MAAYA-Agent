import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { MaayaTool, ExecutionContext, ToolResult, JSONSchema } from './types.js';

export interface ReadFileInput {
  path: string;
  encoding?: BufferEncoding;
  maxBytes?: number;
}

export interface WriteFileInput {
  path: string;
  content: string;
  encoding?: BufferEncoding;
}

export interface DeleteFileInput {
  path: string;
  recursive?: boolean;
}

export interface ListDirectoryInput {
  path: string;
}

function resolveSafePath(filePath: string, workspaceRoot?: string): string {
  const normalized = path.normalize(filePath);
  if (path.isAbsolute(normalized)) {
    return normalized;
  }
  const root = workspaceRoot || process.cwd();
  return path.resolve(root, normalized);
}

/**
 * Filesystem Read Tool (files, directories) - AUTO permission
 */
export class FilesystemReadTool implements MaayaTool<ReadFileInput | ListDirectoryInput, any> {
  name = 'filesystem.read';
  description = 'Read file contents or list directory files safely across platforms.';
  riskLevel: 'low' = 'low';
  permissions: ['READ'] = ['READ'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Relative or absolute file/directory path' },
      encoding: { type: 'string', description: 'Character encoding (default utf-8)' },
      maxBytes: { type: 'number', description: 'Maximum bytes to read' },
    },
    required: ['path'],
  };

  async execute(input: ReadFileInput | ListDirectoryInput, ctx: ExecutionContext): Promise<ToolResult> {
    try {
      const targetPath = resolveSafePath(input.path, ctx.workspaceRoot);
      const stat = await fs.stat(targetPath);

      if (stat.isDirectory()) {
        const entries = await fs.readdir(targetPath, { withFileTypes: true });
        const list = entries.map((e) => ({
          name: e.name,
          isDirectory: e.isDirectory(),
          isFile: e.isFile(),
        }));
        return {
          success: true,
          output: {
            path: targetPath,
            type: 'directory',
            entries: list,
          },
        };
      }

      const encoding = (input as ReadFileInput).encoding || 'utf-8';
      let content = await fs.readFile(targetPath, { encoding });

      if ((input as ReadFileInput).maxBytes && content.length > (input as ReadFileInput).maxBytes!) {
        content = content.slice(0, (input as ReadFileInput).maxBytes!);
      }

      return {
        success: true,
        output: {
          path: targetPath,
          type: 'file',
          sizeBytes: stat.size,
          content,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `FilesystemReadError: ${err.message}`,
      };
    }
  }
}

/**
 * Filesystem Write Tool - ASK permission
 */
export class FilesystemWriteTool implements MaayaTool<WriteFileInput, any> {
  name = 'filesystem.write';
  description = 'Write or overwrite files on the host filesystem.';
  riskLevel: 'medium' = 'medium';
  permissions: ['WRITE'] = ['WRITE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Relative or absolute target file path' },
      content: { type: 'string', description: 'Text or data content to write' },
      encoding: { type: 'string', description: 'File encoding (default utf-8)' },
    },
    required: ['path', 'content'],
  };

  async execute(input: WriteFileInput, ctx: ExecutionContext): Promise<ToolResult> {
    try {
      const targetPath = resolveSafePath(input.path, ctx.workspaceRoot);
      const parentDir = path.dirname(targetPath);

      // Ensure directory tree exists
      await fs.mkdir(parentDir, { recursive: true });

      const encoding = input.encoding || 'utf-8';
      await fs.writeFile(targetPath, input.content, { encoding });

      const stat = await fs.stat(targetPath);

      return {
        success: true,
        output: {
          path: targetPath,
          bytesWritten: stat.size,
          status: 'written',
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `FilesystemWriteError: ${err.message}`,
      };
    }
  }
}

/**
 * Filesystem Delete Tool - ALWAYS ASK permission (Hard Floor)
 */
export class FilesystemDeleteTool implements MaayaTool<DeleteFileInput, any> {
  name = 'filesystem.delete';
  description = 'Permanently delete files or directories (ALWAYS ASK hard floor).';
  riskLevel: 'high' = 'high';
  permissions: ['DELETE'] = ['DELETE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Path of file or directory to remove' },
      recursive: { type: 'boolean', description: 'Remove directory recursively' },
    },
    required: ['path'],
  };

  async execute(input: DeleteFileInput, ctx: ExecutionContext): Promise<ToolResult> {
    try {
      const targetPath = resolveSafePath(input.path, ctx.workspaceRoot);
      const stat = await fs.stat(targetPath);

      if (stat.isDirectory()) {
        await fs.rm(targetPath, { recursive: input.recursive ?? true, force: true });
      } else {
        await fs.unlink(targetPath);
      }

      return {
        success: true,
        output: {
          path: targetPath,
          status: 'deleted',
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `FilesystemDeleteError: ${err.message}`,
      };
    }
  }
}
