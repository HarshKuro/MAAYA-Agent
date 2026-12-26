/**
 * MAAYA MCP Server (`maaya mcp`).
 * Exposes screen observation, safe computer commands, task queue, and per-app notes
 * over JSON-RPC 2.0 to external agents (Claude Code, Cursor, Codex) through MAAYA's
 * exact same SafetyGate, PermissionEngine, and dry-run default.
 */

import { ComputerController, parseLine } from '@maaya/computer';
import { AppNotesStore } from '@maaya/live';
import { TaskQueue } from '@maaya/planner';
import { SafetyGate } from '@maaya/security';

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export class MaayaMcpServer {
  readonly controller: ComputerController;
  readonly safetyGate: SafetyGate;
  readonly tasks: TaskQueue;
  readonly appNotes: AppNotesStore;

  constructor(options: {
    controller?: ComputerController;
    safetyGate?: SafetyGate;
    tasks?: TaskQueue;
    appNotes?: AppNotesStore;
  } = {}) {
    this.controller = options.controller ?? new ComputerController({ mode: 'dry-run' });
    this.safetyGate = options.safetyGate ?? new SafetyGate();
    this.tasks = options.tasks ?? new TaskQueue();
    this.appNotes = options.appNotes ?? new AppNotesStore();
  }

  listTools() {
    return [
      {
        name: 'maaya_act',
        description: 'Execute line commands through MAAYA SafetyGate and active control mode (dry-run by default).',
        inputSchema: {
          type: 'object',
          properties: {
            lines: { type: 'array', items: { type: 'string' } },
          },
          required: ['lines'],
        },
      },
      {
        name: 'maaya_task_add',
        description: 'Add a task to MAAYA TaskQueue.',
        inputSchema: {
          type: 'object',
          properties: { title: { type: 'string' } },
          required: ['title'],
        },
      },
      {
        name: 'maaya_task_list',
        description: 'List all tasks in MAAYA TaskQueue.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'maaya_notes_list',
        description: 'List configured per-app notes.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'maaya_status',
        description: 'Return current control mode and active task.',
        inputSchema: { type: 'object', properties: {} },
      },
    ];
  }

  async handleRequest(req: McpJsonRpcRequest): Promise<McpJsonRpcResponse> {
    const id = req.id ?? null;

    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'maaya-mcp', version: '0.1.0' },
          capabilities: { tools: {} },
        },
      };
    }

    if (req.method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: this.listTools() } };
    }

    if (req.method === 'tools/call') {
      const name = String(req.params?.name || '');
      const args = (req.params?.arguments as Record<string, unknown>) || {};

      if (name === 'maaya_status') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                mode: this.controller.mode,
                activeTask: this.tasks.active() ?? null,
                totalTasks: this.tasks.list().length,
              }),
            }],
          },
        };
      }

      if (name === 'maaya_task_add') {
        const task = this.tasks.add(String(args.title || 'Untitled'));
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(task) }] } };
      }

      if (name === 'maaya_task_list') {
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(this.tasks.list()) }] } };
      }

      if (name === 'maaya_notes_list') {
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(this.appNotes.listAll()) }] } };
      }

      if (name === 'maaya_act') {
        const lines = Array.isArray(args.lines) ? args.lines.map(String) : [];
        const results = [];
        for (const raw of lines.slice(0, 12)) {
          const parsed = parseLine(raw);
          if (!parsed || parsed.kind === 'rejected') {
            results.push({ raw, ok: false, error: parsed ? parsed.reason : 'empty' });
            continue;
          }
          const safety = this.safetyGate.evaluate({ verb: parsed.verb, raw: parsed.raw, args: parsed.args });
          if (safety.decision === 'deny') {
            results.push({ raw, ok: false, error: safety.reason });
            continue;
          }
          const disp = await this.controller.dispatch(parsed);
          results.push({ raw, ok: disp.outcome.ok, observedVia: disp.outcome.observedVia, detail: disp.outcome.detail, error: disp.outcome.error });
        }
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ mode: this.controller.mode, results }) }] } };
      }

      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${req.method}` } };
  }
}
