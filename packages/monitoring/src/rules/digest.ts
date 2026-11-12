import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';
import { getProactiveConfig } from '@maaya/config';

export class WeeklyDigestRule implements BaseDetectionRule {
  readonly id = 'weekly_digest_rule';
  readonly name = 'Weekly Memory Digest Scheduler';
  readonly category: ProactiveCategory = 'weekly_digest';
  readonly defaultPriority: ProactivePriority = 'medium';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['work'];

  private pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const notifications: NewProactiveNotification[] = [];

    // 1. Strict Opt-in requirement: weekly digest must be explicitly enabled
    const config = getProactiveConfig();
    const digestConfig = config.weeklyDigest;
    const categoryConfig = config.categories.weekly_digest;

    if (!digestConfig?.enabled && !categoryConfig?.enabled) {
      return { triggered: false, notifications: [] };
    }

    const now = context.now ?? new Date();

    // 2. Day of week check (0 = Sunday, 1 = Monday, etc.)
    const targetDay = digestConfig?.dayOfWeek ?? 0;
    const currentDay = now.getDay();

    if (currentDay !== targetDay) {
      return { triggered: false, notifications: [] };
    }

    // 3. Compute deterministic weekly cohort identifier (e.g. week 2026-W43)
    const year = now.getFullYear();
    const weekNumber = this.getWeekNumber(now);
    const weekId = `week_${year}_w${weekNumber}`;

    notifications.push({
      ruleId: this.id,
      category: this.category,
      evidenceType: 'digest',
      evidenceId: weekId,
      title: 'Weekly Memory Review Ready',
      message: 'Your weekly memory digest is ready for audit. Run "maaya review week" to verify recent conversational facts and maintain long-term memory continuity.',
      activeMode: context.mode,
      priority: 'medium',
    });

    return {
      triggered: true,
      notifications,
    };
  }

  private getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  }
}

