#!/usr/bin/env node
import pg from 'pg';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('❌ DATABASE_URL is not set in .env');
  process.exit(1);
}

const client = new pg.Client({ connectionString });

async function checkDatabase() {
  try {
    await client.connect();
    console.log('✅ Connected successfully to PostgreSQL via DATABASE_URL');

    const extResult = await client.query(
      "SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pg_trgm') ORDER BY extname;"
    );

    console.log('Found extensions:');
    extResult.rows.forEach(row => {
      console.log(`  - ${row.extname} (v${row.extversion})`);
    });

    const hasVector = extResult.rows.some(r => r.extname === 'vector');
    if (!hasVector) {
      console.error('❌ vector extension is NOT installed in database');
      process.exit(1);
    }

    console.log('✅ pgvector extension is present and operational.');
    await client.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Database connection error:', err.message);
    if (client) {
      try { await client.end(); } catch {}
    }
    process.exit(1);
  }
}

checkDatabase();
