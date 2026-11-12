/**
 * Prioritized "maaya today" Briefing Engine
 * Synthesizes business entities (Phase 6), agent reasoning (Phase 5),
 * study retention (Phase 8), and memory into a prioritized daily command-center briefing.
 */

import type { Pool } from 'pg';
import { colors, glyphs, drawHeader, divider, padRight } from '../ui/theme.js';
import { BusinessContextService } from '@maaya/business';
import { StudyCardRepository, StudySubjectRepository, StudyProgressTracker } from '@maaya/study';
import { InboxRepository } from '@maaya/capture';
import { isProactiveEnabled } from '@maaya/config';
import { ProactiveNotificationRepository } from '@maaya/monitoring';

export interface TodayItem {
  glyph: string;
  title: string;
  detail?: string;
  badge: string;
  badgeColor?: (s: string) => string;
  priorityScore: number;
}

export interface TodayBriefingData {
  mode: string;
  items: TodayItem[];
  focusRecommendation: string;
}

export async function generateTodayBriefing(
  pool: Pool,
  mode: string
): Promise<TodayBriefingData> {
  const normMode = mode.toLowerCase();

  // 1. WORK MODE BRIEFING
  if (normMode === 'work') {
    const businessService = new BusinessContextService(pool);
    const inboxRepo = new InboxRepository(pool);
    const items: TodayItem[] = [];

    try {
      // (a0) Proactive Alerts (Phase 11)
      if (isProactiveEnabled()) {
        try {
          const proactiveRepo = new ProactiveNotificationRepository(pool);
          const pendingAlerts = await proactiveRepo.getUndeliveredNotifications(normMode as any);
          for (const alert of pendingAlerts) {
            items.push({
              glyph: glyphs.warning,
              title: alert.title,
              detail: alert.message,
              badge: alert.priority === 'urgent' ? 'URGENT' : 'PROACTIVE',
              badgeColor: alert.priority === 'urgent' ? colors.danger : colors.warning,
              priorityScore: alert.priority === 'urgent' ? 150 : 110,
            });
          }
        } catch {}
      }

      // (a) Overdue receivables (Highest priority)
      const overdueReceivables = await businessService.finance.getOverdueReceivables();
      for (const rec of overdueReceivables) {
        let clientLabel = rec.title;
        if (rec.clientId) {
          const cl = await businessService.clients.getClient(rec.clientId);
          if (cl) clientLabel = `${cl.name} payment`;
        }

        items.push({
          glyph: glyphs.overdue,
          title: clientLabel,
          detail: `₹${Number(rec.amount).toLocaleString('en-IN')}`,
          badge: 'OVERDUE',
          badgeColor: colors.danger,
          priorityScore: 100 + Number(rec.amount) / 1000,
        });
      }

      // (b) Active blocking tasks
      const blockingTasks = await businessService.projects.getBlockingTasks();
      for (const t of blockingTasks) {
        let projName: string | undefined;
        if (t.projectId) {
          const prj = await businessService.projects.getProject(t.projectId);
          if (prj) projName = prj.name;
        }

        items.push({
          glyph: glyphs.blocking,
          title: t.title,
          detail: projName,
          badge: 'BLOCKING',
          badgeColor: colors.warning,
          priorityScore: 90,
        });
      }

      // (c) Due today or overdue commitments
      const commitments = await businessService.commitments.listCommitments();
      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);

      for (const c of commitments) {
        if (c.status === 'pending' || c.status === 'missed') {
          const isOverdue = c.dueAt && new Date(c.dueAt) < now;
          const isDueToday = c.dueAt && new Date(c.dueAt).toISOString().slice(0, 10) === todayStr;

          if (isOverdue) {
            items.push({
              glyph: glyphs.overdue,
              title: c.title,
              badge: 'OVERDUE',
              badgeColor: colors.danger,
              priorityScore: 85,
            });
          } else if (isDueToday) {
            const timeStr = c.dueAt
              ? new Date(c.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'TODAY';
            items.push({
              glyph: glyphs.arrow,
              title: c.title,
              badge: timeStr === '00:00' ? 'DUE TODAY' : timeStr,
              badgeColor: colors.cyan,
              priorityScore: 70,
            });
          }
        }
      }

      // (d) Pending inbox items
      const unsorted = await inboxRepo.list({ status: 'unsorted' });
      if (unsorted.length > 0) {
        items.push({
          glyph: glyphs.info,
          title: `Capture inbox has ${unsorted.length} unsorted thought${unsorted.length > 1 ? 's' : ''}`,
          badge: 'TRIAGE',
          badgeColor: colors.info,
          priorityScore: 40,
        });
      }
    } catch {
      // In case business tables are unpopulated
    }

    // Sort by priorityScore descending
    items.sort((a, b) => b.priorityScore - a.priorityScore);

    // Synthesize MAAYA's focus recommendation
    let focusRecommendation = 'All critical client streams clear. Focus on strategic development.';
    if (items.some((i) => i.badge === 'OVERDUE')) {
      focusRecommendation = 'Resolve overdue receivables and missed client follow-ups before starting new work.';
    } else if (items.some((i) => i.badge === 'BLOCKING')) {
      focusRecommendation = 'Unblock pending dependencies on active projects to free up delivery.';
    } else if (items.some((i) => i.badge === 'DUE TODAY')) {
      focusRecommendation = 'Complete time-sensitive client commitments due today.';
    }

    return {
      mode: 'work',
      items,
      focusRecommendation,
    };
  }

  // 2. STUDY MODE BRIEFING
  if (normMode === 'study') {
    const cardRepo = new StudyCardRepository(pool);
    const subjectRepo = new StudySubjectRepository(pool);
    const progressTracker = new StudyProgressTracker(pool, subjectRepo);
    const items: TodayItem[] = [];

    try {
      if (isProactiveEnabled()) {
        try {
          const proactiveRepo = new ProactiveNotificationRepository(pool);
          const pendingAlerts = await proactiveRepo.getUndeliveredNotifications('study');
          for (const alert of pendingAlerts) {
            items.push({
              glyph: glyphs.warning,
              title: alert.title,
              detail: alert.message,
              badge: 'PROACTIVE',
              badgeColor: colors.warning,
              priorityScore: 100,
            });
          }
        } catch {}
      }

      const dueCards = await cardRepo.getDueCards();
      if (dueCards.length > 0) {
        items.push({
          glyph: glyphs.overdue,
          title: `Flashcards due for review`,
          detail: `${dueCards.length} card${dueCards.length > 1 ? 's' : ''}`,
          badge: 'DUE TODAY',
          badgeColor: colors.danger,
          priorityScore: 90,
        });
      }

      const progress = await progressTracker.getAllProgress();
      for (const p of progress) {
        if (p.dueCards > 0) {
          items.push({
            glyph: glyphs.arrow,
            title: p.subject.name,
            detail: `${p.dueCards} due`,
            badge: `${p.retentionRate}% RETENTION`,
            badgeColor: colors.warning,
            priorityScore: 70,
          });
        } else {
          items.push({
            glyph: glyphs.check,
            title: p.subject.name,
            detail: 'All caught up',
            badge: `${p.retentionRate}% RETENTION`,
            badgeColor: colors.success,
            priorityScore: 30,
          });
        }
      }
    } catch {
      // initial study state
    }

    return {
      mode: 'study',
      items,
      focusRecommendation: items.some((i) => i.badge === 'DUE TODAY')
        ? 'Review spaced-repetition flashcards to maintain retention memory curve.'
        : 'Explore a new technical concept or run a quiz session.',
    };
  }

  // 3. PERSONAL MODE BRIEFING
  // Personal mode strictly isolates from business entities (clients, receivables, etc.)
  const inboxRepo = new InboxRepository(pool);
  const items: TodayItem[] = [];

  try {
    const allUnprocessed = await inboxRepo.list({ status: 'unsorted' });
    const personalInbox = allUnprocessed.filter((n) => n.activeMode === 'personal');
    if (personalInbox.length > 0) {
      items.push({
        glyph: glyphs.info,
        title: `${personalInbox.length} personal reflection${personalInbox.length > 1 ? 's' : ''} captured`,
        badge: 'PERSONAL',
        badgeColor: colors.info,
        priorityScore: 50,
      });
    }

    items.push({
      glyph: glyphs.arrow,
      title: 'Personal headspace & reflection',
      badge: 'OPEN',
      badgeColor: colors.green,
      priorityScore: 20,
    });
  } catch {
    // initial state
  }

  return {
    mode: 'personal',
    items,
    focusRecommendation: 'Take time to recharge and focus on personal wellbeing.',
  };
}

