#!/usr/bin/env node
import { Command } from 'commander';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MaayaCore, Mode } from '@maaya/core';
import { ModelProviderRegistry } from '@maaya/models';
import {
  MemoryRepository,
  MemoryCorrectionManager,
  CoreMemoryAdapter,
  DatabaseMigrator,
  getPool,
  closePool,
  testConnection,
} from '@maaya/memory';
import {
  DocumentIngestionPipeline,
  HybridRetriever,
} from '@maaya/rag';

// Load .env
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../..', '.env') });

const registry = new ModelProviderRegistry();
const defaultProvider = registry.getDefault();
const memoryRepo = new MemoryRepository();
const correctionManager = new MemoryCorrectionManager(memoryRepo);
const memoryStore = new CoreMemoryAdapter(memoryRepo);
const hybridRetriever = new HybridRetriever({
  modelProvider: defaultProvider,
});

const core = new MaayaCore({
  modelProvider: defaultProvider,
  memoryStore,
  hybridRetriever,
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

    const dbHealth = await testConnection();
    if (dbHealth.ok) {
      console.log('✅ PostgreSQL connected & pgvector operational.');
    } else {
      console.log(`⚠️ PostgreSQL offline or unconfigured: ${dbHealth.error}`);
    }
    await closePool();
  });

// ==========================================
// Memory Subcommands (Phase 3)
// ==========================================
const memoryCmd = program.command('memory').description('Manage persistent memory records');

memoryCmd
  .command('list')
  .description('List memories')
  .option('-d, --domain <domain>', 'Filter domain: work | personal | study | global')
  .option('-l, --limit <limit>', 'Maximum records to show', '20')
  .action(async (options) => {
    try {
      const memories = await memoryRepo.list({
        domain: options.domain,
        limit: parseInt(options.limit, 10),
      });

      if (memories.length === 0) {
        console.log('No memories found.');
        return;
      }

      console.log(`\n📚 MAAYA Memories (${memories.length} record${memories.length === 1 ? '' : 's'}):`);
      console.log('─'.repeat(80));
      for (const m of memories) {
        const conf = (m.confidence * 100).toFixed(0);
        console.log(`[${m.id}] (${m.domain}) [${m.type}] (conf: ${conf}%)`);
        console.log(`   ${m.content}`);
      }
      console.log('─'.repeat(80) + '\n');
    } catch (err: any) {
      console.error(`❌ Failed to list memories: ${err.message}`);
    } finally {
      await closePool();
    }
  });

memoryCmd
  .command('search <query>')
  .description('Search memories by keyword or query')
  .option('-d, --domain <domain>', 'Filter domain: work | personal | study | global')
  .option('-l, --limit <limit>', 'Maximum results', '10')
  .action(async (query, options) => {
    try {
      const memories = await memoryRepo.search(query, {
        domain: options.domain,
        limit: parseInt(options.limit, 10),
      });

      if (memories.length === 0) {
        console.log(`No memories matched: "${query}"`);
        return;
      }

      console.log(`\n🔍 Found ${memories.length} matching memory/memories for: "${query}":`);
      for (const m of memories) {
        console.log(`- [${m.id}] (${m.domain}) [${m.type}]: ${m.content}`);
      }
      console.log('');
    } catch (err: any) {
      console.error(`❌ Search error: ${err.message}`);
    } finally {
      await closePool();
    }
  });

memoryCmd
  .command('inspect <id>')
  .description('Inspect memory provenance and audit history')
  .action(async (id) => {
    try {
      const inspection = await memoryRepo.inspect(id);
      if (!inspection) {
        console.log(`Memory #${id} not found.`);
        return;
      }

      const { memory, provenance } = inspection;
      console.log(`\n🕵️ Memory Provenance Inspection [${memory.id}]`);
      console.log('─'.repeat(70));
      console.log(`Content:       "${memory.content}"`);
      console.log(`Type:          ${memory.type}`);
      console.log(`Domain:        ${memory.domain}`);
      console.log(`Importance:    ${(memory.importance * 100).toFixed(1)}%`);
      console.log(`Confidence:    ${(memory.confidence * 100).toFixed(1)}%`);
      console.log(`Source:        ${provenance.source}`);
      console.log(`Created At:    ${memory.createdAt.toISOString()}`);
      console.log(`Last Accessed: ${memory.lastAccessedAt.toISOString()}`);

      if (provenance.correctionHistory.length > 0) {
        console.log('\nAudit Trail / Correction History:');
        for (const c of provenance.correctionHistory) {
          console.log(`  - [${c.createdAt.toISOString()}] Reason: ${c.reason}`);
          console.log(`    Prior Content: "${c.oldContent}" (prev confidence: ${(c.previousConfidence * 100).toFixed(0)}%)`);
        }
      } else {
        console.log('\nAudit Trail: No corrections recorded (original memory unaltered).');
      }
      console.log('─'.repeat(70) + '\n');
    } catch (err: any) {
      console.error(`❌ Inspection error: ${err.message}`);
    } finally {
      await closePool();
    }
  });

