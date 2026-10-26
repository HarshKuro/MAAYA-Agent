import * as fs from 'node:fs';
import * as path from 'node:path';
import { getOfflineQueuePath, getAppDataDir } from '@maaya/config';
import { CreateInboxItemInput, InboxItem } from './types.js';

export interface QueuedInboxRecord {
  id: string;
  rawText: string;
  activeMode: string;
  source: 'cli' | 'voice';
  createdAt: string;
}

export class OfflineQueueManager {
  private queueFilePath: string;

  constructor(customPath?: string) {
    this.queueFilePath = customPath || getOfflineQueuePath();
    const parentDir = path.dirname(this.queueFilePath);
    if (!fs.existsSync(parentDir)) {
      try {
        fs.mkdirSync(parentDir, { recursive: true });
      } catch {}
    }
  }

  getFilePath(): string {
    return this.queueFilePath;
  }

  /**
   * Appends a raw note item directly to the local JSONL queue file.
   * Completely zero-network and zero-model overhead.
   */
  async enqueue(input: CreateInboxItemInput): Promise<InboxItem> {
    const id = input.id || `inbox_off_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const now = input.createdAt || new Date();
    const record: QueuedInboxRecord = {
      id,
      rawText: input.rawText.trim(),
      activeMode: String(input.activeMode || 'work'),
      source: input.source || 'cli',
      createdAt: now.toISOString(),
    };

    const line = JSON.stringify(record) + '\n';
    await fs.promises.appendFile(this.queueFilePath, line, 'utf8');

    return {
      id: record.id,
      rawText: record.rawText,
      activeMode: record.activeMode,
      source: record.source,
      status: 'unsorted',
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Reads all queued items currently residing in the offline file.
   */
  async readAll(): Promise<QueuedInboxRecord[]> {
    if (!fs.existsSync(this.queueFilePath)) {
      return [];
    }
    const content = await fs.promises.readFile(this.queueFilePath, 'utf8');
    const lines = content.split('\n').filter((l) => l.trim().length > 0);
    const records: QueuedInboxRecord[] = [];

    for (const line of lines) {
      try {
        records.push(JSON.parse(line));
      } catch {
        // Skip corrupted line
      }
    }

    return records;
  }

  /**
   * Flushes queued items into the provided target database repository.
   * Safely deletes flushed items from the queue file without duplicates.
   */
  async flush(targetRepo: {
    create(input: CreateInboxItemInput): Promise<InboxItem>;
    has?(id: string): Promise<boolean>;
  }): Promise<{ flushed: number; failed: number; remaining: number }> {
    const records = await this.readAll();
    if (records.length === 0) {
      return { flushed: 0, failed: 0, remaining: 0 };
    }

    let flushed = 0;
    let failed = 0;
    const remainingRecords: QueuedInboxRecord[] = [];

    for (const rec of records) {
      try {
        await targetRepo.create({
          id: rec.id,
          rawText: rec.rawText,
          activeMode: rec.activeMode,
          source: rec.source,
          createdAt: new Date(rec.createdAt),
        });
        flushed++;
      } catch (err: any) {
        // If unique constraint violation or already exists, treat as flushed
        if (err?.code === '23505' || err?.message?.includes('duplicate key')) {
          flushed++;
        } else {
          failed++;
          remainingRecords.push(rec);
        }
      }
    }

    // Rewrite queue file with remaining un-flushed items
    if (remainingRecords.length > 0) {
      const newContent = remainingRecords.map((r) => JSON.stringify(r)).join('\n') + '\n';
      await fs.promises.writeFile(this.queueFilePath, newContent, 'utf8');
    } else {
      // Empty the queue file
      if (fs.existsSync(this.queueFilePath)) {
        await fs.promises.writeFile(this.queueFilePath, '', 'utf8');
      }
    }

    return {
      flushed,
      failed,
      remaining: remainingRecords.length,
    };
  }

  /**
   * Clears the offline queue file.
   */
  async clear(): Promise<void> {
    if (fs.existsSync(this.queueFilePath)) {
      await fs.promises.writeFile(this.queueFilePath, '', 'utf8');
    }
  }
}
