#!/usr/bin/env node
import { getPool, closePool } from './connection.js';
import { DatabaseMigrator } from './migrator.js';

async function main() {
  const command = process.argv[2] || 'status';
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);

  try {
    if (command === 'up' || command === 'migrate') {
      console.log('Running database migrations...');
      const applied = await migrator.migrate();
      if (applied.length === 0) {
        console.log('✅ Database is up to date. No new migrations applied.');
      } else {
        console.log(`✅ Applied ${applied.length} migration(s): ${applied.join(', ')}`);
      }
    } else if (command === 'down' || command === 'rollback') {
      const steps = parseInt(process.argv[3] || '1', 10);
      console.log(`Rolling back ${steps} migration(s)...`);
      const rolledBack = await migrator.rollback(steps);
      if (rolledBack.length === 0) {
        console.log('ℹ No migrations to rollback.');
      } else {
        console.log(`✅ Rolled back ${rolledBack.length} migration(s): ${rolledBack.join(', ')}`);
      }
    } else if (command === 'status') {
      console.log('Migration Status:');
      const statuses = await migrator.status();
      for (const s of statuses) {
        const mark = s.applied ? '✔' : '·';
        const dateStr = s.appliedAt ? ` (applied: ${s.appliedAt.toISOString()})` : ' (pending)';
        console.log(`  ${mark} ${s.version}${dateStr}`);
      }
    } else {
      console.error(`Unknown command: ${command}. Use 'up', 'down', or 'status'.`);
      process.exit(1);
    }
  } catch (err: any) {
    console.error('❌ Migration error:', err.message);
    process.exit(1);
  } finally {
    await closePool();
  }
}

main();
