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
  MemoryReviewDigestService,
  getPool,
  closePool,
  testConnection,
} from '@maaya/memory';
import {
  DocumentIngestionPipeline,
  HybridRetriever,
} from '@maaya/rag';
import { AgentReasoningStage } from '@maaya/agent';
import { BusinessContextService } from '@maaya/business';
import { PermissionEngine, ToolAuditLogger } from '@maaya/security';
import { createDefaultToolRegistry } from '@maaya/tools';
import { getDefaultMode, setDefaultMode } from '@maaya/config';
import { InboxRepository, InboxTriageEngine, InboxFiler, TriageDestination } from '@maaya/capture';
import {
  StudySubjectRepository,
  StudyCardRepository,
  StudyTutor,
  StudyQuizEngine,
  StudyProgressTracker,
} from '@maaya/study';
import { ObsidianSyncManager, ObsidianExporter } from '@maaya/obsidian';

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
const reasoningEngine = new AgentReasoningStage({
  modelProvider: defaultProvider,
  memoryStore,
  hybridRetriever,
});

const auditLogger = new ToolAuditLogger(getPool());
const inboxRepo = new InboxRepository(getPool());
const triageEngine = new InboxTriageEngine();
const inboxFiler = new InboxFiler(getPool(), inboxRepo);
const permissionEngine = new PermissionEngine({
  confirmationHandler: async (req) => {
    const rl = readline.createInterface({ input, output });
    console.log('\n┌─────────────────────────────────────────────────────────────┐');
    console.log('│ ⚠️  TOOL PERMISSION CONFIRMATION REQUIRED                    │');
    console.log('├─────────────────────────────────────────────────────────────┤');
    console.log(`│ Tool:        ${req.toolName}`);
    console.log(`│ Risk Level:  ${req.riskLevel.toUpperCase()}`);
    console.log(`│ Permissions: ${req.permissionClasses.join(', ')}`);
    console.log(`│ Mode:        ${req.activeMode}`);
    if (req.parameters && Object.keys(req.parameters).length > 0) {
      console.log(`│ Parameters:  ${JSON.stringify(req.parameters)}`);
    }
    console.log('└─────────────────────────────────────────────────────────────┘');
    const answer = await rl.question('Proceed with execution? [y/N]: ');
    rl.close();
    return answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes';
  },
});

const toolRegistry = createDefaultToolRegistry({
  permissionEngine,
  auditLogger,
});

const reviewService = new MemoryReviewDigestService(memoryRepo, getPool());
const studySubjectRepo = new StudySubjectRepository(getPool());
const studyCardRepo = new StudyCardRepository(getPool());
const studyTutor = new StudyTutor({ retriever: hybridRetriever, modelProvider: defaultProvider });
const studyQuizEngine = new StudyQuizEngine({ pool: getPool(), cardRepo: studyCardRepo, modelProvider: defaultProvider });
const studyProgressTracker = new StudyProgressTracker(getPool(), studySubjectRepo);
const obsidianSyncManager = new ObsidianSyncManager({ pool: getPool(), permissionEngine });

const core = new MaayaCore({
  modelProvider: defaultProvider,
  memoryStore,
  hybridRetriever,
  reasoningEngine,
  toolRegistry,
  permissionEngine,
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
    reasoningEngine.modelProvider = provider;
  }
}

