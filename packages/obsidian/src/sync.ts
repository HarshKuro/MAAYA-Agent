import * as fs from 'node:fs';
import * as path from 'node:path';
import { Pool } from 'pg';
import { getObsidianVaultPath, getAppDataDir } from '@maaya/config';
import { PermissionEngine } from '@maaya/security';
import { ObsidianExporter } from './exporter.js';
import { ObsidianExportFile, ObsidianSyncResult } from './types.js';
import { computeSha256 } from './formatter.js';

export interface SyncManagerOptions {
  pool: Pool;
  vaultPath?: string;
  permissionEngine?: PermissionEngine;
  exporter?: ObsidianExporter;
}

export class ObsidianSyncManager {
  private pool: Pool;
  private customVaultPath?: string;
  private permissionEngine?: PermissionEngine;
  private exporter: ObsidianExporter;

  constructor(options: SyncManagerOptions) {
    this.pool = options.pool;
    this.customVaultPath = options.vaultPath;
    this.permissionEngine = options.permissionEngine;
    this.exporter = options.exporter || new ObsidianExporter(options.pool);
  }

  getVaultPath(): string {
    return this.customVaultPath || getObsidianVaultPath() || path.join(getAppDataDir(), 'vault');
  }

  getMAAYADir(): string {
    const vault = this.getVaultPath();
    return path.join(vault, 'MAAYA');
  }

  /**
   * Queries stored sync hashes from database.
   */
  async getStoredSyncState(): Promise<Map<string, { sha256: string; lastSyncedAt: Date }>> {
    const res = await this.pool.query('SELECT file_path, content_hash AS sha256, last_synced_at FROM obsidian_sync_state');
    const map = new Map<string, { sha256: string; lastSyncedAt: Date }>();
    for (const r of res.rows) {
      map.set(r.file_path, {
        sha256: r.sha256,
        lastSyncedAt: new Date(r.last_synced_at),
      });
    }
    return map;
  }

  /**
   * Syncs MAAYA knowledge into Obsidian vault.
   * STRICT BOUNDARY GUARANTEE: Confined strictly within <vault>/MAAYA/.
   * DRIFT PROTECTION: Detects manual edits in Obsidian and NEVER silently overwrites.
   * PERMISSION CHECK: Gated by filesystem.write tool permission.
   */
  async sync(options?: { force?: boolean }): Promise<ObsidianSyncResult> {
    const vaultDir = path.resolve(this.getVaultPath());
    const maayaDir = path.resolve(path.join(vaultDir, 'MAAYA'));

    // Gated by Phase 7 Permission Engine
    if (this.permissionEngine) {
      const evalResult = await this.permissionEngine.evaluate({
        toolName: 'filesystem.write',
        permissionClasses: ['WRITE'],
        riskLevel: 'medium',
        activeMode: 'work',
        parameters: { path: maayaDir },
        description: 'Sync MAAYA knowledge base to Obsidian vault',
      });

      if (!evalResult.allowed) {
        throw new Error(
          `Obsidian sync blocked by permission engine: ${evalResult.reason || 'filesystem.write not permitted'}`
        );
      }
    }

    // Ensure MAAYA subdirectory exists inside vault
    if (!fs.existsSync(maayaDir)) {
      fs.mkdirSync(maayaDir, { recursive: true });
    }

    const exportFiles = await this.exporter.generateExportFiles();
    const storedState = await this.getStoredSyncState();

    let filesWritten = 0;
    let filesUnchanged = 0;
    let driftDetectedCount = 0;
    const driftWarnings: string[] = [];

    for (const file of exportFiles) {
      const targetPath = path.resolve(path.join(maayaDir, file.relativePath));

      // Strict boundary check against path traversal
      if (!targetPath.startsWith(maayaDir)) {
        throw new Error(`Security violation: Target file "${targetPath}" escapes <vault>/MAAYA/ boundary.`);
      }

      const stored = storedState.get(file.relativePath);
      let fileExistsOnDisk = false;
      let onDiskSha: string | null = null;

      if (fs.existsSync(targetPath)) {
        fileExistsOnDisk = true;
        const currentDiskContent = await fs.promises.readFile(targetPath, 'utf8');
        onDiskSha = computeSha256(currentDiskContent);
      }

      // Check for vault drift (file on disk modified compared to what we last exported)
      if (fileExistsOnDisk && stored && onDiskSha && onDiskSha !== stored.sha256) {
        driftDetectedCount++;
        const warn = `Warning: File "MAAYA/${file.relativePath}" was edited in Obsidian since last export. Skipping overwrite to prevent data loss.`;
        driftWarnings.push(warn);

        if (!options?.force) {
          continue; // Default: preserve user's Obsidian changes, never overwrite
        }
      }

      // Idempotency check: if on-disk sha matches new generated sha, skip write
      if (fileExistsOnDisk && onDiskSha === file.sha256 && stored && stored.sha256 === file.sha256) {
        filesUnchanged++;
        continue;
      }

      // Ensure directory exists
      const targetDir = path.dirname(targetPath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Write file
      await fs.promises.writeFile(targetPath, file.content, 'utf8');
      filesWritten++;

      // Update sync state in database
      const syncId = `sync_${computeSha256(file.relativePath).substring(0, 16)}`;
      await this.pool.query(
        `INSERT INTO obsidian_sync_state (id, file_path, content_hash, entity_type, entity_id, last_synced_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (file_path) DO UPDATE
           SET content_hash = EXCLUDED.content_hash,
               last_synced_at = NOW()`,
        [syncId, file.relativePath, file.sha256, file.entityType, file.entityId]
      );
    }

    return {
      vaultDir,
      maayaDir,
      totalGenerated: exportFiles.length,
      filesWritten,
      filesUnchanged,
      driftDetectedCount,
      driftWarnings,
    };
  }
}
