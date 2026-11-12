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
  LocalVoiceProvider,
  NativeAudioRecorder,
  calculateWavMetrics,
  SentenceStreamingChunker,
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
  device?: string;
  time?: number | string;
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
  let providerName = options.provider ||
    process.env.VOICE_PROVIDER ||
    (process.env.LOCAL_VOICE === 'true' ? 'local' : (process.env.SARVAM_API_KEY ? 'sarvam' : 'os'));

  providerName = providerName.trim().toLowerCase();
  if (providerName === 'cloud') {
    providerName = 'sarvam';
  } else if (providerName === 'gpu' || providerName === 'kokoro' || providerName === 'whisper') {
    providerName = 'local';
  }

  const defaultDuration = options.time
    ? (typeof options.time === 'string' ? parseInt(options.time, 10) : options.time) || 10
    : 10;

  // Resolve voice provider with fallback
  let provider = VoiceProviderRegistry.get(providerName);
  if (!provider) {
    if (providerName === 'mock') {
      provider = new MockVoiceProvider();
    } else if (providerName === 'sarvam') {
      provider = new SarvamVoiceProvider();
    } else if (providerName === 'local' || providerName === 'kokoro' || providerName === 'whisper') {
      provider = new LocalVoiceProvider();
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

  const recorder = new NativeAudioRecorder(options.device);
  const activeMic = recorder.getActiveDevice() || 'Default System Microphone';

  const continuity = new SessionContinuityManager(deps.core);
  const sessionSummary = continuity.extractSummary(adapter.getSession());

  printVoiceWelcomeBanner(
    adapter.getSessionId(),
    adapter.getMode(),
    provider.name,
    sessionSummary.messageCount,
    activeMic,
    defaultDuration
  );

  // Wire event logging
  adapter.onVoiceEvent((event: VoiceEvent) => {
    handleVoiceEventLog(event);
  });

  // If user requested automatic startup briefing
  if (options.briefing) {
    console.log(colors.cyan(`\n${glyphs.sparkle} Generating audio daily briefing...`));
    await adapter.executeSpokenBriefing();
    await adapter.waitForPlayback();
  }

  // If running in text fallback / interactive terminal input mode
  if (options.textFallback !== false) {
    await runInteractiveVoiceLoop(adapter, recorder, defaultDuration);
  }
}

function printVoiceWelcomeBanner(
  sessionId: string,
  mode: Mode,
  providerName: string,
  historyCount: number,
  activeMic: string,
  defaultDuration: number
): void {
  const lines = [
    `${glyphs.sparkle} ${colors.bold(colors.magenta('MAAYA VOICE COMMAND CENTER'))} (Phase 10)`,
    divider(56),
    `  ${glyphs.bullet} ${colors.bold('Session:')}    ${colors.cyan(sessionId)} (${historyCount} prior turns)`,
    `  ${glyphs.bullet} ${colors.bold('Mode:')}       ${formatModeBadge(mode)}`,
    `  ${glyphs.bullet} ${colors.bold('Engine:')}     ${colors.yellow(providerName)} (Female Voice Default)`,
    `  ${glyphs.bullet} ${colors.bold('Microphone:')} ${colors.green(activeMic)}`,
    `  ${glyphs.bullet} ${colors.bold('Record Time:')}${colors.cyan(` ${defaultDuration}s (default)`)}`,
    `  ${glyphs.bullet} ${colors.bold('Security:')}   Hard confirmation gate enforced for destructive actions`,
    '',
    colors.white('Voice & Conversational Controls:'),
    `  ${glyphs.arrow} Voice Input:    ${colors.muted(`Type "r" (records ${defaultDuration}s) or "r <sec>"`)}`,
    `  ${glyphs.arrow} Set Record Time:${colors.muted('Type "/voice time <sec>" to change duration')}`,
    `  ${glyphs.arrow} Voice Output:   ${colors.muted('Spoken aloud via TTS through system speakers')}`,
    `  ${glyphs.arrow} Microphones:    ${colors.muted('Type "/devices" or "/device <name>" to switch mic')}`,
    `  ${glyphs.arrow} Spoken Mode:    ${colors.muted('"Switch to study mode"')}`,
    `  ${glyphs.arrow} Voice Capture:  ${colors.muted('"Maaya, note that client requested revision"')}`,
    `  ${glyphs.arrow} Spoken Briefing:${colors.muted('"What should I focus on today?" (or /brief)')}`,
    `  ${glyphs.arrow} Interruption:   ${colors.muted('Type "s" to stop active audio playback')}`,
    `  ${glyphs.arrow} Exit:           ${colors.muted('Type "exit" to return to terminal')}`,
  ];

  console.log('\n' + drawBox(lines, { width: 66, borderColor: colors.magenta }) + '\n');
}

function handleVoiceEventLog(event: VoiceEvent): void {
  switch (event.type) {
    case 'transcription_partial':
      console.log(colors.dim(`\n${glyphs.sparkle} [Transcribing audio buffer]...`));
      break;
    case 'transcription_final':
      if (event.payload?.transcript) {
        console.log(colors.bold(colors.cyan(`\n🗣️  Recognized speech: "${event.payload.transcript}"`)));
      } else {
        console.log(colors.yellow(`\n${glyphs.warning}  [No speech detected in audio recording]`));
      }
      break;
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

async function runInteractiveVoiceLoop(
  adapter: VoiceSessionAdapter,
  recorder: NativeAudioRecorder,
  initialDuration: number = 10
): Promise<void> {
  let defaultDuration = initialDuration;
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
        status: adapter.getPlayback().getIsPlaying() ? 'speaking' : 'idle',
        providerName: 'VoiceEngine',
      });
      const answer = await rl.question(`\n${statusBar}\n${colors.bold(`🎤 Voice/Text [r to speak (${defaultDuration}s), or type query] > `)}`);
      const trimmed = answer.trim();

      if (!trimmed) {
        console.log(colors.dim('Tip: Type "r" and press Enter to record your voice from the microphone, or type a query.'));
        continue;
      }

      if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
        adapter.stopSpeaking();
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
        await adapter.waitForPlayback();
        continue;
      }

      if (trimmed.toLowerCase() === '/test' || trimmed.toLowerCase() === '/sound') {
        console.log(colors.cyan(`\n${glyphs.sparkle} [Playing Audio Speaker / Headphone Test]...`));
        await adapter.speakDirectly("This is a voice test from MAAYA. If you can hear this audio clearly, your speaker output is working properly.");
        await adapter.waitForPlayback();
        console.log(colors.green(`\n${glyphs.check} [Audio Test Complete]\n`));
        continue;
      }

      if (trimmed.toLowerCase() === '/devices') {
        const devices = recorder.listDevices();
        const active = recorder.getActiveDevice();
        if (devices.length === 0) {
          console.log(colors.yellow('\nNo audio devices detected via DirectShow / FFmpeg. Using default microphone.'));
        } else {
          console.log(colors.bold(colors.cyan('\n🎙️  Available Audio Input Devices:')));
          devices.forEach((dev, idx) => {
            const isActive = dev === active;
            const bullet = isActive ? colors.green('●') : colors.dim('○');
            const label = isActive ? colors.bold(colors.green(`${dev} (Active)`)) : dev;
            console.log(`  ${bullet} [${idx + 1}] ${label}`);
          });
          console.log(colors.dim('\nType "/device <number or name>" to switch active microphone.\n'));
        }
        continue;
      }

      if (trimmed.toLowerCase().startsWith('/device ')) {
        const query = trimmed.slice(8).trim();
        const devices = recorder.listDevices();
        const idx = parseInt(query, 10);
        let chosen: string | undefined;

        if (!isNaN(idx) && idx >= 1 && idx <= devices.length) {
          chosen = devices[idx - 1];
        } else {
          chosen = devices.find((d) => d.toLowerCase().includes(query.toLowerCase()));
        }

        if (chosen) {
          recorder.setDevice(chosen);
          console.log(colors.green(`\n${glyphs.check} Switched active microphone to: "${chosen}"\n`));
        } else {
          console.log(colors.yellow(`\n⚠️  Could not find audio device matching "${query}". Type "/devices" to view available inputs.\n`));
        }
        continue;
      }

      if (trimmed.toLowerCase().startsWith('/mode ')) {
        const newMode = trimmed.slice(6).trim();
        const res = await adapter.handleUtterance(`Switch to ${newMode} mode`);
        console.log(`\n${colors.bold(colors.magenta('MAAYA (Spoken):'))} ${SentenceStreamingChunker.cleanForSpeech(res)}`);
        await adapter.waitForPlayback();
        continue;
      }

      // Configure default recording time: /voice time <sec>, /time <sec>, or /duration <sec>
      const timeMatch = trimmed.match(/^(?:\/voice\s+time|\/time|\/duration)(?:\s+(\d+))?$/i);
      if (timeMatch) {
        if (timeMatch[1]) {
          const parsed = parseInt(timeMatch[1], 10);
          if (parsed >= 1 && parsed <= 120) {
            defaultDuration = parsed;
            console.log(colors.green(`\n${glyphs.check} Default recording duration set to ${colors.bold(`${defaultDuration} seconds`)}.\n`));
          } else {
            console.log(colors.yellow(`\n⚠️  Please specify a duration between 1 and 120 seconds (e.g. "/voice time 10").\n`));
          }
        } else {
          console.log(colors.cyan(`\n⏱️  Current default recording duration: ${colors.bold(`${defaultDuration} seconds`)}.`));
          console.log(colors.dim(`   Type "/voice time <seconds>" to change (e.g. "/voice time 15").\n`));
        }
        continue;
      }

      // Voice recording command: 'r', 'rec', 'record', or with seconds like 'r 7'
      const recMatch = trimmed.match(/^(?:r|rec|record)(?:\s+(\d+))?$/i);
      if (recMatch) {
        const durationSec = recMatch[1] ? parseInt(recMatch[1], 10) : defaultDuration;
        const currentMic = recorder.getActiveDevice() || 'Default Microphone';
        console.log(colors.bold(colors.red(`\n🎙️  [RECORDING] Microphone: "${currentMic}" active for ${durationSec} seconds... Speak now!`)));
        try {
          const wavBuffer = await recorder.recordDuration(durationSec);
          if (!wavBuffer || wavBuffer.length === 0) {
            console.log(colors.yellow('\n⚠️  No audio captured from microphone. Please try again.'));
            continue;
          }

          const metrics = calculateWavMetrics(wavBuffer);
          if (metrics.isSilent) {
            console.log(colors.yellow(`\n⚠️  [Silence Detected] Microphone input level is near zero (Peak: ${metrics.peakPercent.toFixed(1)}%, RMS: ${metrics.rms.toFixed(1)}).`));
            console.log(colors.dim(`    Active mic: "${currentMic}".`));
            console.log(colors.dim(`    • To use laptop mic: type "/device Array"`));
            console.log(colors.dim(`    • To use CMF Buds 2: type "/device Buds"`));
            console.log(colors.dim(`    • Type "/devices" to list all available inputs.`));
          } else {
            console.log(colors.dim(`    [Audio Signal Level: ${metrics.peakPercent.toFixed(0)}% Peak, RMS ${metrics.rms.toFixed(0)}]`));
          }

          console.log(colors.cyan(`⏱️  [RECORDING COMPLETE] Transcribing speech...`));
          const response = await adapter.processAudio(wavBuffer);
          if (!response || !response.trim()) {
            console.log(colors.yellow(`\n⚠️  No speech recognized from microphone. Please ensure your microphone is unmuted and speak clearly, or type your query.`));
          } else {
            const cleanDisplay = SentenceStreamingChunker.cleanForSpeech(response);
            console.log(`\n${colors.bold(colors.magenta('MAAYA (Spoken):'))} ${cleanDisplay}`);
            await adapter.waitForPlayback();
            await adapter.deliverQueuedAlerts();
          }
        } catch (recErr: any) {
          console.error(colors.red(`\n❌ Microphone recording error: ${recErr.message}`));
        }
        continue;
      }

      // Process typed utterance through voice adapter
      console.log(colors.dim(`\n[Thinking] ${renderVoiceWaveform(0.8, 14)}`));
      const response = await adapter.handleUtterance(trimmed);
      const cleanDisplay = SentenceStreamingChunker.cleanForSpeech(response);
      console.log(`\n${colors.bold(colors.magenta('MAAYA (Spoken):'))} ${cleanDisplay}`);
      await adapter.waitForPlayback();
      await adapter.deliverQueuedAlerts();
    }
  } finally {
    rl.close();
  }
}
