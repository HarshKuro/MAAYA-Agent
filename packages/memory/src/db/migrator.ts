import pg from 'pg';
import * as m001 from './migrations/001_initial.js';
import * as m002 from './migrations/002_knowledge_base.js';
import * as m003 from './migrations/003_business_os.js';
import * as m004 from './migrations/004_tool_audit_log.js';
import * as m005 from './migrations/005_phase8_modes_capture_obsidian_study.js';
import * as m006 from './migrations/006_proactive_intelligence.js';

export interface Migration {
  version: string;
  up: string;
  down: string;
}

export interface MigrationStatus {
  version: string;
  applied: boolean;
  appliedAt?: Date;
}

export const MIGRATIONS: Migration[] = [
  {
    version: m001.version,
    up: m001.up,
    down: m001.down,
  },
  {
    version: m002.version,
    up: m002.up,
    down: m002.down,
  },
  {
    version: m003.version,
    up: m003.up,
    down: m003.down,
  },
  {
    version: m004.version,
    up: m004.up,
    down: m004.down,
  },
  {
    version: m005.version,
    up: m005.up,
    down: m005.down,
  },
  {
    version: m006.version,
    up: m006.up,
    down: m006.down,
  },
];

export class DatabaseMigrator {
  private pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async ensureMigrationTable(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  async getAppliedVersions(): Promise<Map<string, Date>> {
    await this.ensureMigrationTable();
    const res = await this.pool.query<{ version: string; applied_at: Date }>(
      'SELECT version, applied_at FROM schema_migrations ORDER BY applied_at ASC'
    );
    const map = new Map<string, Date>();
    for (const row of res.rows) {
      map.set(row.version, row.applied_at);
    }
    return map;
  }

  async status(): Promise<MigrationStatus[]> {
    const applied = await this.getAppliedVersions();
    return MIGRATIONS.map((m) => ({
      version: m.version,
      applied: applied.has(m.version),
      appliedAt: applied.get(m.version),
    }));
  }

  async migrate(): Promise<string[]> {
    await this.ensureMigrationTable();
    const applied = await this.getAppliedVersions();
    const newlyApplied: string[] = [];

    for (const m of MIGRATIONS) {
      if (!applied.has(m.version)) {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(m.up);
          await client.query(
            'INSERT INTO schema_migrations (version, applied_at) VALUES ($1, NOW()) ON CONFLICT (version) DO NOTHING',
            [m.version]
          );
          await client.query('COMMIT');
          newlyApplied.push(m.version);
        } catch (err) {
          await client.query('ROLLBACK');
          throw new Error(`Failed applying migration ${m.version}: ${(err as Error).message}`);
        } finally {
          client.release();
        }
      }
    }

    return newlyApplied;
  }

  async rollback(steps = 1): Promise<string[]> {
    await this.ensureMigrationTable();
    const appliedRes = await this.pool.query<{ version: string }>(
      'SELECT version FROM schema_migrations ORDER BY applied_at DESC, version DESC'
    );
    const appliedVersions = appliedRes.rows.map((r) => r.version);
    const rolledBack: string[] = [];

    const toRollback = appliedVersions.slice(0, steps);

    for (const version of toRollback) {
      const migration = MIGRATIONS.find((m) => m.version === version);
      if (!migration) {
        throw new Error(`Cannot rollback unknown migration version: ${version}`);
      }

      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(migration.down);
        await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
        await client.query('COMMIT');
        rolledBack.push(version);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Failed rolling back migration ${version}: ${(err as Error).message}`);
      } finally {
        client.release();
      }
    }

    return rolledBack;
  }
}