function renderReasoningCallouts(reasoning: any) {
  if (!reasoning) return;

  if (reasoning.opposition?.oppose) {
    console.log('\n┌─────────────────────────────────────────────────────────────┐');
    console.log('│ 🛡️  MAAYA OPPOSITION                                          │');
    console.log('├─────────────────────────────────────────────────────────────┤');
    console.log(`│ ${reasoning.opposition.reason}`);
    console.log('│');
    console.log(`│ Recommendation: ${reasoning.opposition.recommendation}`);
    console.log('└─────────────────────────────────────────────────────────────┘\n');
  }

  if (reasoning.insight) {
    console.log('\n┌─────────────────────────────────────────────────────────────┐');
    console.log(`│ 💡 MAAYA INSIGHT: ${reasoning.insight.title}`);
    console.log('├─────────────────────────────────────────────────────────────┤');
    console.log(`│ ${reasoning.insight.summary}`);
    if (reasoning.insight.evidence?.length > 0) {
      console.log(`│ Evidence: ${reasoning.insight.evidence.join('; ')}`);
    }
    console.log(`│ Recommendation: ${reasoning.insight.recommendation}`);
    console.log('└─────────────────────────────────────────────────────────────┘\n');
  }

  if (reasoning.tutorCheck?.isTutorMode && reasoning.tutorCheck.recommendation) {
    console.log('\n┌─────────────────────────────────────────────────────────────┐');
    console.log('│ 🎓 MAAYA TUTOR GUIDANCE                                      │');
    console.log('├─────────────────────────────────────────────────────────────┤');
    console.log(`│ ${reasoning.tutorCheck.recommendation}`);
    if (reasoning.tutorCheck.socraticQuestions?.length > 0) {
      console.log('│ Socratic Inquiries:');
      for (const q of reasoning.tutorCheck.socraticQuestions) {
        console.log(`│   • ${q}`);
      }
    }
    console.log('└─────────────────────────────────────────────────────────────┘\n');
  }
}

