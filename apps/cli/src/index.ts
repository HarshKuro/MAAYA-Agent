#!/usr/bin/env node
import { Command } from 'commander';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MaayaCore, Mode } from '@maaya/core';
import { ModelProviderRegistry } from '@maaya/models';

// Load .env
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../..', '.env') });

const registry = new ModelProviderRegistry();
const core = new MaayaCore({
  modelProvider: registry.getDefault(),
});

const program = new Command();

program
  .name('maaya')
  .description('MAAYA — Personal AI operating agent')
  .version('0.1.0');

function configureProvider(providerName?: string) {
  if (providerName) {
    const provider = registry.get(providerName);
    core.modelProvider = provider;
  }
}

program
  .command('chat')
  .description('Start interactive chat session with MAAYA')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | mock')
  .action(async (options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(`\n❌ Configuration Error: ${err.message}\n`);
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const initialMode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : 'work';
    const session = core.createSession(initialMode);
    const activeProvider = (core.modelProvider as any).name || 'unknown';

    console.log(`\n🤖 MAAYA initialized [Mode: ${session.mode} | Provider: ${activeProvider}]`);
    console.log("Type your message, '/mode <work|personal|study>' to switch, or 'exit' to quit.\n");

    const rl = readline.createInterface({ input, output });

    while (true) {
      const line = await rl.question(`[${session.mode}] > `);
      const trimmed = line.trim();

      if (!trimmed) continue;
      if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
        console.log('Session ended.');
        break;
      }

      if (trimmed.startsWith('/mode ')) {
        const targetMode = trimmed.slice(6).trim() as Mode;
        if (validModes.includes(targetMode)) {
          core.setMode(session.id, targetMode);
          console.log(`Switched to ${targetMode} mode.\n`);
        } else {
          console.log(`Invalid mode. Available modes: ${validModes.join(', ')}\n`);
        }
        continue;
      }

      output.write('MAAYA: ');
      try {
        for await (const chunk of core.handleMessageStream(trimmed, session.id)) {
          output.write(chunk);
        }
        output.write('\n\n');
      } catch (err: any) {
        console.error(`\n❌ [${activeProvider} error]: ${err.message}\n`);
      }
    }

    rl.close();
  });

program
  .command('ask <question>')
  .description('Ask MAAYA a single query')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | mock')
  .action(async (question, options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(`❌ Configuration Error: ${err.message}`);
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const mode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : 'work';
    const activeProvider = (core.modelProvider as any).name || 'unknown';

    try {
      for await (const chunk of core.handleMessageStream(question, undefined, mode)) {
        output.write(chunk);
      }
      output.write('\n');
    } catch (err: any) {
      console.error(`❌ [${activeProvider} error]: ${err.message}`);
      process.exit(1);
    }
  });

program
  .command('doctor')
  .description('Check environment, database, and system status')
  .action(async () => {
    console.log('Checking MAAYA System...');
    console.log('✅ Core Runtime initialized.');
    console.log(`✅ Default Modes registered: ${core.modeRegistry.getAll().map(m => m.name).join(', ')}`);
    console.log(`✅ Configured Model Providers: ${registry.getAll().map(p => `${p.name} (${p.isLocal ? 'local' : 'cloud'})`).join(', ')}`);
    console.log(`✅ Active Default Provider: ${(core.modelProvider as any).name}`);
    console.log(`✅ Network Mode: ${registry.networkMode}`);
  });

program.parse(process.argv);
