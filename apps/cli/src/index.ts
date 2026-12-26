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
import { getDefaultMode, setDefaultMode, loadMaayaEnv } from '@maaya/config';
import { InboxRepository, InboxTriageEngine, InboxFiler, TriageDestination } from '@maaya/capture';
import {
  StudySubjectRepository,
  StudyCardRepository,
  StudyTutor,
  StudyQuizEngine,
  StudyProgressTracker,
} from '@maaya/study';
import { ObsidianSyncManager, ObsidianExporter } from '@maaya/obsidian';
import {
  NativeAudioRecorder,
  calculateWavMetrics,
  SarvamSttProvider,
  SarvamTtsProvider,
  NativeOsVoiceProvider,
  SentenceStreamingChunker,
  KokoroTtsProvider,
  FasterWhisperSttProvider,
  LocalVoiceProvider,
} from '@maaya/voice';
import {
  colors,
  glyphs,
  drawHeader,
  drawBox,
  formatModeBadge,
  formatInsightBlock,
  formatTable,
  divider,
} from './ui/theme.js';
import {
  formatActionableError,
  formatConfirmationCard,
} from './ui/errors.js';
import {
  generateTodayBriefing,
  formatTodayBriefing,
} from './commands/today.js';
import {
  getSystemStatus,
  formatSystemStatus,
} from './commands/status.js';
import {
  parseDecisionsFile,
  formatDecisionsList,
} from './commands/decisions.js';
import {
  formatStubMessage,
  stubs,
} from './commands/stubs.js';
import { runVoiceCommand } from './commands/voice.js';
import { handleProactiveCommand } from './commands/proactive.js';
import { registerComputerCommands, runOnboardingSetup, printProviderCosts } from './commands/computer.js';

// Robustly load environment variables across local, global npm link, and home directory
loadMaayaEnv();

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
    console.log(
      formatConfirmationCard({
        toolName: req.toolName,
        riskLevel: req.riskLevel,
        permissionClasses: req.permissionClasses,
        activeMode: req.activeMode,
        parameters: req.parameters,
      })
    );
    const answer = await rl.question(`  ${colors.bold('Proceed with execution?')} [y/N]: `);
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

core.contextBuilderStage.setInboxProvider({
  async getRecentNotes(mode, limit = 5) {
    try {
      const items = await inboxRepo.list({ limit });
      return items.map((i) => i.rawText);
    } catch {
      return [];
    }
  },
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
    const lines = [
      `${glyphs.shield}  ${colors.bold(colors.danger('MAAYA OPPOSITION'))}`,
      divider(56),
      colors.white(reasoning.opposition.reason),
      '',
      `${colors.bold('Recommendation:')} ${colors.yellow(reasoning.opposition.recommendation)}`,
    ];
    console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.red }) + '\n');
  }

  if (reasoning.insight) {
    console.log(
      formatInsightBlock(
        `${colors.bold(reasoning.insight.title)}\n${reasoning.insight.summary}\n\n${colors.bold('Recommendation:')} ${reasoning.insight.recommendation}`,
        reasoning.insight.evidence
      )
    );
  }

  if (reasoning.tutorCheck?.isTutorMode && reasoning.tutorCheck.recommendation) {
    const lines = [
      `${glyphs.books}  ${colors.bold(colors.magenta('MAAYA TUTOR GUIDANCE'))}`,
      divider(56),
      colors.white(reasoning.tutorCheck.recommendation),
    ];
    if (reasoning.tutorCheck.socraticQuestions?.length > 0) {
      lines.push('');
      lines.push(colors.bold('Socratic Inquiries:'));
      for (const q of reasoning.tutorCheck.socraticQuestions) {
        lines.push(`  ${glyphs.bullet} ${colors.muted(q)}`);
      }
    }
    console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.magenta }) + '\n');
  }
}

core.on('reasoning', renderReasoningCallouts);

