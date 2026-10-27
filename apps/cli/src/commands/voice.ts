/**
 * @file apps/cli/src/commands/voice.ts
 * Interactive Voice Command Center for MAAYA (Phase 10)
 */

import { MaayaCore, Mode } from '@maaya/core';
import {
  VoiceProviderRegistry,
  VoiceSessionAdapter,
  SessionContinuityManager,
  NativeOsVoiceProvider,
  MockVoiceProvider,
  SarvamVoiceProvider,
  VoiceEvent,
} from '@maaya/voice';
import { colors, glyphs, drawBox, formatModeBadge, divider } from '../ui/theme.js';
import {
  renderVoiceStatusBar,
  renderVoiceWaveform,
  renderVoiceKeyboardControls,
} from '../ui/voice-view.js';
import { InboxRepository } from '@maaya/capture';
import { BusinessContextService } from '@maaya/business';

export interface VoiceCommandOptions {
  session?: string;
  mode?: Mode;
  provider?: string;
  textFallback?: boolean;
  briefing?: boolean;
}

export interface VoiceDependencies {
  core: MaayaCore;
  inboxRepo?: InboxRepository;
  businessService?: BusinessContextService;
}

export async function runVoiceCommand(
  options: VoiceCommandOptions,
  deps: VoiceDependencies
): Promise<void> {
  const selectedMode: Mode = options.mode || 'work';
  const providerName = options.provider || (process.env.SARVAM_API_KEY ? 'sarvam' : 'os');

  // Resolve voice provider with fallback
  let provider = VoiceProviderRegistry.get(providerName);
  if (!provider) {
    if (providerName === 'mock') {
      provider = new MockVoiceProvider();
    } else if (providerName === 'sarvam') {
      provider = new SarvamVoiceProvider();
    } else {
      provider = new NativeOsVoiceProvider();
    }
  }


  // Create voice adapter wired to Core
  const adapter = new VoiceSessionAdapter({
    core: deps.core,
    provider,
    sessionId: options.session,
    initialMode: selectedMode,
    inboxRepository: deps.inboxRepo,
    commitmentRepository: deps.businessService?.commitments,
    briefingDataProvider: deps.businessService
      ? async () => {
          const metrics = await deps.businessService!.getOperationalMetrics(selectedMode);
          const overdues = await deps.businessService!.commitments.getOverdueCommitments();
          const pending = await deps.businessService!.commitments.listCommitments({ status: 'pending', limit: 5 });
          return {
            mode: selectedMode,
            dateStr: new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric' }),
            criticalAlerts: overdues.map((o) => `Overdue commitment: ${o.title}`),
            topCommitments: pending.map((p) => p.title),
            activeProjects: [],
            pendingReceivablesRupees: metrics.totalOutstandingReceivables,
          };
        }
      : undefined,
  });

  const continuity = new SessionContinuityManager(deps.core);
  const sessionSummary = continuity.extractSummary(adapter.getSession());

  printVoiceWelcomeBanner(adapter.getSessionId(), adapter.getMode(), provider.name, sessionSummary.messageCount);

  // Wire event logging
  adapter.onVoiceEvent((event: VoiceEvent) => {
    handleVoiceEventLog(event);
  });

  // If user requested automatic startup briefing
  if (options.briefing) {
    console.log(colors.cyan(`\n${glyphs.sparkle} Generating audio daily briefing...`));
    await adapter.executeSpokenBriefing();
  }

  // If running in text fallback / interactive terminal input mode
  if (options.textFallback !== false) {
    await runInteractiveVoiceLoop(adapter);
  }
}

