import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';
import { ProjectRepository } from '@maaya/business';

export class TaskBlockerDetectionRule implements BaseDetectionRule {
  readonly id = 'task_blocker_detection_rule';
  readonly name = 'Task Blocker and Project Stall Monitor';
  readonly category: ProactiveCategory = 'tasks';
  readonly defaultPriority: ProactivePriority = 'medium';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['work'];

  private pool: pg.Pool;
  private projectRepo: ProjectRepository;

  constructor(pool: pg.Pool, projectRepo?: ProjectRepository) {
    this.pool = pool;
    this.projectRepo = projectRepo ?? new ProjectRepository(pool);
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const notifications: NewProactiveNotification[] = [];
    if (context.mode !== 'work') {
      return { triggered: false, notifications: [] };
    }

    const now = context.now ?? new Date();
    const stalledProjectDays = Number(context.thresholds?.stalledProjectDays ?? 14);

    // 1. Detect tasks that are marked 'blocked' but whose blockers are all done
    const readyTasksQuery = `
      SELECT t.id, t.title, t.project_id, t.status, t.blocked_by, t.priority, p.name as project_name
      FROM tasks t
      LEFT JOIN projects p ON p.id = t.project_id
      WHERE t.status = 'blocked'
        AND cardinality(t.blocked_by) > 0
        AND NOT EXISTS (
          SELECT 1 FROM tasks b
          WHERE b.id = ANY(t.blocked_by)
            AND b.status != 'done'
        );
    `;
    const readyRes = await this.pool.query(readyTasksQuery);

    for (const row of readyRes.rows) {
      const projContext = row.project_name ? `in project "${row.project_name}"` : '';
      notifications.push({
        ruleId: this.id,
        category: this.category,
        evidenceType: 'task',
        evidenceId: row.id,
        title: `Task Ready to Resume: ${row.title}`,
        message: `Task "${row.title}" (ID: ${row.id}) ${projContext} was blocked, but all prerequisite tasks have completed. It is now unblocked and ready for execution.`,
        activeMode: context.mode,
        priority: 'high',
      });
    }

    // 2. Detect stalled active projects (no activity for > stalledProjectDays with pending tasks)
    const cutoffDate = new Date(now.getTime() - stalledProjectDays * 24 * 60 * 60 * 1000);
    const stalledProjectsQuery = `
      SELECT p.id, p.name, p.status, p.updated_at,
             COUNT(t.id) as pending_task_count
      FROM projects p
      JOIN tasks t ON t.project_id = p.id AND t.status IN ('todo', 'in_progress', 'blocked')
      WHERE p.status IN ('active', 'in_progress', 'planning')
        AND p.updated_at < $1
      GROUP BY p.id, p.name, p.status, p.updated_at
      ORDER BY p.updated_at ASC;
    `;
    const stalledRes = await this.pool.query(stalledProjectsQuery, [cutoffDate]);

    for (const row of stalledRes.rows) {
      const updatedAt = new Date(row.updated_at);
      const daysIdle = Math.max(
        stalledProjectDays,
        Math.floor((now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60 * 24))
      );

      notifications.push({
        ruleId: this.id,
        category: this.category,
        evidenceType: 'project',
        evidenceId: row.id,
        title: `Stalled Project: ${row.name}`,
        message: `Project "${row.name}" (ID: ${row.id}) has been inactive for ${daysIdle} days with ${row.pending_task_count} pending tasks remaining.`,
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