program
  .command('chat')
  .description('Start interactive chat session with MAAYA')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | mock')
  .action(async (options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const defMode = getDefaultMode() as Mode;
    const initialMode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : defMode;
    const session = core.createSession(initialMode);

    console.log(drawHeader(session.mode, 'ONLINE'));
    console.log(`Type your message, ${colors.bold('/mode <work|personal|study>')} to switch, or ${colors.bold('exit')} to quit.\n`);

    const rl = readline.createInterface({ input, output });

    while (true) {
      const line = await rl.question(`${formatModeBadge(session.mode)} > `);
      const trimmed = line.trim();

      if (!trimmed) continue;
      if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
        console.log(`\n${colors.muted('Session ended. Have a productive day.')}\n`);
        break;
      }

      if (trimmed.startsWith('/mode ')) {
        const targetMode = trimmed.slice(6).trim() as Mode;
        if (validModes.includes(targetMode)) {
          core.setMode(session.id, targetMode);
          console.log(`\n${glyphs.check} Switched to ${formatModeBadge(targetMode)} mode.\n`);
        } else {
          console.log(`\n${glyphs.cross} Invalid mode. Available modes: ${validModes.map((m) => formatModeBadge(m)).join(', ')}\n`);
        }
        continue;
      }

      output.write(`\n${colors.bold('MAAYA')}: `);
      try {
        for await (const chunk of core.handleMessageStream(trimmed, session.id)) {
          output.write(chunk);
        }
        output.write('\n\n');
      } catch (err: any) {
        console.error(formatActionableError(err));
      }
    }

    rl.close();
    await closePool();
  });

