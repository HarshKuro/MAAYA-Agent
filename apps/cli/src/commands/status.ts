/**
 * "maaya status" Command Module
 * Displays system status, active mode, provider configuration, and operational metrics.
 */

import type { Pool } from 'pg';
import { colors, glyphs, drawHeader, drawBox, divider, padRight } from '../ui/theme.js';
import { getDefaultMode } from '@maaya/config';
import { ModelProviderRegistry } from '@maaya/models';
import { BusinessMetricsProvider, ProjectRepository, CommitmentRepository, FinanceRepository } from '@maaya/business';
import { StudyCardRepository } from '@maaya/study';
import { InboxRepository } from '@maaya/capture';
import { isProactiveEnabled } from '@maaya/config';
import { ProactiveNotificationRepository } from '@maaya/monitoring';

export interface SystemStatusSnapshot {
  activeMode: string;
  providerName: string;
  providerType: string;
  networkMode: string;
  dbConnected: boolean;
  pgvectorInstalled: boolean;
  proactiveEnabled: boolean;
  pendingProactiveAlerts: number;
  activeProjects: number;
  blockingTasks: number;
  pendingCommitments: number;
  overdueCommitments: number;
  unconfirmedFinancials: number;
  dueStudyCards: number;
  unsortedInbox: number;
}

export async function getSystemStatus(pool: Pool): Promise<SystemStatusSnapshot> {
  const activeMode = getDefaultMode();
  const registry = new ModelProviderRegistry();
  const defaultProvider = registry.getDefault();
  const providerName = defaultProvider.name;
  const providerType = defaultProvider.isLocal ? 'local' : 'cloud';
  const networkMode = process.env.NETWORK_MODE === 'local-only' ? 'local-only' : 'standard';

  let dbConnected = false;
  let pgvectorInstalled = false;
  let activeProjects = 0;
  let blockingTasks = 0;
  let pendingCommitments = 0;
  let overdueCommitments = 0;
  let unconfirmedFinancials = 0;
  let dueStudyCards = 0;
  let unsortedInbox = 0;

  try {
    const testRes = await pool.query('SELECT 1');
    dbConnected = testRes.rows.length > 0;

    const vecRes = await pool.query(
      "SELECT 1 FROM pg_extension WHERE extname = 'vector'"
    );
    pgvectorInstalled = vecRes.rows.length > 0;

    // Business metrics
    const prjRepo = new ProjectRepository(pool);
    const commRepo = new CommitmentRepository(pool);
    const finRepo = new FinanceRepository(pool);
    const metricsProvider = new BusinessMetricsProvider(pool, prjRepo, commRepo, finRepo);

    const m = await metricsProvider.getOperationalMetrics();
    activeProjects = m.activeProjects;
    blockingTasks = m.blockingTasksCount;
    overdueCommitments = m.overdueFollowUps;

    const allComm = await commRepo.listCommitments({ status: 'pending' });
    pendingCommitments = allComm.length;

    const finSummary = await finRepo.getFinancialSummary();
    unconfirmedFinancials = finSummary.unconfirmedCount;

    // Study cards due
    const cardRepo = new StudyCardRepository(pool);
    const due = await cardRepo.getDueCards();
    dueStudyCards = due.length;

    // Inbox unsorted
    const inboxRepo = new InboxRepository(pool);
    const unsorted = await inboxRepo.list({ status: 'unsorted' });
    unsortedInbox = unsorted.length;
  } catch {
    // Database or schema unpopulated
  }

  let proactiveEnabled = isProactiveEnabled();
  let pendingProactiveAlerts = 0;
  if (proactiveEnabled) {
    try {
      const pRepo = new ProactiveNotificationRepository(pool);
      const alerts = await pRepo.getUndeliveredNotifications();
      pendingProactiveAlerts = alerts.length;
    } catch {}
  }

  return {
    activeMode,
    providerName,
    providerType,
    networkMode,
    dbConnected,
    pgvectorInstalled,
    proactiveEnabled,
    pendingProactiveAlerts,
    activeProjects,
    blockingTasks,
    pendingCommitments,
    overdueCommitments,
    unconfirmedFinancials,
    dueStudyCards,
    unsortedInbox,
  };
}

export function formatSystemStatus(status: SystemStatusSnapshot): string {
  const header = drawHeader(status.activeMode, status.dbConnected ? 'ONLINE' : 'DEGRADED');

  const dbGlyph = status.dbConnected && status.pgvectorInstalled ? glyphs.check : glyphs.cross;
  const dbText = status.dbConnected
    ? status.pgvectorInstalled
      ? colors.success('Connected (pgvector active)')
      : colors.warning('Connected (vector extension missing)')
    : colors.danger('Disconnected');

  const providerGlyph = glyphs.bullet;
  const providerText = `${colors.highlight(status.providerName)} ${colors.muted(`(${status.providerType})`)}`;

  const lines = [
    `${colors.bold('SYSTEM STATUS')}`,
    divider(56),
    `Operating Mode:      ${colors.bold(colors.cyan(status.activeMode.toUpperCase()))}`,
    `Model Provider:      ${providerGlyph} ${providerText}`,
    `Network Profile:     ${colors.highlight(status.networkMode)}`,
    `Database:            ${dbGlyph} ${dbText}`,
    `Proactive Intel:     ${status.proactiveEnabled ? colors.success('Active') : colors.muted('Disabled (opt-in)')}${status.pendingProactiveAlerts > 0 ? ` (${colors.warning(status.pendingProactiveAlerts + ' alerts')})` : ''}`,
    '',
    `${colors.bold('OPERATIONAL METRICS')}`,
    divider(56),
    `Active Projects:     ${colors.highlight(String(status.activeProjects))}`,
    `Blocking Tasks:      ${status.blockingTasks > 0 ? colors.warning(String(status.blockingTasks)) : colors.muted('0')}`,
    `Pending Commitments: ${colors.highlight(String(status.pendingCommitments))}`,
    `Overdue Follow-ups:  ${status.overdueCommitments > 0 ? colors.danger(String(status.overdueCommitments)) : colors.muted('0')}`,
    `Unconfirmed Finance: ${status.unconfirmedFinancials > 0 ? colors.warning(String(status.unconfirmedFinancials)) : colors.muted('0')}`,
    `Due Flashcards:      ${status.dueStudyCards > 0 ? colors.warning(String(status.dueStudyCards)) : colors.muted('0')}`,
    `Unsorted Thoughts:   ${status.unsortedInbox > 0 ? colors.info(String(status.unsortedInbox)) : colors.muted('0')}`,
  ];

  return `${header}\n` + drawBox(lines, { width: 60, borderColor: colors.cyan }) + '\n';
}
