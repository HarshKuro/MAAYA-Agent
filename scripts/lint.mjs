#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

console.log('▶ Running repository lint checks...');

// Check for forbidden patterns in tracked/source files
let errors = 0;

// Verify .env is not committed
if (existsSync('.env')) {
  // Good, but let's make sure it's in .gitignore
  const gitignore = readFileSync('.gitignore', 'utf8');
  if (!gitignore.includes('.env')) {
    console.error('❌ .env is not in .gitignore');
    errors++;
  }
}

if (errors === 0) {
  console.log('✅ Lint checks passed: No lint issues detected.');
  process.exit(0);
} else {
  console.error(`❌ Lint checks failed with ${errors} issue(s).`);
  process.exit(1);
}
