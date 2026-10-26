import { Pool } from 'pg';
import { TriageDestination, InboxItem } from './types.js';
import { InboxRepository } from './repository.js';

export interface FileItemOptions {
  dueDate?: Date | string;
  person?: string;
  subject?: string;
  title?: string;
}

export interface FileResult {
  destinationType: string;
  destinationId: string;
  status: 'filed' | 'discarded';
  item: InboxItem;
}

export class InboxFiler {
  private pool: Pool;
  private inboxRepo: InboxRepository;

  constructor(pool: Pool, inboxRepo?: InboxRepository) {
    this.pool = pool;
    this.inboxRepo = inboxRepo || new InboxRepository(pool);
  }

  /**
   * Files an inbox item to its confirmed destination.
   * Discarding is guaranteed to never hard-delete the item.
   */
  async fileItem(
    itemId: string,
    destination: TriageDestination,
    options?: FileItemOptions
  ): Promise<FileResult> {
    const item = await this.inboxRepo.getById(itemId);
    if (!item) {
      throw new Error(`Inbox item with id "${itemId}" not found.`);
    }

    // 1. Discard: mark discarded, preserve record completely
    if (destination === 'discard') {
      const updated = await this.inboxRepo.updateStatus(itemId, 'discarded', 'discarded', itemId);
      return {
        destinationType: 'discarded',
        destinationId: itemId,
        status: 'discarded',
        item: updated || item,
      };
    }

    let destType: string;
    let destId: string;

    // 2. Task
    if (destination === 'task') {
      destId = `task_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      destType = 'task';
      const title = options?.title || item.rawText.replace(/^(todo:?|task:?)\s*/i, '').trim();
      const dueDate = options?.dueDate ? new Date(options.dueDate) : null;

      await this.pool.query(
        `INSERT INTO tasks (id, title, status, due_date, priority, created_at, updated_at)
         VALUES ($1, $2, 'todo', $3, 'medium', NOW(), NOW())`,
        [destId, title, dueDate]
      );
    }
    // 3. Commitment
    else if (destination === 'commitment') {
      destId = `comm_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      destType = 'commitment';
      const title = options?.title || item.rawText;
      const action = item.rawText;
      const person = options?.person || null;
      const dueAt = options?.dueDate ? new Date(options.dueDate) : new Date(Date.now() + 7 * 24 * 3600 * 1000);

      await this.pool.query(
        `INSERT INTO commitments (id, title, action, person, due_at, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'pending', NOW(), NOW())`,
        [destId, title, action, person, dueAt]
      );
    }
    // 4. Memory
    else if (destination === 'memory') {
      destId = `mem_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      destType = 'memory';
      let domain = 'work';
      if (item.activeMode === 'personal') domain = 'personal';
      else if (item.activeMode === 'study') domain = 'study';

      await this.pool.query(
        `INSERT INTO memories (
           id, domain, type, content, importance, confidence, source,
           created_at, updated_at, last_accessed_at, related_entities
         ) VALUES ($1, $2, 'FACT', $3, 0.7, 0.95, 'inbox_capture', NOW(), NOW(), NOW(), '[]')`,
        [destId, domain, item.rawText]
      );
    }
    // 5. Study Fact
    else if (destination === 'study_fact') {
      destType = 'study_card';
      const subjectName = (options?.subject || 'General Study').trim();
      const subjectSlug = subjectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

      // Upsert study subject
      const subjRes = await this.pool.query(
        `INSERT INTO study_subjects (id, name, slug, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())
         ON CONFLICT (slug) DO UPDATE SET updated_at = NOW()
         RETURNING id`,
        [`subj_${subjectSlug}`, subjectName, subjectSlug]
      );
      const subjectId = subjRes.rows[0].id;

      destId = `card_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const front = options?.title || item.rawText.split('\n')[0].slice(0, 120);
      const back = item.rawText;

      await this.pool.query(
        `INSERT INTO study_cards (
           id, subject_id, front, back, easiness_factor, interval_days, repetitions, due_date, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, 2.5, 0, 0, NOW(), NOW(), NOW())`,
        [destId, subjectId, front, back]
      );
    } else {
      throw new Error(`Unsupported triage destination "${destination}"`);
    }

    const updated = await this.inboxRepo.updateStatus(itemId, 'filed', destType, destId);
    return {
      destinationType: destType,
      destinationId: destId,
      status: 'filed',
      item: updated || item,
    };
  }
}