/**
 * Formats the today briefing according to Phase 9 Visual Direction
 */
export function formatTodayBriefing(briefing: TodayBriefingData): string {
  const header = drawHeader(briefing.mode, 'ONLINE');

  const titleText =
    briefing.mode === 'work'
      ? 'TODAY'
      : briefing.mode === 'study'
      ? "TODAY'S STUDY PLAN"
      : 'PERSONAL BRIEFING';

  const sectionHeader = `\n  ${colors.bold(titleText)}\n`;

  let contentRows = '';
  if (briefing.items.length === 0) {
    contentRows = `  ${colors.muted('No pending items. Clean slate for today.')}\n`;
  } else {
    contentRows = briefing.items
      .map((item) => {
        const glyphPart = item.glyph;
        const titlePart = padRight(colors.highlight(item.title), 30);
        const detailPart = padRight(colors.muted(item.detail || ''), 14);
        const badgeColor = item.badgeColor || colors.muted;
        const badgePart = badgeColor(item.badge);

        return `  ${glyphPart} ${titlePart} ${detailPart} ${badgePart}`;
      })
      .join('\n') + '\n';
  }

  const footDivider = `\n${divider(60)}\n`;
  const promptLine = `\n  ${colors.cyan('>')} ${colors.bold('What should I focus on?')}\n  ${colors.dim(briefing.focusRecommendation)}\n`;

  return `${header}${sectionHeader}\n${contentRows}${footDivider}${promptLine}`;
}