core.on('reasoning', renderReasoningCallouts);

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
  .command('reason <proposal>')
  .description('Run deep agent reasoning, opposition, and insight analysis on a proposal')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study', 'work')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | mock')
  .action(async (proposal, options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(`❌ Configuration Error: ${err.message}`);
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const mode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : 'work';

    console.log(`\n🧠 Analyzing proposal under [${mode}] mode: "${proposal}"...\n`);

    try {
      const res = await core.handleMessage(proposal, undefined, mode);
      const reasoning = res.context.reasoning;

      if (!reasoning) {
        console.log('⚡ Request was classified as simple query; deep reasoning was bypassed.');
        console.log(`Response: ${res.response}\n`);
        return;
      }

      console.log('─'.repeat(70));
      if (reasoning.decisionProposal) {
        console.log(`📌 Intent: ${reasoning.decisionProposal.intent.toUpperCase()} (Decision: ${reasoning.decisionProposal.isDecision ? 'YES' : 'NO'}, Stakes: ${reasoning.decisionProposal.stakes})`);
        if (reasoning.decisionProposal.assumptions?.length > 0) {
          console.log('\n🔍 Assumptions Identified:');
          for (const a of reasoning.decisionProposal.assumptions) {
            console.log(`   - ${a}`);
          }
        }
      }

      if (reasoning.opposition?.oppose) {
        console.log('\n🛡️  Opposition Triggered:');
        console.log(`   ${reasoning.opposition.reason}`);
        if (reasoning.opposition.risksIdentified?.length > 0) {
          console.log('   Risks:');
          for (const r of reasoning.opposition.risksIdentified) {
            console.log(`     • ${r}`);
          }
        }
        if (reasoning.opposition.alternativesConsidered?.length > 0) {
          console.log('   Alternatives:');
          for (const alt of reasoning.opposition.alternativesConsidered) {
            console.log(`     • ${alt}`);
          }
        }
        console.log(`   Recommendation: ${reasoning.opposition.recommendation}`);
      }

      if (reasoning.insight) {
        console.log(`\n💡 MAAYA Insight: ${reasoning.insight.title}`);
        console.log(`   ${reasoning.insight.summary}`);
        if (reasoning.insight.evidenceCitations?.length > 0) {
          console.log(`   Evidence: ${reasoning.insight.evidenceCitations.join('; ')}`);
        }
        console.log(`   Recommendation: ${reasoning.insight.recommendation}`);
      }

      if (reasoning.tutorCheck?.isTutorMode) {
        console.log('\n🎓 Tutor Guidance:');
        if (reasoning.tutorCheck.recommendation) {
          console.log(`   ${reasoning.tutorCheck.recommendation}`);
        }
        if (reasoning.tutorCheck.socraticQuestions?.length > 0) {
          console.log('   Socratic Questions:');
          for (const q of reasoning.tutorCheck.socraticQuestions) {
            console.log(`     • ${q}`);
          }
        }
      }

      if (reasoning.uncertaintyNotes) {
        console.log(`\n📊 Uncertainty Calibration:\n   "${reasoning.uncertaintyNotes}"`);
      }

      if (reasoning.criticReview?.invoked) {
        console.log(`\n🧐 Critic Review: ${reasoning.criticReview.passed ? 'PASSED' : 'FLAGGED'} (${reasoning.criticReview.triggerReason})`);
        if (reasoning.criticReview.critique) {
          console.log(`   Critique: ${reasoning.criticReview.critique}`);
        }
      }

      if (reasoning.synthesizedPlan) {
        console.log(`\n📋 Synthesized Plan:\n${reasoning.synthesizedPlan}`);
      }

      console.log('─'.repeat(70));
      console.log(`\n💬 Assistant Response:\n${res.response}\n`);
    } catch (err: any) {
      console.error(`❌ Reasoning error: ${err.message}`);
      process.exit(1);
    } finally {
      await closePool();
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

// ==========================================
// Business OS Subcommands (Phase 6)
// ==========================================
program
  .command('clients')
  .description('Manage and view business clients')
  .option('-s, --status <status>', 'Filter by client status (active|prospect|archived)')
  .option('-m, --mode <mode>', 'Session mode (must be work)', 'work')
  .action(async (options) => {
    try {
      const biz = new BusinessContextService(getPool());
      const clients = await biz.getClients(options.mode);
      const filtered = options.status ? clients.filter((c) => c.status === options.status) : clients;

      console.log(`\n🏢 Business Clients (${filtered.length}):`);
      if (filtered.length === 0) {
        console.log('   (No clients registered)\n');
        return;
      }

      for (const c of filtered) {
        const latestReq = await biz.clients.getLatestRequirementForClient(c.id);
        console.log(`• ${c.name} [${c.status.toUpperCase()}]${c.company ? ` - ${c.company}` : ''}`);
        if (c.email || c.phone) console.log(`  Contact: ${[c.email, c.phone].filter(Boolean).join(' | ')}`);
        if (latestReq) {
          console.log(`  Last Requirement: "${latestReq.title}" [${latestReq.status}] (${latestReq.createdAt.toLocaleDateString()})`);
        }
      }
      console.log();
    } catch (err: any) {
      console.error(`\n❌ Error: ${err.message}\n`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('projects')
  .description('Manage and view business projects and task dependencies')
  .option('-s, --status <status>', 'Filter by project status (planning|active|paused|completed|cancelled)')
  .option('-m, --mode <mode>', 'Session mode (must be work)', 'work')
  .action(async (options) => {
    try {
      const biz = new BusinessContextService(getPool());
      const projects = await biz.getProjects(options.mode);
      const filtered = options.status ? projects.filter((p) => p.status === options.status) : projects;
      const blockers = await biz.projects.getBlockingTasks();

      console.log(`\n📁 Business Projects (${filtered.length}):`);
      if (filtered.length === 0) {
        console.log('   (No projects found)\n');
        return;
      }

      for (const p of filtered) {
        const projectBlockers = blockers.filter((b) => b.projectId === p.id);
        console.log(`• ${p.name} [${p.status.toUpperCase()}]${p.budget ? ` - Budget: ₹${p.budget.toLocaleString('en-IN')}` : ''}`);
        if (p.overview) console.log(`  Overview: ${p.overview}`);
        if (p.deadline) console.log(`  Deadline: ${p.deadline.toLocaleDateString()}`);
        if (projectBlockers.length > 0) {
          console.log(`  ⚠️  Blocking Tasks (${projectBlockers.length}):`);
          for (const b of projectBlockers) {
            console.log(`     - [${b.priority.toUpperCase()}] ${b.title} (Status: ${b.status})`);
          }
        }
      }
      console.log();
    } catch (err: any) {
      console.error(`\n❌ Error: ${err.message}\n`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('money')
  .description('View financial overview, receivables, and payables')
  .option('-m, --mode <mode>', 'Session mode (must be work)', 'work')
  .action(async (options) => {
    try {
      const biz = new BusinessContextService(getPool());
      const summary = await biz.getFinancialSummary(options.mode);
      const overdues = await biz.finance.getOverdueReceivables();

      console.log('\n💰 Financial Overview:');
      console.log(`   Total Receivables:   ₹${summary.totalReceivables.toLocaleString('en-IN')}`);
      console.log(`   Pending Receivables: ₹${summary.pendingReceivables.toLocaleString('en-IN')}`);
      console.log(`   Overdue Receivables: ₹${summary.overdueReceivables.toLocaleString('en-IN')} (${overdues.length} items)`);
      console.log(`   Paid Receivables:    ₹${summary.paidReceivables.toLocaleString('en-IN')}`);
      console.log(`   Total Payables:      ₹${summary.totalPayables.toLocaleString('en-IN')}`);
      console.log(`   Net Position:        ₹${summary.netCashFlow.toLocaleString('en-IN')}`);
      if (summary.unconfirmedCount > 0) {
        console.log(`   ⚠️  Pending Confirmation: ${summary.unconfirmedCount} transactions require confirmation`);
      }

      if (overdues.length > 0) {
        console.log('\n⚠️  Overdue Receivables:');
        for (const r of overdues) {
          console.log(`   • ₹${r.amount.toLocaleString('en-IN')} - ${r.title} (Due: ${r.dueDate.toLocaleDateString()})`);
        }
      }
      console.log();
    } catch (err: any) {
      console.error(`\n❌ Error: ${err.message}\n`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('commitments')
  .description('Track pending, overdue, and fulfilled commitments')
  .option('--overdue', 'Show only overdue commitments')
  .option('-m, --mode <mode>', 'Session mode (must be work)', 'work')
  .action(async (options) => {
    try {
      const biz = new BusinessContextService(getPool());
      let comms = await biz.getCommitments(options.mode);
      if (options.overdue) {
        comms = await biz.commitments.getOverdueCommitments();
      }

      console.log(`\n🤝 Commitments (${comms.length}):`);
      if (comms.length === 0) {
        console.log('   (No commitments found)\n');
        return;
      }

      for (const c of comms) {
        const isOverdue = c.status === 'pending' && new Date(c.dueAt).getTime() < Date.now();
        const tag = isOverdue ? '⚠️ OVERDUE' : c.status.toUpperCase();
        console.log(`• [${tag}] "${c.action}"${c.person ? ` (Person: ${c.person})` : ''}`);
        console.log(`  Due: ${c.dueAt.toLocaleString()}`);
      }
      console.log();
    } catch (err: any) {
      console.error(`\n❌ Error: ${err.message}\n`);
      process.exit(1);
    } finally {
      await closePool();
    }
  });

// ==========================================
// Tool & Security Commands (Phase 7)
// ==========================================
program
  .command('tools')
  .description('List all registered tools, descriptions, and permission levels')
  .action(async () => {
    const tools = toolRegistry.list();
    console.log(`\n🛠️  Registered Tools (${tools.length}):`);
    console.log('─'.repeat(80));
    for (const t of tools) {
      const riskBadge = t.riskLevel === 'high' ? '🔴 HIGH' : t.riskLevel === 'medium' ? '🟡 MED ' : '🟢 LOW ';
      console.log(`• ${t.name.padEnd(20)} [${riskBadge}] [${t.permissions.join(', ')}]`);
      console.log(`  ${t.description}`);
    }
    console.log('─'.repeat(80) + '\n');
  });

program
  .command('audit')
  .description('Inspect durable tool audit trail')
  .option('-l, --limit <limit>', 'Maximum records to retrieve', '20')
  .option('-t, --tool <name>', 'Filter by tool name')
  .option('-m, --mode <mode>', 'Filter by mode')
  .action(async (options) => {
    try {
      const limit = parseInt(options.limit || '20', 10);
      const records = options.tool
        ? await auditLogger.getLogsByTool(options.tool, limit)
        : await auditLogger.getRecentLogs(limit);

      const filtered = options.mode ? records.filter((r) => r.activeMode === options.mode) : records;

      console.log(`\n📜 Tool Audit Trail (${filtered.length} entries):`);
      console.log('─'.repeat(90));
      if (filtered.length === 0) {
        console.log('   (No audit logs found)\n');
        return;
      }

      for (const r of filtered) {
        const timeStr = r.timestamp ? new Date(r.timestamp).toISOString() : 'unknown';
        const statusBadge = r.status === 'success' ? '✅ SUCCESS' : r.status === 'denied' ? '🛑 DENIED ' : '❌ FAILED ';
        const appBadge = r.userApproval === 'auto' ? 'AUTO' : r.userApproval === 'granted' ? 'APPROVED' : 'DENIED';
        console.log(`[${timeStr}] ${statusBadge} | ${r.toolName.padEnd(18)} | Mode: ${r.activeMode.padEnd(8)} | Approval: ${appBadge}`);
        if (r.arguments && Object.keys(r.arguments).length > 0) {
          console.log(`  Args:   ${JSON.stringify(r.arguments)}`);
        }
        if (r.error) {
          console.log(`  Error:  ${r.error}`);
        }
      }
      console.log('─'.repeat(90) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Failed to query audit logs: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

program
  .command('mode [target]')
  .description('Show or set default operating mode (work | personal | study)')
  .action(async (target) => {
    try {
      if (target) {
        const normalized = target.toLowerCase().trim() as Mode;
        if (!['work', 'personal', 'study'].includes(normalized)) {
          console.error(`\n❌ Invalid mode "${target}". Choose from: work, personal, study\n`);
          return;
        }
        setDefaultMode(normalized);
        console.log(`\n🔄 Default mode switched to: [${normalized.toUpperCase()}]`);
      } else {
        const current = getDefaultMode();
        console.log(`\n🎯 Current default mode: [${current.toUpperCase()}]`);
      }
      const active = getDefaultMode();
      const core = new MaayaCore();
      const config = core.modeRegistry.get(active);
      console.log('─'.repeat(60));
      console.log(`• Description: ${config.description}`);
      console.log(`• Tone:        ${config.tone}`);
      console.log(`• Opposition:  ${config.opposition ? 'ENABLED' : 'DISABLED'}`);
      console.log(`• Insight:     ${config.insight ? 'ENABLED' : 'DISABLED'}`);
      console.log(`• Tutor Check: ${config.tutorCheck ? 'ENABLED' : 'DISABLED'}`);
      console.log('─'.repeat(60) + '\n');
    } finally {
      await closePool();
    }
  });

program
  .command('note <rawText>')
  .description('Quick capture note from any mode into inbox (zero model calls)')
  .option('-m, --mode <mode>', 'Override capture mode', getDefaultMode())
  .action(async (rawText, options) => {
    try {
      // Hot path: zero model call guarantee
      const captureResult = await inboxRepo.capture({
        rawText,
        activeMode: options.mode || getDefaultMode(),
        source: 'cli',
      });

      if (captureResult.isOfflineQueue) {
        console.log(`\n💾 [OFFLINE QUEUE] Saved to local queue: ${captureResult.queuePath}`);
        console.log(`   ID:     ${captureResult.item.id}`);
        console.log(`   Note:   "${rawText}"`);
        console.log(`   Mode:   ${captureResult.item.activeMode}\n`);
      } else {
        console.log(`\n📥 [INBOX] Note captured (Status: unsorted)`);
        console.log(`   ID:     ${captureResult.item.id}`);
        console.log(`   Note:   "${rawText}"`);
        console.log(`   Mode:   ${captureResult.item.activeMode}\n`);
      }
    } catch (err: any) {
      console.error(`\n❌ Failed to capture note: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

program
  .command('inbox')
  .description('Interactive triage queue of unprocessed notes')
  .option('--auto', 'Automatically file items based on classifier suggestions')
  .action(async (options) => {
    try {
      // Flush offline queue if items exist
      const flushResult = await inboxRepo.flushOfflineQueue();
      if (flushResult.flushed > 0) {
        console.log(`\n🔄 Flushed ${flushResult.flushed} offline queued notes into database.`);
      }

      const items = await inboxRepo.list({ status: 'unsorted' });
      if (items.length === 0) {
        console.log('\n🎉 Inbox is empty! All notes processed.\n');
        return;
      }

      console.log(`\n📥 Inbox Triage Queue (${items.length} unsorted items):`);
      console.log('─'.repeat(70));

      const rl = readline.createInterface({ input, output });

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const suggestion = triageEngine.classify(item.rawText, item.activeMode);

        console.log(`\n[Item ${i + 1}/${items.length}] ID: ${item.id} (Mode: ${item.activeMode})`);
        console.log(`"${item.rawText}"`);
        console.log(`👉 Suggested: [${suggestion.destination.toUpperCase()}] (${(suggestion.confidence * 100).toFixed(0)}% confidence - ${suggestion.reason})`);

        let destination: TriageDestination = suggestion.destination;

        if (!options.auto) {
          const answer = await rl.question(
            'Action: [1] Accept [2] Task [3] Commitment [4] Memory [5] Study Fact [6] Discard [s] Skip > '
          );
          const choice = answer.trim().toLowerCase();
          if (choice === 's') {
            console.log('⏩ Skipped.');
            continue;
          } else if (choice === '2') {
            destination = 'task';
          } else if (choice === '3') {
            destination = 'commitment';
          } else if (choice === '4') {
            destination = 'memory';
          } else if (choice === '5') {
            destination = 'study_fact';
          } else if (choice === '6') {
            destination = 'discard';
          } else {
            destination = suggestion.destination;
          }
        }

        const res = await inboxFiler.fileItem(item.id, destination);
        if (res.status === 'discarded') {
          console.log(`🗃️  Archived item (never hard-deleted).`);
        } else {
          console.log(`✅ Filed to ${res.destinationType.toUpperCase()} (ID: ${res.destinationId})`);
        }
      }

      rl.close();
      console.log('\n─'.repeat(70) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Inbox error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

program
  .command('review [periodDays]')
  .description('Interactive memory review workflow with confidence auditing and corrections')
  .option('--confirm-all', 'Confirm all low-confidence memories in the period')
  .option('--json', 'Output digest in JSON format')
  .action(async (periodDaysStr, options) => {
    try {
      const days = parseInt(periodDaysStr || '7', 10);
      const digest = await reviewService.getDigest(days);

      if (options.json) {
        console.log(JSON.stringify(digest, null, 2));
        return;
      }

      console.log(`\n🧠 Memory Review Digest (Last ${days} days):`);
      console.log('═'.repeat(75));
      console.log(`Total Memories:     ${digest.totalMemories}`);
      console.log(`Needs Confirmation: ${digest.lowConfidenceCount} (confidence < 0.6)`);
      console.log(`Recent Corrections: ${digest.correctionsCount}`);
      console.log('═'.repeat(75));

      if (digest.groups.length === 0) {
        console.log('\n(No memories found for this review period.)\n');
        return;
      }

      for (const grp of digest.groups) {
        console.log(`\n📂 [${grp.domain.toUpperCase()}] ${grp.type} (${grp.items.length} items):`);
        console.log('─'.repeat(70));
        for (const item of grp.items) {
          const badge = item.isLowConfidence ? '⚠️  [NEEDS CONFIRMATION]' : '✅ [VERIFIED]';
          console.log(`• ID: ${item.memory.id} (${(item.memory.confidence * 100).toFixed(0)}% conf) ${badge}`);
          console.log(`  "${item.memory.content}"`);
          if (item.contradictionNotice) {
            console.log(`  ⚡ Contradiction: ${item.contradictionNotice}`);
          }

          if (options.confirmAll && item.isLowConfidence) {
            await reviewService.confirm(item.memory.id);
            console.log(`  👉 Auto-confirmed to 100% confidence.`);
          }
        }
      }

      if (digest.recentCorrections.length > 0) {
        console.log(`\n📜 Recent Corrections Audit History:`);
        console.log('─'.repeat(70));
        for (const c of digest.recentCorrections) {
          console.log(`• [${new Date(c.createdAt).toLocaleDateString()}] Memory: ${c.memoryId}`);
          console.log(`  Old: "${c.oldContent}"`);
          console.log(`  New: "${c.newContent}" (Reason: ${c.reason})`);
        }
      }
      console.log('\n' + '═'.repeat(75) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Review error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

const studyCmd = program
  .command('study')
  .description('Study mode knowledge system, active learning tutor, and SM-2 flashcard engine');

studyCmd
  .command('explain <topic>')
  .description('Explain a topic using 4-part pedagogical tutor pattern (Fact, Example, Misconception, Check)')
  .option('-s, --subject <subject>', 'Subject focus')
  .action(async (topic, options) => {
    try {
      console.log(`\n📚 MAAYA Study Tutor: "${topic}"\n`);
      const explanation = await studyTutor.explainConcept(topic, options.subject);
      console.log(`💡 Core Fact:\n   ${explanation.fact}\n`);
      console.log(`🔬 Concrete Example:\n   ${explanation.example}\n`);
      console.log(`⚠️  Common Misconception:\n   ${explanation.misconception}\n`);
      console.log(`❓ Check for Understanding:\n   ${explanation.checkQuestion}\n`);
      console.log(`📌 Grounding Citation: ${explanation.sourceCitation}\n`);
    } catch (err: any) {
      console.error(`\n❌ Study explanation failed: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

studyCmd
  .command('review [subject]')
  .description('Interactive SM-2 flashcard review session')
  .action(async (subjectName) => {
    try {
      let subjectId: string | undefined;
      if (subjectName) {
        const sub = await studySubjectRepo.getBySlug(studySubjectRepo.slugify(subjectName));
        if (sub) subjectId = sub.id;
      }

      const dueCards = await studyCardRepo.getDueCards(subjectId, 20);
      if (dueCards.length === 0) {
        console.log('\n🎉 No cards due for review! Outstanding work.\n');
        return;
      }

      console.log(`\n🃏 SM-2 Flashcard Review (${dueCards.length} cards due):`);
      console.log('═'.repeat(70));

      const rl = readline.createInterface({ input, output });

      for (let i = 0; i < dueCards.length; i++) {
        const card = dueCards[i];
        console.log(`\n[Card ${i + 1}/${dueCards.length}]`);
        console.log(`Front: ${card.front}`);
        await rl.question('Press Enter to reveal answer...');
        console.log(`Back:  ${card.back}`);

        const ratingStr = await rl.question('Rate recall quality [0: blackout, 3: difficult, 5: perfect] (0-5) > ');
        const rating = parseInt(ratingStr.trim() || '4', 10);
        const updated = await studyCardRepo.recordReview(card.id, isNaN(rating) ? 4 : rating);
        console.log(`✅ Next review in ${updated.intervalDays} day(s) (EF: ${updated.easinessFactor.toFixed(2)}, reps: ${updated.repetitions})`);
      }

      rl.close();
      console.log('\n═'.repeat(70) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Flashcard review error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

studyCmd
  .command('quiz [subject]')
  .description('Quick 3-question active recall check')
  .action(async (subjectName) => {
    try {
      const sub = await studySubjectRepo.getOrCreate(subjectName || 'general-knowledge');
      const questions = await studyQuizEngine.generateQuiz(sub.id, 3);

      console.log(`\n📝 Study Quiz: ${sub.name} (${questions.length} questions)`);
      console.log('═'.repeat(70));

      const rl = readline.createInterface({ input, output });
      let score = 0;

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        console.log(`\nQuestion ${i + 1}: ${q.question}`);
        const ans = await rl.question('Your answer: ');
        const evalRes = studyQuizEngine.evaluateAnswer(q, ans);
        if (evalRes.correct) {
          console.log(`✅ ${evalRes.feedback}`);
          score++;
        } else {
          console.log(`❌ ${evalRes.feedback}`);
        }
      }

      rl.close();
      await studyQuizEngine.recordQuizResult(sub.id, score, questions.length);
      console.log(`\n🏁 Quiz complete! Score: ${score}/${questions.length} (${Math.round((score / questions.length) * 100)}%)\n`);
    } catch (err: any) {
      console.error(`\n❌ Quiz error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

studyCmd
  .command('progress')
  .description('Display per-subject coverage, retention rate, and upcoming due cards')
  .action(async () => {
    try {
      const allProgress = await studyProgressTracker.getAllProgress();
      console.log(`\n📊 Study Progress & Knowledge Retention:`);
      console.log('═'.repeat(80));

      if (allProgress.length === 0) {
        console.log('   (No study subjects registered yet. Create cards or run maaya study explain <topic>)\n');
        return;
      }

      for (const p of allProgress) {
        console.log(`• Subject:         ${p.subject.name} (${p.subject.slug})`);
        console.log(`  Total Cards:     ${p.totalCards}`);
        console.log(`  Cards Due Today: ${p.dueCards}`);
        console.log(`  Cards Reviewed:  ${p.reviewedCards}`);
        console.log(`  Retention Rate:  ${p.retentionRate}%`);
        console.log(`  Quizzes Taken:   ${p.quizzesTaken} (Average Score: ${p.averageQuizScore}%)`);
        console.log('─'.repeat(80));
      }
      console.log('');
    } catch (err: any) {
      console.error(`\n❌ Progress query error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

const obsidianCmd = program
  .command('obsidian')
  .description('Obsidian vault export, sync state manager, and drift detector');

obsidianCmd
  .command('sync')
  .description('Sync MAAYA knowledge base into Obsidian vault (<vault>/MAAYA/)')
  .option('-f, --force', 'Force overwrite vault files even if manual drift is detected')
  .action(async (options) => {
    try {
      console.log('\n🔄 Exporting knowledge base to Obsidian...');
      const res = await obsidianSyncManager.sync({ force: options.force });

      console.log('═'.repeat(75));
      console.log(`📂 Vault Directory:   ${res.vaultDir}`);
      console.log(`📁 MAAYA Folder:       ${res.maayaDir}`);
      console.log(`📄 Total Generated:   ${res.totalGenerated}`);
      console.log(`✏️  Files Written:     ${res.filesWritten}`);
      console.log(`🔒 Unchanged (Clean): ${res.filesUnchanged}`);

      if (res.driftDetectedCount > 0) {
        console.log(`⚠️  Drift Warnings:    ${res.driftDetectedCount} file(s) modified in Obsidian:`);
        for (const w of res.driftWarnings) {
          console.log(`   - ${w}`);
        }
      }
      console.log('═'.repeat(75) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Obsidian sync error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

obsidianCmd
  .command('status')
  .description('Show Obsidian vault sync state and drift status')
  .action(async () => {
    try {
      const stateMap = await obsidianSyncManager.getStoredSyncState();
      console.log('\n📊 Obsidian Sync Status:');
      console.log('═'.repeat(75));
      console.log(`Vault Location: ${obsidianSyncManager.getVaultPath()}`);
      console.log(`Target Folder:  ${obsidianSyncManager.getMAAYADir()}`);
      console.log(`Tracked Files:  ${stateMap.size}`);
      console.log('═'.repeat(75) + '\n');
    } catch (err: any) {
      console.error(`\n❌ Status query failed: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

program.parse(process.argv);

