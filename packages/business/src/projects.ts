import { Pool } from 'pg';
import { randomUUID } from 'crypto';
import {
  Project,
  ProjectStatus,
  Milestone,
  MilestoneStatus,
  Task,
  TaskStatus,
  TaskPriority,
} from './types.js';
import { StatusHistoryLogger } from './history.js';

export interface CreateProjectInput {
  id?: string;
  clientId?: string;
  name: string;
  overview?: string;
  status?: ProjectStatus;
  deadline?: Date;
  budget?: number;
}

export interface CreateMilestoneInput {
  id?: string;
  projectId: string;
  title: string;
  status?: MilestoneStatus;
  dueDate?: Date;
  orderIndex?: number;
}

export interface CreateTaskInput {
  id?: string;
  projectId?: string;
  milestoneId?: string;
  title: string;
  status?: TaskStatus;
  dueDate?: Date;
  blockedBy?: string[];
  priority?: TaskPriority;
}

export class ProjectRepository {
  private historyLogger: StatusHistoryLogger;

  constructor(
    private readonly pool: Pool,
    historyLogger?: StatusHistoryLogger
  ) {
    this.historyLogger = historyLogger || new StatusHistoryLogger(pool);
  }

  // --- Project Methods ---

  async createProject(input: CreateProjectInput): Promise<Project> {
    const id = input.id || `proj_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'planning';

    const query = `
      INSERT INTO projects (id, client_id, domain, name, overview, status, deadline, budget, created_at, updated_at)
      VALUES ($1, $2, 'work', $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING id, client_id, name, overview, status, deadline, budget, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.clientId || null,
      input.name.trim(),
      input.overview?.trim() || null,
      status,
      input.deadline || null,
      input.budget ?? null,
    ]);

