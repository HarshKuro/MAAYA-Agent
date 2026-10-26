/**
 * Future Phase Command Stubs (Build Kit v2 Requirement)
 * Provides clear, informative placeholder messages for features arriving in
 * Phase 10 (Voice), Phase 12 (Backup, Restore, Export, Costs), and Phase 14 (Setup).
 */

import { colors, glyphs, drawBox, divider } from '../ui/theme.js';

export interface StubConfig {
  command: string;
  targetPhase: string;
  phaseName: string;
  summary: string;
  features: string[];
}

export function formatStubMessage(config: StubConfig): string {
  const lines = [
    `${glyphs.gear}  ${colors.bold(colors.cyan(config.command.toUpperCase()))} — ${colors.highlight(config.phaseName)}`,
    divider(56),
    colors.yellow(`[Status: Scheduled for ${config.targetPhase}]`),
    '',
    colors.white(config.summary),
    '',
    colors.bold('Upcoming Capabilities:'),
    ...config.features.map((f) => `  ${glyphs.arrow} ${colors.muted(f)}`),
    '',
    colors.dim(`This command is pre-registered in Build Kit v2 and will become active when ${config.targetPhase} lands.`),
  ];

  return '\n' + drawBox(lines, { width: 60, borderColor: colors.cyan }) + '\n';
}

export const stubs = {
  voice: {
    command: 'maaya voice',
    targetPhase: 'Phase 10',
    phaseName: 'Voice Operating Companion',
    summary: 'Low-latency, hands-free conversational voice companion with bidirectional streaming.',
    features: [
      'Speech-to-Text (STT) via local Whisper and fast cloud streaming',
      'Text-to-Speech (TTS) natural voice playback with speech pause handling',
      'Hands-free voice capture into the Phase 8 quick-capture inbox',
      'Spoken mode switching and auditory confirmation gates for destructive actions',
    ],
  },
  setup: {
    command: 'maaya setup',
    targetPhase: 'Phase 14',
    phaseName: 'Interactive Onboarding Wizard',
    summary: 'First-run guided setup wizard to configure database, model providers, and vault paths.',
    features: [
      'Automated Docker PostgreSQL detection and credential validation',
      'Model provider selection and API key validation (Ollama, Groq, OpenRouter)',
      'Obsidian vault directory selection and one-way export path confirmation',
      'Diagnostic preflight verification of audio devices and network profiles',
    ],
  },
  backup: {
    command: 'maaya backup',
    targetPhase: 'Phase 12',
    phaseName: 'Snapshot Backup & State Archive',
    summary: 'Encrypted, point-in-time full database and configuration state archives.',
    features: [
      'Zero-downtime pg_dump snapshot archive of all memory and business tables',
      'SHA-256 integrity checksumming and optional AES-256 encryption',
      'Automated retention policy management with prune controls',
    ],
  },
  restore: {
    command: 'maaya restore',
    targetPhase: 'Phase 12',
    phaseName: 'Disaster Recovery & State Restore',
    summary: 'Safe, verified restoration of MAAYA memory and business state from snapshot backups.',
    features: [
      'Pre-restore migration compatibility check',
      'Atomic rollback if restore fails or encounters checksum mismatch',
      'Cross-machine state migration and environment recreation',
    ],
  },
  export: {
    command: 'maaya export',
    targetPhase: 'Phase 12',
    phaseName: 'Data Self-Sovereignty Exporter',
    summary: 'Export complete persistent memories, business entities, and logs in portable open formats.',
    features: [
      'Full JSON and CSV exports of persistent memory, clients, projects, and commitments',
      'Domain-isolated exports with selective mode filters',
      'Human-readable Markdown summaries for archiving',
    ],
  },
  costs: {
    command: 'maaya costs',
    targetPhase: 'Phase 12',
    phaseName: 'Token & Cost Analytics Dashboard',
    summary: 'Historical and aggregate token usage, provider latency metrics, and financial cost tracking.',
    features: [
      'Aggregate token consumption broken down by prompt, completion, and embedding',
      'Per-provider financial cost ledger according to custom pricing tables',
      'Monthly budget thresholds and spike alerts',
    ],
  },
};