memoryCmd
  .command('forget <id>')
  .description('Forget (delete) a memory permanently with confirmation')
  .option('-y, --yes', 'Skip confirmation prompt')
  .action(async (id, options) => {
    try {
      const mem = await memoryRepo.get(id);
      if (!mem) {
        console.log(`Memory #${id} does not exist.`);
        return;
      }

      if (!options.yes) {
        const rl = readline.createInterface({ input, output });
        const answer = await rl.question(`⚠️ Are you sure you want to forget memory #${id} ("${mem.content}")? [y/N]: `);
        rl.close();
        if (answer.trim().toLowerCase() !== 'y') {
          console.log('Operation cancelled.');
          return;
        }
      }

      const deleted = await memoryRepo.delete(id);
      if (deleted) {
        console.log(`✅ Memory #${id} forgotten successfully.`);
      } else {
        console.log(`❌ Failed to delete memory #${id}.`);
      }
    } catch (err: any) {
      console.error(`❌ Forget error: ${err.message}`);
    } finally {
      await closePool();
    }
  });

memoryCmd
  .command('export')
  .description('Export stored memories to portable format')
  .option('-d, --domain <domain>', 'Filter by domain')
  .option('-f, --format <format>', 'Export format: json | markdown', 'json')
  .action(async (options) => {
    try {
      const result = await memoryRepo.export(options.domain);
      if (options.format === 'markdown') {
        let md = `# MAAYA Memory Export (${result.exportedAt})\n\n`;
        for (const m of result.memories) {
          md += `### [${m.domain}] ${m.type} - ${m.id}\n`;
          md += `- **Content:** ${m.content}\n`;
          md += `- **Confidence:** ${m.confidence}\n`;
          md += `- **Created:** ${m.createdAt.toISOString()}\n\n`;
        }
        console.log(md);
      } else {
        console.log(JSON.stringify(result, null, 2));
      }
    } catch (err: any) {
      console.error(`❌ Export error: ${err.message}`);
    } finally {
      await closePool();
    }
  });

memoryCmd
  .command('correct <id> <newText>')
  .description('Correct a recorded memory and update source confidence')
  .option('-r, --reason <reason>', 'Reason for correction', 'User correction')
  .action(async (id, newText, options) => {
    try {
      const result = await correctionManager.correct(id, newText, options.reason);
      console.log(`\n✅ Memory #${id} corrected successfully.`);
      console.log(`New Content:       "${result.updatedMemory.content}"`);
      console.log(`Prior Content:     "${result.event.oldContent}"`);
      console.log(`Audit Event ID:    ${result.event.id}`);
      console.log(`Attenuated Records: ${result.attenuatedCount} related memory/memories from source '${result.event.attenuatedSource}'\n`);
    } catch (err: any) {
      console.error(`❌ Correction error: ${err.message}`);
    } finally {
      await closePool();
    }
  });

// ==========================================
// Database Migrations Subcommands
// ==========================================
const dbCmd = program.command('db').description('Database migration controls');

