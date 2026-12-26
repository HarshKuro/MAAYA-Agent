/**
 * MAAYA Computer Control, Server, MCP, Notes, Replay, Bench, Setup & Companion CLI commands.
 */

import { homedir } from 'node:os';
import { join } from 'node:path';
import * as readline from 'node:readline';
import { Command } from 'commander';
import { MaayaCore } from '@maaya/core';
import { ComputerController, ControlMode, Win32Backend } from '@maaya/computer';
import { AppNotesStore } from '@maaya/live';
import { ModelProviderRegistry, summarizeProviderCosts } from '@maaya/models';
import { StreamingPlannerLoop } from '@maaya/planner';
import { PermissionEngine } from '@maaya/security';
import { LocalBrainServer, MaayaMcpServer } from '@maaya/server';
import {
  formatReplayTable,
  loadRunLog,
  runCaptureBenchmark,
  runDoctorDiagnostics,
  runProviderBenchmark,
} from '@maaya/telemetry';
import { OnboardingWizard, WindowsCompanionController } from '@maaya/companion';

function maayaDataPath(filename: string): string {
  return join(homedir(), '.maaya', filename);
}

export function registerComputerCommands(
  program: Command,
  deps: { core: MaayaCore; registry: ModelProviderRegistry; permissionEngine: PermissionEngine }
): void {
  const notesStore = new AppNotesStore(maayaDataPath('app-notes.json'));

  // 1. maaya run — full Freefall-parity voice/text/screen computer control
  program
    .command('run')
    .description('Run computer-control task through MAAYA Core & SafetyGate (dry-run by default)')
    .option('--text <request>', 'Text request to execute')
    .option('--provider <spec>', 'Model provider spec (vendor:model, default demo)', 'demo')
    .option('--mode <mode>', 'Control mode: dry-run | background | drive | guide', 'dry-run')
    .option('--live', 'Enable live OS input injection (turns off dry-run)')
    .option('--target-app <app>', 'Target app for background or private mode')
    .option('--drive-consent', 'Acknowledge explicit consent for drive mode')
    .action(async (opts) => {
      const mode: ControlMode = opts.live && opts.mode === 'dry-run' ? 'drive' : (opts.mode as ControlMode);
      const isLive = mode === 'drive' || mode === 'background';
      const provider = deps.registry.get(opts.provider);
      const ctrl = new ComputerController({
        mode,
        driveConsent: Boolean(opts.driveConsent || opts.live),
        targetApp: opts.targetApp ?? null,
        demoModel: provider.name === 'demo',
        backend: isLive ? new Win32Backend() : undefined,
        permissionEngine: deps.permissionEngine,
      });

      const loop = new StreamingPlannerLoop({
        controller: ctrl,
        streamModel: async function* (prompt) {
          for await (const chunk of provider.stream({ messages: [{ role: 'user', content: prompt }] })) {
            if (chunk.delta) yield chunk.delta;
          }
        },
        onSay: (text) => console.log(`[MAAYA]: ${text}`),
      });

      const text = opts.text || 'scroll down';
      const activeNotes = notesStore.getForApp(opts.targetApp);
      const res = await loop.runTurn(text, { activeApp: opts.targetApp, appNotes: activeNotes });

      console.log(`mode=${ctrl.mode} instant=${res.usedInstant} done=${res.done} ok=${res.dispatched.every((d) => d.outcome.ok)}`);
      for (const d of res.dispatched) {
        console.log(`  [${d.outcome.observedVia}] ${d.command.raw} -> ${d.outcome.detail}`);
      }
      if (res.summary) console.log(`summary: ${res.summary}`);
    });

  // 2. maaya serve — Local Brain Server bound strictly to 127.0.0.1
  program
    .command('serve')
    .description('Start local MAAYA Brain server on 127.0.0.1 with bearer token authentication')
    .option('--port <port>', 'Loopback port', '8765')
    .option('--provider <spec>', 'Model provider spec (vendor:model)', 'demo')
    .option('--mode <mode>', 'Default control mode', 'dry-run')
    .action(async (opts) => {
      const provider = deps.registry.get(opts.provider);
      const ctrl = new ComputerController({ mode: opts.mode as ControlMode, permissionEngine: deps.permissionEngine });
      const planner = new StreamingPlannerLoop({
        controller: ctrl,
        streamModel: async function* (prompt) {
          for await (const chunk of provider.stream({ messages: [{ role: 'user', content: prompt }] })) {
            if (chunk.delta) yield chunk.delta;
          }
        },
      });
      const server = new LocalBrainServer({
        host: '127.0.0.1',
        port: parseInt(opts.port, 10),
        planner,
        controller: ctrl,
        appNotes: notesStore,
      });
      const info = await server.start();
      console.log(`brain listening url=${info.url} provider=${provider.name} mode=${ctrl.mode}`);
      console.log(`auth_token_configured=true (loopback only)`);
    });

  // 3. maaya mcp — JSON-RPC 2.0 MCP Server over stdio
  program
    .command('mcp')
    .description('Start MAAYA MCP server over stdio (routes all actions through SafetyGate)')
    .option('--mode <mode>', 'Control mode (default dry-run)', 'dry-run')
    .action(async (opts) => {
      const mcp = new MaayaMcpServer({
        controller: new ComputerController({ mode: opts.mode as ControlMode, permissionEngine: deps.permissionEngine }),
        appNotes: notesStore,
      });
      const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const req = JSON.parse(trimmed);
          const reply = await mcp.handleRequest(req);
          process.stdout.write(JSON.stringify(reply) + '\n');
        } catch (err: any) {
          process.stdout.write(
            JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err?.message || 'Parse error' } }) + '\n'
          );
        }
      }
    });

  // 4. maaya notes — Per-app notes (max 10 apps, 5 notes/app)
  const notesCmd = program.command('notes').description('Manage per-app instructions for MAAYA');
  notesCmd
    .command('add <app> <note>')
    .description('Add a note for a specific app')
    .action((app, note) => {
      const list = notesStore.add(app, note);
      console.log(`Saved note for ${app} (${list.length}/5).`);
    });
  notesCmd
    .command('list')
    .description('List all per-app notes')
    .action(() => {
      console.log(JSON.stringify(notesStore.listAll(), null, 2));
    });
  notesCmd
    .command('remove <app>')
    .description('Remove all notes for an app')
    .action((app) => {
      const ok = notesStore.remove(app);
      console.log(ok ? `Removed notes for ${app}.` : `No notes found for ${app}.`);
    });
  notesCmd
    .command('clear')
    .description('Clear all per-app notes')
    .action(() => {
      notesStore.clear();
      console.log('Cleared all per-app notes.');
    });

  // 5. maaya replay <file> — Six Clocks timing table
  program
    .command('replay <file>')
    .description('Print Six Clocks median/p95 latency table from a JSONL telemetry log')
    .action((file) => {
      const samples = loadRunLog(file);
      console.log(formatReplayTable(samples));
    });

  // 6. maaya bench [suite] — Capture & Provider benchmarks
  program
    .command('bench [suite]')
    .description('Run latency benchmarks: capture | provider (default: capture)')
    .option('--provider <spec>', 'Provider spec for provider benchmark', 'demo')
    .option('-n, --iterations <count>', 'Iterations', '10')
    .action(async (suite = 'capture', opts) => {
      const n = parseInt(opts.iterations, 10);
      const res = suite === 'provider'
        ? await runProviderBenchmark(opts.provider, n)
        : await runCaptureBenchmark(n);
      console.log(JSON.stringify(res, null, 2));
    });

  // 7. maaya companion — Companion status & dry-run check
  program
    .command('companion')
    .description('Inspect MAAYA Windows Companion state and run a safe dry-run target check')
    .action(() => {
      const comp = new WindowsCompanionController();
      const pos = comp.flyToTarget(640, 360, 'MAAYA Companion Ready');
      console.log(JSON.stringify({ state: comp.state, shortcut: comp.shortcut, muted: comp.isMuted(), position: pos }, null, 2));
    });

  // 8. maaya diagnostics — Extended Freefall-parity doctor with --ping & readiness.json
  program
    .command('diagnostics')
    .description('Run MAAYA voice/screen/provider readiness check with optional --ping')
    .option('--ping', 'Send a short test prompt to verify model access')
    .option('--ping-spec <spec>', 'Specific vendor:model spec to ping', 'demo')
    .action(async (opts) => {
      const report = await runDoctorDiagnostics({
        ping: Boolean(opts.ping),
        pingSpec: opts.pingSpec,
        readinessPath: maayaDataPath('readiness.json'),
      });
      console.log(JSON.stringify(report, null, 2));
    });
}

export async function runOnboardingSetup(modelSpec = 'demo'): Promise<void> {
  const wizard = new OnboardingWizard();
  const res = await wizard.run({ modelSpec, consentGranted: true });
  console.log(res.disclosureText);
  console.log(JSON.stringify({
    completed: res.completed,
    selectedModel: res.selectedModel,
    dryRunPassed: res.dryRunPassed,
  }, null, 2));
}

export async function printProviderCosts(registry: ModelProviderRegistry): Promise<void> {
  const records = await registry.usageRecorder.getRecords();
  const summary = summarizeProviderCosts(records);
  if (summary.length === 0) {
    console.log('No model usage recorded in this session yet.');
    return;
  }
  console.log(JSON.stringify(summary, null, 2));
}