function printVoiceWelcomeBanner(
  sessionId: string,
  mode: Mode,
  providerName: string,
  historyCount: number
): void {
  const lines = [
    `${glyphs.sparkle} ${colors.bold(colors.magenta('MAAYA VOICE COMMAND CENTER'))} (Phase 10)`,
    divider(56),
    `  ${glyphs.bullet} ${colors.bold('Session:')}  ${colors.cyan(sessionId)} (${historyCount} prior turns)`,
    `  ${glyphs.bullet} ${colors.bold('Mode:')}     ${formatModeBadge(mode)}`,
    `  ${glyphs.bullet} ${colors.bold('Engine:')}   ${colors.yellow(providerName)} (Female Voice Default)`,
    `  ${glyphs.bullet} ${colors.bold('Security:')} Hard confirmation gate enforced for destructive actions`,
    '',
    colors.white('Conversational Voice Commands:'),
    `  ${glyphs.arrow} Spoken Mode:    ${colors.muted('"Switch to study mode"')}`,
    `  ${glyphs.arrow} Voice Capture:  ${colors.muted('"Maaya, note that client requested revision"')}`,
    `  ${glyphs.arrow} Spoken Briefing:${colors.muted('"What should I focus on today?"')}`,
    `  ${glyphs.arrow} Corrections:    ${colors.muted('"Wait, Acme proposal is actually due tomorrow"')}`,
    `  ${glyphs.arrow} Interruption:   ${colors.muted('Type "s" or speak during playback to interrupt')}`,
    `  ${glyphs.arrow} Exit:           ${colors.muted('Type "exit" or Ctrl+C to return to shell')}`,
  ];

  console.log('\n' + drawBox(lines, { width: 62, borderColor: colors.magenta }) + '\n');
}

function handleVoiceEventLog(event: VoiceEvent): void {
  switch (event.type) {
    case 'mode_switched':
      console.log(colors.green(`\n${glyphs.check} [Voice Mode Switched] => ${formatModeBadge(event.payload.toMode)}`));
      break;
    case 'note_captured':
      console.log(colors.cyan(`\n${glyphs.sparkle} [Voice Quick Capture] => Note saved to inbox: "${event.payload.noteText}"`));
      break;
    case 'correction_applied':
      console.log(colors.yellow(`\n${glyphs.gear} [Conversational Correction] => ${event.payload.result.spokenResponse}`));
      break;
    case 'interrupted':
      console.log(colors.red(`\n${glyphs.cross} [Interrupted] Speech playback stopped: "${event.payload?.cutOffSentence || ''}"`));
      break;
    case 'confirmation_required':
      console.log(colors.bold(colors.red(`\n${glyphs.warning} [Security Gate] Spoken confirmation required: ${event.payload?.request?.toolName}`)));
      break;
    case 'confirmation_resolved':
      console.log(colors.green(`\n${glyphs.check} [Security Gate] Confirmation result: ${event.payload.granted ? 'APPROVED' : 'DENIED'}`));
      break;
  }
}

async function runInteractiveVoiceLoop(adapter: VoiceSessionAdapter): Promise<void> {
  const readline = await import('node:readline/promises');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log(colors.dim(`\n${renderVoiceKeyboardControls()}`));

  try {
    while (true) {
      const statusBar = renderVoiceStatusBar({
        mode: adapter.getMode(),
        status: 'idle',
        providerName: 'VoiceEngine',
      });
      const answer = await rl.question(`\n${statusBar}\n${colors.bold('🎤 Voice/Text > ')}`);
      const trimmed = answer.trim();

      if (!trimmed) continue;
      if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
        console.log(colors.muted('\nStopping voice session and returning to shell.\n'));
        break;
      }

      if (trimmed.toLowerCase() === 's' || trimmed.toLowerCase() === 'stop') {
        adapter.stopSpeaking();
        console.log(colors.yellow(`\n${glyphs.cross} [Audio Playback Stopped / Interrupted]`));
        continue;
      }

      if (trimmed.toLowerCase() === '/brief' || trimmed.toLowerCase() === '/briefing') {
        console.log(colors.cyan(`\n${glyphs.sparkle} [Generating Voice Briefing]...`));
        await adapter.executeSpokenBriefing();
        continue;
      }

      // Process utterance through voice adapter
      console.log(colors.dim(`\n[Transcribing/Thinking] ${renderVoiceWaveform(0.8, 14)}`));
      const response = await adapter.handleUtterance(trimmed);
      console.log(`\n${colors.bold(colors.magenta('MAAYA (Spoken):'))} ${response}`);
    }
  } finally {
    rl.close();
  }
}
