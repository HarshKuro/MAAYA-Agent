#!/usr/bin/env node
import { execSync } from 'node:child_process';
import readline from 'node:readline';

const force = process.argv.includes('--force') || process.argv.includes('-f');

async function confirmAndReset() {
  if (!force) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const answer = await new Promise((resolve) => {
      rl.question('⚠️  WARNING: db:reset will destroy the PostgreSQL data volume (maaya-pgdata) and all stored data.\nAre you sure you want to proceed? [y/N]: ', resolve);
    });
    rl.close();

    if (answer.trim().toLowerCase() !== 'y' && answer.trim().toLowerCase() !== 'yes') {
      console.log('Database reset aborted.');
      process.exit(0);
    }
  }

  console.log('Stopping containers and removing volumes...');
  try {
    execSync('docker compose down -v', { stdio: 'inherit' });
    console.log('Starting fresh database container...');
    execSync('docker compose up -d', { stdio: 'inherit' });
    console.log('✅ Database reset complete.');
  } catch (error) {
    console.error('Error during database reset:', error.message);
    process.exit(1);
  }
}

confirmAndReset();
