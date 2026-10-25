import { getPool, MemoryRepository, MemoryType } from '@maaya/memory';
import { MaayaTool, ExecutionContext, ToolResult, JSONSchema } from './types.js';

export interface MemoryReadInput {
  query?: string;
  type?: string;
  domain?: string;
  limit?: number;
}

export interface MemoryWriteInput {
  content: string;
  type?: string;
  domain?: 'work' | 'personal' | 'study' | 'global';
  confidence?: number;
  tags?: string[];
  sourceType?: string;
}

/**
 * Memory Read Tool - AUTO permission
 */
export class MemoryReadTool implements MaayaTool<MemoryReadInput, any> {
  name = 'memory.read';
  description = 'Search or recall stored memories from persistent memory storage.';
  riskLevel: 'low' = 'low';
  permissions: ['READ'] = ['READ'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search keywords or phrases' },
      type: { type: 'string', description: 'Memory type filter (fact, preference, instruction, observation)' },
      domain: { type: 'string', description: 'Memory domain filter (work, personal, study, global)' },
      limit: { type: 'number', description: 'Maximum results to return (default: 5)' },
    },
  };

  private repository?: MemoryRepository;

  constructor(repository?: MemoryRepository) {
    this.repository = repository;
  }

  private getRepo(): MemoryRepository {
    if (!this.repository) {
      this.repository = new MemoryRepository(getPool());
    }
    return this.repository;
  }

  async execute(input: MemoryReadInput, ctx: ExecutionContext): Promise<ToolResult> {
    const repo = this.getRepo();
    const domain = (input?.domain || ctx.activeMode || 'work') as any;
    const limit = input?.limit || 5;

    try {
      if (input?.query) {
        const results = await repo.search(input.query, {
          domain,
          limit,
        });
        return {
          success: true,
          output: {
            count: results.length,
            memories: results,
          },
        };
      }

      const results = await repo.list({
        domain,
        limit,
      });

      return {
        success: true,
        output: {
          count: results.length,
          memories: results,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `MemoryReadError: ${err.message}`,
      };
    }
  }
}

/**
 * Memory Write Tool - AUTO (under work/global), ASK / policy controlled
 */
export class MemoryWriteTool implements MaayaTool<MemoryWriteInput, any> {
  name = 'memory.write';
  description = 'Store or persist a verified fact, preference, or observation in persistent memory.';
  riskLevel: 'medium' = 'medium';
  permissions: ['WRITE'] = ['WRITE'];

  inputSchema: JSONSchema = {
    type: 'object',
    properties: {
      content: { type: 'string', description: 'The text content to store as memory' },
      type: {
        type: 'string',
        enum: ['fact', 'preference', 'instruction', 'observation'],
        description: 'Category of memory',
      },
      domain: {
        type: 'string',
        enum: ['work', 'personal', 'study', 'global'],
        description: 'Domain scope',
      },
      confidence: { type: 'number', description: 'Confidence score between 0.0 and 1.0' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Categorization tags' },
    },
    required: ['content'],
  };

  private repository?: MemoryRepository;

  constructor(repository?: MemoryRepository) {
    this.repository = repository;
  }

  private getRepo(): MemoryRepository {
    if (!this.repository) {
      this.repository = new MemoryRepository(getPool());
    }
    return this.repository;
  }

  async execute(input: MemoryWriteInput, ctx: ExecutionContext): Promise<ToolResult> {
    const repo = this.getRepo();
    const domain = (input.domain || ctx.activeMode || 'work') as any;
    const memType = (input.type ? input.type.toUpperCase() : 'FACT') as MemoryType;

    try {
      const memory = await repo.create({
        content: input.content.trim(),
        type: memType,
        domain,
        confidence: input.confidence ?? 0.9,
        source: input.sourceType || 'agent_tool',
        metadata: input.tags ? { tags: input.tags } : undefined,
      });

      return {
        success: true,
        output: {
          id: memory.id,
          content: memory.content,
          domain: memory.domain,
          type: memory.type,
          createdAt: memory.createdAt,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `MemoryWriteError: ${err.message}`,
      };
    }
  }
}