program
  .command('ask [question]')
  .description('Ask MAAYA a single query (supports text, voice recording, and spoken response)')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | sarvam | mock')
  .option('-v, --voice', 'Speak response aloud using voice engine')
  .option('-r, --record [seconds]', 'Record voice question from microphone (default 10s)')
  .option('-d, --device <device>', 'Audio recording microphone device name')
  .option('--voice-provider <provider>', 'Voice provider: local | cloud | sarvam | os | mock')
  .action(async (questionArg, options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const defMode = getDefaultMode() as Mode;
    const mode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : defMode;

    let question = questionArg;

    let rawVp = options.voiceProvider ||
      process.env.VOICE_PROVIDER ||
      (process.env.LOCAL_VOICE === 'true' ? 'local' : (process.env.SARVAM_API_KEY ? 'sarvam' : 'os'));
    if (rawVp.toLowerCase() === 'cloud') rawVp = 'sarvam';
    const activeVoiceProvider = rawVp;

    if (options.record || (!question && process.stdin.isTTY)) {
      const durationSec = typeof options.record === 'string' ? parseInt(options.record, 10) : 10;
      const recorder = new NativeAudioRecorder(options.device);
      const activeMic = recorder.getActiveDevice() || 'Default Microphone';
      console.log(colors.bold(colors.red(`\n🎙️  Recording question from "${activeMic}" (${durationSec}s)... Speak now!`)));
      try {
        const audioBuf = await recorder.recordDuration(durationSec);
        if (!audioBuf || audioBuf.length === 0) {
          console.error(colors.yellow('No audio captured from microphone.'));
          process.exit(1);
        }

        const metrics = calculateWavMetrics(audioBuf);
        if (metrics.isSilent) {
          console.log(colors.yellow(`\n⚠️  [Silence Detected] Microphone input level was near zero (Peak: ${metrics.peakPercent.toFixed(1)}%, RMS: ${metrics.rms.toFixed(1)}).`));
        } else {
          console.log(colors.dim(`    [Audio Signal Level: ${metrics.peakPercent.toFixed(0)}% Peak, RMS ${metrics.rms.toFixed(0)}]`));
        }

        const isLocalVoice = activeVoiceProvider === 'local' || activeVoiceProvider === 'whisper';
        const sttEngineName = isLocalVoice ? 'faster-whisper (Local GPU)' : 'Sarvam AI Saaras v4';
        console.log(colors.cyan(`⏱️  Transcribing speech via ${sttEngineName} STT...`));
        const stt = isLocalVoice
          ? new FasterWhisperSttProvider()
          : (activeVoiceProvider === 'os' ? new NativeOsVoiceProvider().stt : new SarvamSttProvider());

        const sttRes = await stt.transcribe(audioBuf);
        if (!sttRes.text || !sttRes.text.trim()) {
          console.error(colors.yellow('No speech detected from microphone. Please try again or provide text.'));
          process.exit(1);
        }
        question = sttRes.text;
        console.log(colors.bold(colors.cyan(`🗣️  Recognized Query: "${question}"\n`)));
      } catch (recErr: any) {
        console.error(colors.red(`Microphone recording error: ${recErr.message}`));
        process.exit(1);
      }
    }

    if (!question) {
      console.error(colors.red('Error: Please provide a question string or use -r to speak into the microphone.'));
      process.exit(1);
    }

    try {
      let fullResponse = '';
      for await (const chunk of core.handleMessageStream(question, undefined, mode)) {
        output.write(chunk);
        fullResponse += chunk;
      }
      output.write('\n');

      if (options.voice) {
        const isLocalTts = activeVoiceProvider === 'local' || activeVoiceProvider === 'kokoro';
        const ttsEngineName = isLocalTts ? 'Kokoro-82M (Local GPU)' : (activeVoiceProvider === 'os' ? 'Native OS' : 'Sarvam Bulbul');
        console.log(colors.dim(`\n🔊 Speaking response aloud via ${ttsEngineName}...`));
        const tts = isLocalTts
          ? new KokoroTtsProvider()
          : (activeVoiceProvider === 'os' ? new NativeOsVoiceProvider().tts : new SarvamTtsProvider());

        const sentences = SentenceStreamingChunker.splitSentences(fullResponse);
        for (const sentence of sentences) {
          await tts.speak(sentence, { gender: 'female' });
        }
      } else {
        console.log(colors.dim(`\n💡 Tip: Add "-v" or "--voice" to hear MAAYA speak the reply aloud, or run "maaya voice" for an interactive voice session.`));
      }
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('today')
  .description('Prioritized daily command-center briefing synthesized from business, memory, and study')
  .option('-m, --mode <mode>', 'Target mode: work | personal | study')
  .action(async (options) => {
    try {
      const mode = options.mode || getDefaultMode();
      const briefing = await generateTodayBriefing(getPool(), mode);
      console.log(formatTodayBriefing(briefing));
    } catch (err: any) {
      console.error(formatActionableError(err));
    } finally {
      await closePool();
    }
  });

program
  .command('status')
  .description('Show current mode, provider configuration, database connectivity, and operational metrics')
  .action(async () => {
    try {
      const snapshot = await getSystemStatus(getPool());
      console.log(formatSystemStatus(snapshot));
    } catch (err: any) {
      console.error(formatActionableError(err));
    } finally {
      await closePool();
    }
  });

program
  .command('decisions [query]')
  .description('Inspect recorded architectural and operational decisions log')
  .action(async (query) => {
    try {
      const decisionsPath = join(__dirname, '../../..', 'DECISIONS.md');
      const records = parseDecisionsFile(decisionsPath);
      console.log(formatDecisionsList(records, query));
    } catch (err: any) {
      console.error(formatActionableError(err));
    }
  });

program
  .command('reason <proposal>')
  .description('Run deep agent reasoning, opposition, and insight analysis on a proposal')
  .option('-m, --mode <mode>', 'Session mode: work | personal | study')
  .option('-p, --provider <provider>', 'Model provider: ollama | groq | openrouter | lmstudio | mock')
  .action(async (proposal, options) => {
    try {
      configureProvider(options.provider);
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    }

    const validModes: Mode[] = ['work', 'personal', 'study'];
    const defMode = getDefaultMode() as Mode;
    const mode: Mode = validModes.includes(options.mode as Mode) ? (options.mode as Mode) : defMode;

    console.log(`\n${glyphs.sparkle} Analyzing proposal under ${formatModeBadge(mode)}: "${colors.highlight(proposal)}"\n`);

    try {
      const res = await core.handleMessage(proposal, undefined, mode);
      const reasoning = res.context.reasoning;

      if (!reasoning) {
        console.log(`${glyphs.info} Request was classified as simple query; deep reasoning bypassed.`);
        console.log(`\n${colors.bold('Response:')} ${res.response}\n`);
        return;
      }

      console.log(divider(60));
      if (reasoning.decisionProposal) {
        console.log(
          `📌 Intent: ${colors.bold(reasoning.decisionProposal.intent.toUpperCase())} (Decision: ${reasoning.decisionProposal.isDecision ? colors.success('YES') : colors.muted('NO')}, Stakes: ${colors.warning(reasoning.decisionProposal.stakes)})`
        );
        if (reasoning.decisionProposal.assumptions?.length > 0) {
          console.log('\n🔍 Assumptions Identified:');
          for (const a of reasoning.decisionProposal.assumptions) {
            console.log(`   ${glyphs.bullet} ${a}`);
          }
        }
      }

      if (reasoning.opposition?.oppose) {
        const lines = [
          `${glyphs.shield}  ${colors.bold(colors.danger('MAAYA OPPOSITION TRIGGERED'))}`,
          divider(56),
          colors.white(reasoning.opposition.reason),
          '',
          `${colors.bold('Recommendation:')} ${colors.yellow(reasoning.opposition.recommendation)}`,
        ];
        console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.red }) + '\n');
      }

      if (reasoning.insight) {
        console.log(
          formatInsightBlock(
            `${colors.bold(reasoning.insight.title)}\n${reasoning.insight.summary}\n\n${colors.bold('Recommendation:')} ${reasoning.insight.recommendation}`,
            reasoning.insight.evidenceCitations
          )
        );
      }

      if (reasoning.tutorCheck?.isTutorMode && reasoning.tutorCheck.recommendation) {
        const lines = [
          `${glyphs.books}  ${colors.bold(colors.magenta('TUTOR GUIDANCE'))}`,
          divider(56),
          colors.white(reasoning.tutorCheck.recommendation),
        ];
        console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.magenta }) + '\n');
      }

      if (reasoning.criticReview?.invoked) {
        console.log(
          `\n🧐 Critic Review: ${reasoning.criticReview.passed ? colors.success('PASSED') : colors.warning('FLAGGED')} (${reasoning.criticReview.triggerReason})`
        );
      }

      console.log(divider(60));
      console.log(`\n${colors.bold('MAAYA Response:')}\n${res.response}\n`);
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('doctor')
  .description('Comprehensive environment, database, and system diagnostics')
  .action(async () => {
    console.log(drawHeader(getDefaultMode(), 'DIAGNOSTIC PREFLIGHT'));
    console.log(`  ${glyphs.check} Core Runtime:             ${colors.success('INITIALIZED')}`);
    console.log(`  ${glyphs.check} Default Modes:            ${colors.cyan(core.modeRegistry.getAll().map((m) => m.name).join(', '))}`);
    console.log(`  ${glyphs.check} Configured Providers:     ${colors.highlight(registry.getAll().map((p) => `${p.name} (${p.isLocal ? 'local' : 'cloud'})`).join(', '))}`);
    console.log(`  ${glyphs.check} Active Provider:          ${colors.bold(colors.green((core.modelProvider as any).name))}`);
    console.log(`  ${glyphs.check} Network Mode:             ${colors.highlight(registry.networkMode)}`);

    const dbHealth = await testConnection();
    if (dbHealth.ok) {
      console.log(`  ${glyphs.check} PostgreSQL & pgvector:    ${colors.success('CONNECTED & OPERATIONAL')}\n`);
    } else {
      console.log(`  ${glyphs.cross} PostgreSQL Connection:    ${colors.danger('UNREACHABLE')}`);
      console.log(formatActionableError(new Error(dbHealth.error || 'Connection failed')));
    }
    await closePool();
  });

