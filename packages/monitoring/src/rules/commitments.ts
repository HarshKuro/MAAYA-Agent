import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';
import { CommitmentRepository } from '@maaya/business';

export class CommitmentDetectionRule implements BaseDetectionRule {
  readonly id = 'commitment_deadline_rule';
  readonly name = 'Commitment and Deadline Monitor';
  readonly category: ProactiveCategory = 'commitments';
  readonly defaultPriority: ProactivePriority = 'high';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['work'];

  private pool: pg.Pool;
  private commitmentRepo: CommitmentRepository;

  constructor(pool: pg.Pool, commitmentRepo?: CommitmentRepository) {
    this.pool = pool;
    this.commitmentRepo = commitmentRepo ?? new CommitmentRepository(pool);
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const now = context.now ?? new Date();
    const warningHours = Number(context.thresholds?.warningHours ?? 24);
    const notifications: NewProactiveNotification[] = [];

    // 1. Check Overdue Commitments
    const overdueList = await this.commitmentRepo.getOverdueCommitments(now);

    for (const c of overdueList) {
      const msDiff = now.getTime() - c.dueAt.getTime();
      const daysOverdue = Math.max(1, Math.floor(msDiff / (1000 * 60 * 60 * 24)));
      const hoursOverdue = Math.floor(msDiff / (1000 * 60 * 60));

      const priority: ProactivePriority = daysOverdue >= 3 ? 'urgent' : 'high';
      const targetParty = c.person ? `with ${c.person}` : 'pending action';

      const overdueText =
        daysOverdue >= 1
          ? `${daysOverdue} day${daysOverdue > 1 ? 's' : ''}`
          : `${hoursOverdue} hour${hoursOverdue > 1 ? 's' : ''}`;

      notifications.push({
        ruleId: this.id,
        category: this.category,
        evidenceType: 'commitment',
        evidenceId: c.id,
        title: `Overdue Commitment: ${c.title}`,
        message: `Commitment "${c.title}" (ID: ${c.id}) ${targetParty} was due on ${c.dueAt.toISOString().slice(0, 10)} and is currently ${overdueText} overdue.`,
        activeMode: context.mode,
        priority,
      });
    }

    // 2. Check Approaching Deadlines (< warningHours)
    const upcomingSql = `
      SELECT id, client_id, project_id, title, action, person, due_at, status, reminder_at, created_at, updated_at
      FROM commitments
      WHERE status = 'pending'
        AND due_at > $1
        AND due_at <= $1 + ($2 || ' hours')::interval
      ORDER BY due_at ASC;
    `;
    const upcomingRes = await this.pool.query(upcomingSql, [now, warningHours]);

    for (const row of upcomingRes.rows) {
      const dueAt = new Date(row.due_at);
      const hoursLeft = Math.max(1, Math.round((dueAt.getTime() - now.getTime()) / (1000 * 60 * 60)));
      const targetParty = row.person ? `with ${row.person}` : 'pending action';

      notifications.push({
        ruleId: this.id,
        category: this.category,
        evidenceType: 'commitment',
        evidenceId: row.id,
        title: `Approaching Deadline: ${row.title}`,
        message: `Commitment "${row.title}" (ID: ${row.id}) ${targetParty} is due in ${hoursLeft} hour${hoursLeft > 1 ? 's' : ''} at ${dueAt.toISOString().slice(11, 16)} UTC.`,
        activeMode: context.mode,
        priority: 'medium',
      });
    }

    return {
      triggered: notifications.length > 0,
      notifications,
    };
  }
}