dbCmd
  .command('migrate')
  .description('Apply database migrations')
  .action(async () => {
    try {
      const migrator = new DatabaseMigrator(getPool());
      const applied = await migrator.migrate();
      if (applied.length === 0) {
        console.log('✅ Database is up to date.');
      } else {
        console.log(`✅ Applied ${applied.length} migration(s): ${applied.join(', ')}`);
      }
    } catch (err: any) {
      console.error(`❌ Migration error: ${err.message}`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

dbCmd
  .command('rollback [steps]')
  .description('Rollback database migrations')
  .action(async (steps) => {
    try {
      const migrator = new DatabaseMigrator(getPool());
      const rolledBack = await migrator.rollback(parseInt(steps || '1', 10));
      if (rolledBack.length === 0) {
        console.log('ℹ No migrations to rollback.');
      } else {
        console.log(`✅ Rolled back ${rolledBack.length} migration(s): ${rolledBack.join(', ')}`);
      }
    } catch (err: any) {
      console.error(`❌ Rollback error: ${err.message}`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

dbCmd
  .command('status')
  .description('View database migration status')
  .action(async () => {
    try {
      const migrator = new DatabaseMigrator(getPool());
      const statuses = await migrator.status();
      console.log('Migration Status:');
      for (const s of statuses) {
        const mark = s.applied ? '✔' : '·';
        const dateStr = s.appliedAt ? ` (applied: ${s.appliedAt.toISOString()})` : ' (pending)';
        console.log(`  ${mark} ${s.version}${dateStr}`);
      }
    } catch (err: any) {
      console.error(`❌ Status check error: ${err.message}`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

// --- Phase 4: Hybrid RAG Commands ---

program
  .command('ingest <filePath>')
  .description('Ingest a document or file into the MAAYA knowledge base')
  .option('-d, --domain <domain>', 'Domain: work | personal | study | global', 'work')
  .option('-t, --title <title>', 'Document title')
  .option('-s, --source-type <type>', 'Source type: file | notes | pdf | doc', 'file')
  .action(async (filePath, options) => {
    try {
      const pipeline = new DocumentIngestionPipeline({
        modelProvider: core.modelProvider as any,
      });
      console.log(`Ingesting '${filePath}' into knowledge base [domain: ${options.domain}]...`);
      const { document, chunks } = await pipeline.ingestFile(filePath, {
        domain: options.domain,
        title: options.title,
        sourceType: options.sourceType,
      });
      console.log(`\n✅ Document ingested successfully!`);
      console.log(`   ID:     ${document.id}`);
      console.log(`   Title:  ${document.title}`);
      console.log(`   Domain: ${document.domain}`);
      console.log(`   Chunks: ${chunks.length} chunk(s) stored with vector embeddings\n`);
    } catch (err: any) {
      console.error(`\n❌ Ingestion failed: ${err.message}\n`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

async function handleRagSearch(query: string, options: any) {
  try {
    const retriever = new HybridRetriever({
      modelProvider: core.modelProvider as any,
    });

    const domains = options.domains
      ? options.domains.split(',').map((d: string) => d.trim())
      : undefined;

    const sourceTypes = options.sources
      ? options.sources.split(',').map((s: string) => s.trim())
      : undefined;

    const res = await retriever.retrieve({
      query,
      sessionMode: options.mode || 'work',
      filters: {
        domains,
        allowCrossMode: Boolean(options.crossMode),
        sourceTypes,
        project: options.project,
        person: options.person,
      },
      budget: {
        maxResults: parseInt(options.limit || '5', 10),
        maxTokens: parseInt(options.maxTokens || '2048', 10),
      },
    });

    console.log(`\n🔍 Hybrid RAG Results for: "${query}"`);
    console.log(`   Session Mode:      ${options.mode || 'work'}`);
    console.log(`   Cross-Mode Active: ${res.crossMode ? '⚠️ YES' : 'NO'}`);
    console.log(`   Domains Queried:   ${res.retrievedDomains.join(', ') || 'none'}`);
    console.log(`   Sources Consulted: ${res.sourcesUsed.join(', ') || 'none'}`);
    console.log(`   Total Tokens:      ${res.totalTokens} tokens (truncated: ${res.truncated})\n`);

    if (res.items.length === 0) {
      console.log('   (No matching context found)\n');
      return;
    }

    res.items.forEach((item, index) => {
      const scoreStr = item.score.toFixed(4);
      const provStr = `[${item.sourceType}:${item.domain}]`;
      console.log(`${index + 1}. ${provStr} (Score: ${scoreStr}, Tokens: ${item.tokenCount})`);
      console.log(`   ${item.content.replace(/\n+/g, ' ').slice(0, 150)}...`);
      if (item.signals) {
        const sigParts: string[] = [];
        if (item.signals.vectorScore !== undefined) sigParts.push(`vec: ${item.signals.vectorScore.toFixed(3)}`);
        if (item.signals.keywordScore !== undefined) sigParts.push(`kw: ${item.signals.keywordScore.toFixed(3)}`);
        if (item.signals.temporalScore !== undefined) sigParts.push(`temporal: ${item.signals.temporalScore.toFixed(3)}`);
        if (item.signals.entityScore) sigParts.push(`entity: ${item.signals.entityScore.toFixed(2)}`);
        if (item.signals.projectScore) sigParts.push(`project: ${item.signals.projectScore.toFixed(2)}`);
        if (sigParts.length > 0) {
          console.log(`   Signals: ${sigParts.join(', ')}`);
        }
      }
      console.log();
    });
  } catch (err: any) {
    console.error(`\n❌ RAG Search failed: ${err.message}\n`);
    process.exit(1);
  } finally {
    await closePool();
  }
}

const ragCmd = program
  .command('rag')
  .description('Hybrid RAG retrieval and knowledge base operations');

ragCmd
  .command('search <query>')
  .description('Execute hybrid RAG retrieval across memories and knowledge base')
  .option('-m, --mode <mode>', 'Current session mode (work|personal|study)', 'work')
  .option('-d, --domains <domains>', 'Comma-separated domains to search')
  .option('--cross-mode', 'Explicitly allow cross-mode retrieval')
  .option('-s, --sources <sources>', 'Filter by sources: structured_memory,semantic_memory,conversation,knowledge_base')
  .option('-p, --project <project>', 'Project relevance filter')
  .option('--person <person>', 'Person relevance filter')
  .option('-l, --limit <limit>', 'Maximum results to return', '5')
  .option('--max-tokens <tokens>', 'Maximum token budget', '2048')
  .action(handleRagSearch);

program
  .command('search <query>')
  .description('Execute hybrid RAG retrieval (alias for "maaya rag search")')
  .option('-m, --mode <mode>', 'Current session mode (work|personal|study)', 'work')
  .option('-d, --domains <domains>', 'Comma-separated domains to search')
  .option('--cross-mode', 'Explicitly allow cross-mode retrieval')
  .option('-s, --sources <sources>', 'Filter by sources: structured_memory,semantic_memory,conversation,knowledge_base')
  .option('-p, --project <project>', 'Project relevance filter')
  .option('--person <person>', 'Person relevance filter')
  .option('-l, --limit <limit>', 'Maximum results to return', '5')
  .option('--max-tokens <tokens>', 'Maximum token budget', '2048')
  .action(handleRagSearch);

program.parse(process.argv);