// ==========================================
// Future Phase Stubs (Phase 10, 12, 14)
// ==========================================
program
  .command('voice [provider]')
  .description('Interactive hands-free conversational voice command center: local (GPU) or cloud (Sarvam)')
  .option('-s, --session <id>', 'Resume an existing session for seamless continuity')
  .option('-m, --mode <mode>', 'Initial mode (work|personal|study)', 'work')
  .option('-p, --provider <provider>', 'Voice provider (local|cloud|sarvam|os|mock)')
  .option('-t, --time <seconds>', 'Default voice recording duration in seconds (default 10)', '10')
  .option('-d, --device <device>', 'Audio recording microphone device name or index')
  .option('--briefing', 'Trigger audio daily briefing immediately upon start')
  .action(async (providerArg, opts) => {
    try {
      const businessService = new BusinessContextService(getPool());
      const selectedProvider = providerArg || opts.provider;
      const recTime = opts.time ? parseInt(opts.time, 10) : 10;
      await runVoiceCommand(
        {
          session: opts.session,
          mode: opts.mode as Mode,
          provider: selectedProvider,
          device: opts.device,
          briefing: opts.briefing,
          time: recTime,
        },
        {
          core,
          inboxRepo,
          businessService,
        }
      );
    } catch (err: any) {
      console.error(formatActionableError(err));
      process.exit(1);
    } finally {
      await closePool();
    }
  });