    const project = this.mapProjectRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: project.id,
      entityType: 'project',
      newStatus: project.status,
      reason: 'Project created',
    });

    return project;
  }

  async getProject(id: string): Promise<Project | null> {
    const query = `
      SELECT id, client_id, name, overview, status, deadline, budget, created_at, updated_at
      FROM projects
      WHERE id = $1 AND domain = 'work'
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapProjectRow(res.rows[0]);
  }

  async findProjectByName(name: string): Promise<Project | null> {
    const cleanName = name.trim();
    const query = `
      SELECT id, client_id, name, overview, status, deadline, budget, created_at, updated_at
      FROM projects
      WHERE domain = 'work' AND (
        LOWER(name) = LOWER($1) OR
        LOWER(name) LIKE LOWER($2)
      )
      ORDER BY 
        CASE WHEN LOWER(name) = LOWER($1) THEN 1 ELSE 2 END,
        created_at DESC
      LIMIT 1
    `;
    const res = await this.pool.query(query, [cleanName, `%${cleanName}%`]);
    if (res.rows.length === 0) return null;
    return this.mapProjectRow(res.rows[0]);
  }

  async listProjects(options?: { status?: ProjectStatus; clientId?: string; limit?: number }): Promise<Project[]> {
    let query = `
      SELECT id, client_id, name, overview, status, deadline, budget, created_at, updated_at
      FROM projects
      WHERE domain = 'work'
    `;
    const params: unknown[] = [];

    if (options?.status) {
      params.push(options.status);
      query += ` AND status = $${params.length}`;
    }

    if (options?.clientId) {
      params.push(options.clientId);
      query += ` AND client_id = $${params.length}`;
    }

    query += ` ORDER BY created_at DESC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapProjectRow(row));
  }

  async updateProjectStatus(
    id: string,
    newStatus: ProjectStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Project | null> {
    const existing = await this.getProject(id);
    if (!existing) return null;

    if (existing.status === newStatus) return existing;

    const query = `
      UPDATE projects
      SET status = $1, updated_at = NOW()
      WHERE id = $2 AND domain = 'work'
      RETURNING id, client_id, name, overview, status, deadline, budget, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapProjectRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'project',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    return updated;
  }

  // --- Milestone Methods ---

  async createMilestone(input: CreateMilestoneInput): Promise<Milestone> {
    const id = input.id || `ms_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const status = input.status || 'pending';
    const orderIndex = input.orderIndex ?? 0;

    const query = `
      INSERT INTO milestones (id, project_id, title, status, due_date, order_index, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW())
      RETURNING id, project_id, title, status, due_date, order_index, created_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.projectId,
      input.title.trim(),
      status,
      input.dueDate || null,
      orderIndex,
    ]);

    const milestone = this.mapMilestoneRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: milestone.id,
      entityType: 'milestone',
      newStatus: milestone.status,
      reason: 'Milestone created',
    });

    return milestone;
  }

  async listMilestones(projectId: string): Promise<Milestone[]> {
    const query = `
      SELECT id, project_id, title, status, due_date, order_index, created_at
      FROM milestones
      WHERE project_id = $1
      ORDER BY order_index ASC, created_at ASC
    `;
    const res = await this.pool.query(query, [projectId]);
    return res.rows.map((row) => this.mapMilestoneRow(row));
  }

  // --- Task & Dependency Graph Methods ---

  async createTask(input: CreateTaskInput): Promise<Task> {
    const id = input.id || `task_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    let status = input.status || 'todo';
    const priority = input.priority || 'medium';
    const blockedBy = input.blockedBy || [];

    // If blockedBy is provided and not empty, check if dependencies are pending
    if (blockedBy.length > 0 && status === 'todo') {
      const isBlocked = await this.checkIfBlocked(blockedBy);
      if (isBlocked) {
        status = 'blocked';
      }
    }

    const query = `
      INSERT INTO tasks (id, project_id, milestone_id, title, status, due_date, blocked_by, priority, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
      RETURNING id, project_id, milestone_id, title, status, due_date, blocked_by, priority, created_at, updated_at
    `;

    const res = await this.pool.query(query, [
      id,
      input.projectId || null,
      input.milestoneId || null,
      input.title.trim(),
      status,
      input.dueDate || null,
      blockedBy,
      priority,
    ]);

    const task = this.mapTaskRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: task.id,
      entityType: 'task',
      newStatus: task.status,
      reason: 'Task created',
    });

    return task;
  }

  async getTask(id: string): Promise<Task | null> {
    const query = `
      SELECT id, project_id, milestone_id, title, status, due_date, blocked_by, priority, created_at, updated_at
      FROM tasks
      WHERE id = $1
    `;
    const res = await this.pool.query(query, [id]);
    if (res.rows.length === 0) return null;
    return this.mapTaskRow(res.rows[0]);
  }

  async updateTaskStatus(
    id: string,
    newStatus: TaskStatus,
    options?: { reason?: string; actor?: string }
  ): Promise<Task | null> {
    const existing = await this.getTask(id);
    if (!existing) return null;

    if (existing.status === newStatus) return existing;

    const query = `
      UPDATE tasks
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id, project_id, milestone_id, title, status, due_date, blocked_by, priority, created_at, updated_at
    `;
    const res = await this.pool.query(query, [newStatus, id]);
    if (res.rows.length === 0) return null;

    const updated = this.mapTaskRow(res.rows[0]);
    await this.historyLogger.logChange({
      entityId: id,
      entityType: 'task',
      oldStatus: existing.status,
      newStatus,
      reason: options?.reason || 'Status update',
      actor: options?.actor || 'user',
    });

    // If a task moved to 'done', check if any blocked tasks that depended on this can now unblock
    if (newStatus === 'done') {
      await this.unblockDependentTasks(id);
    }

    return updated;
  }

  async listTasks(options?: {
    projectId?: string;
    milestoneId?: string;
    status?: TaskStatus;
    limit?: number;
  }): Promise<Task[]> {
    let query = `
      SELECT id, project_id, milestone_id, title, status, due_date, blocked_by, priority, created_at, updated_at
      FROM tasks
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (options?.projectId) {
      params.push(options.projectId);
      query += ` AND project_id = $${params.length}`;
    }

    if (options?.milestoneId) {
      params.push(options.milestoneId);
      query += ` AND milestone_id = $${params.length}`;
    }

    if (options?.status) {
      params.push(options.status);
      query += ` AND status = $${params.length}`;
    }

    query += ` ORDER BY created_at DESC`;

    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    }

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapTaskRow(row));
  }

  /**
   * Identifies all tasks that are currently blocking at least one other task
   */
  async getBlockingTasks(projectId?: string): Promise<Task[]> {
    // A task is blocking if its ID appears in another task's blocked_by array AND its own status != 'done'
    let query = `
      SELECT DISTINCT b.id, b.project_id, b.milestone_id, b.title, b.status, b.due_date, b.blocked_by, b.priority, b.created_at, b.updated_at
      FROM tasks t
      CROSS JOIN unnest(t.blocked_by) AS blocker_id
      JOIN tasks b ON b.id = blocker_id
      WHERE b.status != 'done'
    `;
    const params: unknown[] = [];

    if (projectId) {
      params.push(projectId);
      query += ` AND b.project_id = $${params.length}`;
    }

    query += ` ORDER BY b.created_at DESC`;

    const res = await this.pool.query(query, params);
    return res.rows.map((row) => this.mapTaskRow(row));
  }

  private async checkIfBlocked(blockedByIds: string[]): Promise<boolean> {
    if (blockedByIds.length === 0) return false;
    const res = await this.pool.query(
      `SELECT COUNT(*) FROM tasks WHERE id = ANY($1) AND status != 'done'`,
      [blockedByIds]
    );
    return parseInt(res.rows[0].count, 10) > 0;
  }

  private async unblockDependentTasks(completedTaskId: string): Promise<void> {
    // Find all tasks where completedTaskId is in blocked_by and current status is 'blocked'
    const res = await this.pool.query(
      `SELECT id, blocked_by FROM tasks WHERE $1 = ANY(blocked_by) AND status = 'blocked'`,
      [completedTaskId]
    );

    for (const row of res.rows) {
      const remainingBlockers = await this.checkIfBlocked(row.blocked_by);
      if (!remainingBlockers) {
        // Can now transition to 'todo'
        await this.updateTaskStatus(row.id, 'todo', {
          reason: `Auto-unblocked after task ${completedTaskId} completed`,
          actor: 'system',
        });
      }
    }
  }

  private mapProjectRow(row: any): Project {
    return {
      id: row.id,
      clientId: row.client_id || undefined,
      name: row.name,
      overview: row.overview || undefined,
      status: row.status,
      deadline: row.deadline ? new Date(row.deadline) : undefined,
      budget: row.budget ? parseFloat(row.budget) : undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapMilestoneRow(row: any): Milestone {
    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      status: row.status,
      dueDate: row.due_date ? new Date(row.due_date) : undefined,
      orderIndex: row.order_index,
      createdAt: new Date(row.created_at),
    };
  }

  private mapTaskRow(row: any): Task {
    return {
      id: row.id,
      projectId: row.project_id || undefined,
      milestoneId: row.milestone_id || undefined,
      title: row.title,
      status: row.status,
      dueDate: row.due_date ? new Date(row.due_date) : undefined,
      blockedBy: row.blocked_by || [],
      priority: row.priority,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
