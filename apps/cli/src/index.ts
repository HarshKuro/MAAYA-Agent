#!/usr/bin/env node
import { Command } from 'commander';

const program = new Command();

program
  .name('maaya')
  .description('MAAYA — Personal AI operating agent')
  .version('0.1.0');

program
  .command('chat')
  .description('Start interactive chat session with MAAYA')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .action((options) => {
    console.log(`Starting MAAYA session in mode: ${options.mode}`);
    console.log('Core runtime pipeline will be connected in Phase 1.');
  });

program
  .command('ask <question>')
  .description('Ask MAAYA a single query')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .action((question, options) => {
    console.log(`[${options.mode}] Query: ${question}`);
    console.log('Core runtime pipeline will be connected in Phase 1.');
  });

program
  .command('doctor')
  .description('Check environment, database, and system status')
  .action(() => {
    console.log('MAAYA System Doctor: Scaffolding active.');
  });

program.parse(process.argv);
