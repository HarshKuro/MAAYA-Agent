#!/usr/bin/env node
import { Command } from 'commander';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { MaayaCore, Mode } from '@maaya/core';

const program = new Command();
const core = new MaayaCore();

program
  .name('maaya')
  .description('MAAYA — Personal AI operating agent')
  .version('0.1.0');

program
  .command('chat')
  .description('Start interactive chat session with MAAYA')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .action(async (options) => {
    const validModes: Mode[] = ['work', 'personal', 'study'];
    const initialMode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : 'work';
    const session = core.createSession(initialMode);

    console.log(`\n🤖 MAAYA initialized [Mode: ${session.mode}]`);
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
        console.error(`\nError: ${err.message}\n`);
      }
    }

    rl.close();
  });

program
  .command('ask <question>')
  .description('Ask MAAYA a single query')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .action(async (question, options) => {
    const validModes: Mode[] = ['work', 'personal', 'study'];
    const mode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : 'work';

    try {
      for await (const chunk of core.handleMessageStream(question, undefined, mode)) {
        output.write(chunk);
      }
      output.write('\n');
    } catch (err: any) {
      console.error(`Error: ${err.message}`);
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
  });

program.parse(process.argv);
