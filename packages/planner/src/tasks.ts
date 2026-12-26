/**
 * Task Queue and Saved Routines store.
 * Supports `task add "..."`, `task activate ID`, `task dismiss ID`, `task done ID`,
 * and reusable named multi-step routines persisted as JSON.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type TaskStatus = 'queued' | 'active' | 'done' | 'dismissed';

export interface PlannerTask {
  id: string;
  title: string;
  status: TaskStatus;
  createdAt: number;
  updatedAt: number;
  notes: string[];
}

export class TaskQueue {
  private readonly tasks = new Map<string, PlannerTask>();
  private seq = 0;

  add(title: string, activateIfIdle = true): PlannerTask {
    const id = `t${++this.seq}`;
    const now = Date.now();
    const hasActive = Boolean(this.active());
    const task: PlannerTask = {
      id,
      title: title.trim(),
      status: activateIfIdle && !hasActive ? 'active' : 'queued',
      createdAt: now,
      updatedAt: now,
      notes: [],
    };
    this.tasks.set(id, task);
    return task;
  }

  activate(id: string): PlannerTask | null {
    const target = this.tasks.get(id);
    if (!target || target.status === 'done' || target.status === 'dismissed') return null;
    for (const t of this.tasks.values()) {
      if (t.status === 'active') {
        t.status = 'queued';
        t.updatedAt = Date.now();
      }
    }
    target.status = 'active';
    target.updatedAt = Date.now();
    return target;
  }

  done(id: string): PlannerTask | null {
    const target = this.tasks.get(id);
    if (!target) return null;
    target.status = 'done';
    target.updatedAt = Date.now();
    // Auto-activate next queued task
    const next = this.list('queued')[0];
    if (next) {
      next.status = 'active';
      next.updatedAt = Date.now();
    }
    return target;
  }

  dismiss(id: string): PlannerTask | null {
    const target = this.tasks.get(id);
    if (!target) return null;
    target.status = 'dismissed';
    target.updatedAt = Date.now();
    return target;
  }

  addNote(note: string): void {
    const cur = this.active();
    if (cur) {
      cur.notes.push(note);
      cur.updatedAt = Date.now();
    }
  }

  active(): PlannerTask | undefined {
    for (const t of this.tasks.values()) {
      if (t.status === 'active') return t;
    }
    return undefined;
  }

  list(status?: TaskStatus): PlannerTask[] {
    const all = Array.from(this.tasks.values());
    return status ? all.filter((t) => t.status === status) : all;
  }
}

export interface Routine {
  name: string;
  description: string;
  steps: string[];
  updatedAt: string;
}

export class RoutineStore {
  private readonly filePath?: string;
  private routines = new Map<string, Routine>();

  constructor(filePath?: string) {
    this.filePath = filePath;
    if (filePath && existsSync(filePath)) {
      try {
        const raw = JSON.parse(readFileSync(filePath, 'utf8'));
        if (Array.isArray(raw)) {
          for (const r of raw) {
            if (r?.name && Array.isArray(r?.steps)) {
              this.routines.set(r.name.toLowerCase(), r);
            }
          }
        }
      } catch {
        // Ignore corrupt file and start clean
      }
    }
  }

  save(name: string, steps: string[], description = ''): Routine {
    const routine: Routine = {
      name: name.trim(),
      description: description.trim(),
      steps: steps.map((s) => s.trim()).filter(Boolean),
      updatedAt: new Date().toISOString(),
    };
    this.routines.set(routine.name.toLowerCase(), routine);
    this.persist();
    return routine;
  }

  get(name: string): Routine | undefined {
    return this.routines.get(name.trim().toLowerCase());
  }

  remove(name: string): boolean {
    const ok = this.routines.delete(name.trim().toLowerCase());
    if (ok) this.persist();
    return ok;
  }

  list(): Routine[] {
    return Array.from(this.routines.values());
  }

  private persist(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.list(), null, 2), 'utf8');
  }
}