program
  .command('setup')
  .description('Interactive onboarding and configuration wizard with dry-run verification')
  .option('--model <spec>', 'Model spec (vendor:model, default demo)', 'demo')
  .action(async (opts) => {
    await runOnboardingSetup(opts.model);
  });

program
  .command('backup')
  .description('Point-in-time state backup and database snapshot (Phase 12)')
  .action(() => {
    console.log(formatStubMessage(stubs.backup));
  });

program
  .command('restore')
  .description('Disaster recovery and state restoration from snapshot archive (Phase 12)')
  .action(() => {
    console.log(formatStubMessage(stubs.restore));
  });

program
  .command('export')
  .description('Export persistent memories and business entities in open formats (Phase 12)')
  .action(() => {
    console.log(formatStubMessage(stubs.export));
  });

program
  .command('costs')
  .description('Token usage and per-provider cost analytics')
  .action(async () => {
    await printProviderCosts(registry);
  });

// Register Freefall full-parity computer control, server, MCP, notes, replay, bench & companion commands
registerComputerCommands(program, { core, registry, permissionEngine });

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

      console.log(`\n🏢 ${colors.bold('Business Clients')} (${filtered.length}):`);
      console.log(divider(60));
      if (filtered.length === 0) {
        console.log(`   ${colors.muted('(No clients registered)')}\n`);
        return;
      }

      for (const c of filtered) {
        const latestReq = await biz.clients.getLatestRequirementForClient(c.id);
        const statusBadge =
          c.status === 'active'
            ? colors.success(`[${c.status.toUpperCase()}]`)
            : colors.muted(`[${c.status.toUpperCase()}]`);
        console.log(`${glyphs.bullet} ${colors.highlight(c.name)} ${statusBadge}${c.company ? ` - ${colors.muted(c.company)}` : ''}`);
        if (c.email || c.phone) console.log(`  Contact: ${colors.muted([c.email, c.phone].filter(Boolean).join(' | '))}`);
        if (latestReq) {
          console.log(`  Last Requirement: "${colors.white(latestReq.title)}" [${latestReq.status}] (${latestReq.createdAt.toLocaleDateString()})`);
        }
      }
      console.log(divider(60) + '\n');
    } catch (err: any) {
      console.error(formatActionableError(err));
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

      console.log(`\n📁 ${colors.bold('Business Projects')} (${filtered.length}):`);
      console.log(divider(60));
      if (filtered.length === 0) {
        console.log(`   ${colors.muted('(No projects found)')}\n`);
        return;
      }

      for (const p of filtered) {
        const projectBlockers = blockers.filter((b) => b.projectId === p.id);
        const statusBadge =
          p.status === 'active'
            ? colors.success(`[${p.status.toUpperCase()}]`)
            : colors.muted(`[${p.status.toUpperCase()}]`);
        console.log(`${glyphs.bullet} ${colors.highlight(p.name)} ${statusBadge}${p.budget ? ` - Budget: ${colors.highlight('₹' + p.budget.toLocaleString('en-IN'))}` : ''}`);
        if (p.overview) console.log(`  Overview: ${colors.muted(p.overview)}`);
        if (p.deadline) console.log(`  Deadline: ${colors.cyan(p.deadline.toLocaleDateString())}`);
        if (projectBlockers.length > 0) {
          console.log(`  ${glyphs.warning}  ${colors.warning(`Blocking Tasks (${projectBlockers.length}):`)}`);
          for (const b of projectBlockers) {
            console.log(`     - [${b.priority.toUpperCase()}] ${b.title} (Status: ${b.status})`);
          }
        }
      }
      console.log(divider(60) + '\n');
    } catch (err: any) {
      console.error(formatActionableError(err));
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

      const lines = [
        `${colors.bold('FINANCIAL OVERVIEW')}`,
        divider(56),
        `Total Receivables:   ${colors.highlight('₹' + summary.totalReceivables.toLocaleString('en-IN'))}`,
        `Pending Receivables: ${colors.highlight('₹' + summary.pendingReceivables.toLocaleString('en-IN'))}`,
        `Overdue Receivables: ${summary.overdueReceivables > 0 ? colors.danger('₹' + summary.overdueReceivables.toLocaleString('en-IN')) : colors.muted('₹0')} (${overdues.length} items)`,
        `Paid Receivables:    ${colors.success('₹' + summary.paidReceivables.toLocaleString('en-IN'))}`,
        `Total Payables:      ${colors.highlight('₹' + summary.totalPayables.toLocaleString('en-IN'))}`,
        `Net Position:        ${summary.netCashFlow >= 0 ? colors.success('₹' + summary.netCashFlow.toLocaleString('en-IN')) : colors.danger('₹' + summary.netCashFlow.toLocaleString('en-IN'))}`,
      ];

      if (summary.unconfirmedCount > 0) {
        lines.push('');
        lines.push(`${glyphs.warning}  ${colors.warning(`Pending Confirmation: ${summary.unconfirmedCount} transactions`)}`);
      }

      console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.green }) + '\n');

      if (overdues.length > 0) {
        console.log(`  ${glyphs.warning}  ${colors.danger('Overdue Receivables:')}`);
        for (const r of overdues) {
          console.log(`     ${glyphs.bullet} ₹${r.amount.toLocaleString('en-IN')} - ${colors.highlight(r.title)} (Due: ${r.dueDate.toLocaleDateString()})`);
        }
        console.log('');
      }
    } catch (err: any) {
      console.error(formatActionableError(err));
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

      console.log(`\n🤝 ${colors.bold('Commitments')} (${comms.length}):`);
      console.log(divider(60));
      if (comms.length === 0) {
        console.log(`   ${colors.muted('(No commitments found)')}\n`);
        return;
      }

      for (const c of comms) {
        const isOverdue = c.status === 'pending' && new Date(c.dueAt).getTime() < Date.now();
        const tag = isOverdue
          ? colors.danger('! OVERDUE')
          : c.status === 'fulfilled'
          ? colors.success('✓ FULFILLED')
          : colors.cyan('→ PENDING');
        console.log(`${tag} ${colors.highlight(c.action)}${c.person ? ` ${colors.muted(`(${c.person})`)}` : ''}`);
        console.log(`  Due: ${colors.muted(new Date(c.dueAt).toLocaleString())}`);
      }
      console.log(divider(60) + '\n');
    } catch (err: any) {
      console.error(formatActionableError(err));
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
    console.log(`\n🛠️  ${colors.bold('Registered Tools')} (${tools.length}):`);
    console.log(divider(70));
    for (const t of tools) {
      const riskBadge =
        t.riskLevel === 'high'
          ? colors.danger('🔴 HIGH')
          : t.riskLevel === 'medium'
          ? colors.warning('🟡 MED ')
          : colors.success('🟢 LOW ');
      console.log(`${glyphs.bullet} ${colors.highlight(t.name.padEnd(20))} [${riskBadge}] ${colors.muted(`[${t.permissions.join(', ')}]`)}`);
      console.log(`  ${t.description}`);
    }
    console.log(divider(70) + '\n');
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

      console.log(`\n📜 ${colors.bold('Tool Audit Trail')} (${filtered.length} entries):`);
      console.log(divider(75));
      if (filtered.length === 0) {
        console.log(`   ${colors.muted('(No audit logs found)')}\n`);
        return;
      }

      for (const r of filtered) {
        const timeStr = r.timestamp ? new Date(r.timestamp).toISOString() : 'unknown';
        const statusBadge =
          r.status === 'success'
            ? colors.success('✓ SUCCESS')
            : r.status === 'denied'
            ? colors.danger('✗ DENIED ')
            : colors.danger('✗ FAILED ');
        const appBadge =
          r.userApproval === 'auto'
            ? colors.muted('AUTO')
            : r.userApproval === 'granted'
            ? colors.success('APPROVED')
            : colors.danger('DENIED');
        console.log(`[${timeStr}] ${statusBadge} | ${colors.highlight(r.toolName.padEnd(18))} | Mode: ${r.activeMode.padEnd(8)} | Approval: ${appBadge}`);
        if (r.arguments && Object.keys(r.arguments).length > 0) {
          console.log(`  Args:   ${colors.muted(JSON.stringify(r.arguments))}`);
        }
        if (r.error) {
          console.log(`  Error:  ${colors.danger(r.error)}`);
        }
      }
      console.log(divider(75) + '\n');
    } catch (err: any) {
      console.error(formatActionableError(err));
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
        console.log(`\n🔄 Default mode switched to: ${formatModeBadge(normalized)}`);
      } else {
        const current = getDefaultMode();
        console.log(`\n🎯 Current default mode: ${formatModeBadge(current)}`);
      }
      const active = getDefaultMode();
      const coreInst = new MaayaCore();
      const config = coreInst.modeRegistry.get(active);

      const lines = [
        `${colors.bold('OPERATING MODE CONFIGURATION')}`,
        divider(56),
        `Active Mode:   ${formatModeBadge(active)}`,
        `Description:   ${config.description}`,
        `Tone / Style:  ${colors.highlight(config.tone)}`,
        `Opposition:    ${config.opposition ? colors.success('ENABLED') : colors.muted('DISABLED')}`,
        `Insight:       ${config.insight ? colors.success('ENABLED') : colors.muted('DISABLED')}`,
        `Tutor Check:   ${config.tutorCheck ? colors.magenta('ENABLED') : colors.muted('DISABLED')}`,
      ];
      console.log('\n' + drawBox(lines, { width: 60, borderColor: colors.cyan }) + '\n');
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

const proactiveCmd = program
  .command('proactive [action] [target]')
  .description('Proactive Intelligence and background monitoring manager (status, on, off, enable, disable, scan, log)')
  .action(async (action, target) => {
    try {
      await handleProactiveCommand(action, target, getPool());
    } catch (err: any) {
      console.error(`\n❌ Proactive error: ${err.message}\n`);
    } finally {
      await closePool();
    }
  });

program.parse(process.argv);

