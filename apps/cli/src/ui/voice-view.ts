/**
 * @file apps/cli/src/ui/voice-view.ts
 * Visual rendering and status presentation for the MAAYA Voice Terminal Interface.
 */

import type { Mode } from '@maaya/core';
import type { VoiceSessionStatus } from '@maaya/voice';
import { colors, glyphs, formatModeBadge } from './theme.js';

export const WAVEFORM_GLYPHS = [' ', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
export const PULSE_GLYPHS = ['·', '─', '∿', '≈', '≋', '≈', '∿', '─'];

export function renderVoiceWaveform(level: number = 0.5, length: number = 16): string {
  const bars: string[] = [];
  const normalized = Math.max(0, Math.min(1, level));

  for (let i = 0; i < length; i++) {
    // Generate pseudo-waveform variation centered around level
    const offset = Math.sin((i / length) * Math.PI) * normalized;
    const glyphIndex = Math.min(
      WAVEFORM_GLYPHS.length - 1,
      Math.floor(offset * WAVEFORM_GLYPHS.length)
    );
    const glyph = WAVEFORM_GLYPHS[glyphIndex];

    if (glyphIndex >= 5) {
      bars.push(colors.bold(colors.cyan(glyph)));
    } else if (glyphIndex >= 2) {
      bars.push(colors.cyan(glyph));
    } else {
      bars.push(colors.muted(glyph));
    }
  }

  return bars.join('');
}

export function formatVoiceStatusBadge(status: VoiceSessionStatus): string {
  switch (status) {
    case 'listening':
      return colors.bold(colors.red('● LISTENING'));
    case 'transcribing':
      return colors.bold(colors.yellow('◌ TRANSCRIBING'));
    case 'thinking':
      return colors.bold(colors.magenta('⚙ THINKING'));
    case 'speaking':
      return colors.bold(colors.green('🔊 SPEAKING'));
    case 'interrupted':
      return colors.bold(colors.red('✋ INTERRUPTED'));
    case 'paused':
      return colors.muted('⏸ PAUSED');
    case 'idle':
    default:
      return colors.muted('○ IDLE');
  }
}

export interface VoiceStatusBarOptions {
  mode: Mode;
  status: VoiceSessionStatus;
  providerName: string;
  level?: number;
  isInterrupted?: boolean;
}

export function renderVoiceStatusBar(options: VoiceStatusBarOptions): string {
  const badge = formatVoiceStatusBadge(options.status);
  const modeBadge = formatModeBadge(options.mode);
  const waveform =
    options.status === 'speaking' || options.status === 'listening'
      ? `  [${renderVoiceWaveform(options.level ?? 0.6, 12)}]`
      : '';

  const providerTag = colors.muted(`(${options.providerName})`);
  return `${modeBadge}  ${badge}${waveform}  ${providerTag}`;
}

export function renderVoiceKeyboardControls(): string {
  return [
    colors.dim('Voice Controls:'),
    `  ${colors.bold('r [sec]')}  Record from microphone (e.g. "r" or "r 10")`,
    `  ${colors.bold('/voice time <sec>')} Set recording time`,
    `  ${colors.bold('text')}     Type any question or command`,
    `  ${colors.bold('s')}        Stop audio playback`,
    `  ${colors.bold('/brief')}   Spoken daily briefing`,
    `  ${colors.bold('exit')}     Quit voice session`,
  ].join('  |  ');
}
