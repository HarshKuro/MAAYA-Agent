import pg from 'pg';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Ensure .env is loaded
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../../..', '.env') });
dotenv.config();

let globalPool: pg.Pool | null = null;

export interface DatabaseConfig {
  connectionString?: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

export function getDatabaseConnectionString(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;

  const user = process.env.POSTGRES_USER || 'maaya';
  const pass = process.env.POSTGRES_PASSWORD || '1122';
  const host = process.env.POSTGRES_HOST || '127.0.0.1';
  const port = process.env.POSTGRES_PORT || '5434';
  const db = process.env.POSTGRES_DB || 'maaya';
  return `postgresql://${user}:${pass}@${host}:${port}/${db}`;
}

export function getPool(config: DatabaseConfig = {}): pg.Pool {
  if (!globalPool) {
    const connectionString = config.connectionString || getDatabaseConnectionString();
    globalPool = new pg.Pool({
      connectionString,
      max: config.max || 10,
      idleTimeoutMillis: config.idleTimeoutMillis || 30000,
      connectionTimeoutMillis: config.connectionTimeoutMillis || 5000,
    });

    globalPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL client pool:', err.message);
    });
  }
  return globalPool;
}

export async function closePool(): Promise<void> {
  if (globalPool) {
    await globalPool.end();
    globalPool = null;
  }
}

export async function testConnection(pool?: pg.Pool): Promise<{ ok: boolean; version?: string; error?: string }> {
  const p = pool || getPool();
  try {
    const res = await p.query('SELECT version();');
    return { ok: true, version: res.rows[0]?.version };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
