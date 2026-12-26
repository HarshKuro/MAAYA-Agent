/**
 * Per-App Notes store.
 * Instructions MAAYA follows ONLY when that specific app is active/targeted.
 * Limits: up to 10 apps, 5 notes per app. Never disables safety confirmations.
 * Inspired by Freefall app_notes.py (MIT License — see THIRD_PARTY_NOTICES.md).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MAX_NOTE_APPS = 10;
export const MAX_NOTES_PER_APP = 5;

export class AppNotesStore {
  private readonly filePath?: string;
  private notes = new Map<string, string[]>();
  enabled = true;

  constructor(filePath?: string) {
    this.filePath = filePath;
    if (filePath && existsSync(filePath)) {
      try {
        const raw = JSON.parse(readFileSync(filePath, 'utf8'));
        if (raw && typeof raw === 'object') {
          for (const [app, list] of Object.entries(raw)) {
            if (Array.isArray(list)) {
              this.notes.set(this.norm(app), list.map(String).slice(0, MAX_NOTES_PER_APP));
            }
          }
        }
      } catch {
        // Ignore corrupt JSON
      }
    }
  }

  private norm(app: string): string {
    return app.trim().toLowerCase().replace(/\.exe$/, '');
  }

  add(app: string, note: string): string[] {
    const key = this.norm(app);
    const clean = note.trim();
    if (!key || !clean) throw new Error('App name and note text are required.');
    const existing = this.notes.get(key) ?? [];
    if (!this.notes.has(key) && this.notes.size >= MAX_NOTE_APPS) {
      throw new Error(`Cannot store notes for more than ${MAX_NOTE_APPS} apps.`);
    }
    if (existing.length >= MAX_NOTES_PER_APP) {
      throw new Error(`Cannot store more than ${MAX_NOTES_PER_APP} notes for '${app}'.`);
    }
    existing.push(clean);
    this.notes.set(key, existing);
    this.persist();
    return [...existing];
  }

  getForApp(app?: string | null): string[] {
    if (!this.enabled || !app) return [];
    return [...(this.notes.get(this.norm(app)) ?? [])];
  }

  remove(app: string): boolean {
    const ok = this.notes.delete(this.norm(app));
    if (ok) this.persist();
    return ok;
  }

  clear(): void {
    this.notes.clear();
    this.persist();
  }

  listAll(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [k, v] of this.notes.entries()) {
      out[k] = [...v];
    }
    return out;
  }

  private persist(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.listAll(), null, 2), 'utf8');
  }
}
