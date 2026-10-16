#!/usr/bin/env node
// MAAYA phase tracker. PROGRESS.md is the single source of truth for phase status.
// Usage:
//   node scripts/phase-status.mjs              show status table + next phase
//   node scripts/phase-status.mjs --require N  verify phases 0..N are COMPLETE (checklist ticked + git tag present)
//   node scripts/phase-status.mjs --start N    verify N-1 complete, mark phase N IN_PROGRESS
//   node scripts/phase-status.mjs --finish N   verify every checkbox of phase N is ticked, mark COMPLETE
//   node scripts/phase-status.mjs --tag N      (after committing) create git tag phase-N-complete
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'PROGRESS.md');

const sh = (cmd) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const inGit = () => { try { return sh('git rev-parse --is-inside-work-tree') === 'true'; } catch { return false; } };
const hasTag = (t) => { try { return sh(`git tag -l ${t}`) === t; } catch { return false; } };
const fail = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };

const load = () => readFileSync(file, 'utf8').split(/\r?\n/);
const save = (lines) => writeFileSync(file, lines.join('\n'));

function rows(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const m = l.match(/^\|\s*(\d+)\s*\|/);
    if (!m) return;
    const c = l.split('|').slice(1, -1).map((s) => s.trim());
    out.push({ n: Number(m[1]), i, name: c[1], status: c[2], date: c[3], ref: c[4] });
  });
  return out;
}

function section(lines, n) {
  const start = lines.findIndex((l) => new RegExp(`^## Phase ${n} —`).test(l));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start, end);
}

const unchecked = (lines, n) => {
  const s = section(lines, n);
  if (!s) return ['(no checklist section found in PROGRESS.md)'];
  return s.filter((l) => /^\s*- \[ \]/.test(l)).map((l) => l.replace(/^\s*- \[ \]\s*/, ''));
};

function setRow(lines, n, status, date, ref) {
  const r = rows(lines).find((x) => x.n === n);
  if (!r) fail(`Phase ${n} is not in the PROGRESS.md status table.`);
  lines[r.i] = `| ${n} | ${r.name} | ${status} | ${date} | ${ref} |`;
}

function check(lines, upTo) {
  const problems = [];
  const git = inGit();
  for (const r of rows(lines).filter((x) => x.n <= upTo)) {
    if (r.status !== 'COMPLETE') { problems.push(`Phase ${r.n} (${r.name}) is ${r.status}, not COMPLETE.`); continue; }
    const open = unchecked(lines, r.n);
    if (open.length) problems.push(`Phase ${r.n} is marked COMPLETE but ${open.length} checklist item(s) are unticked.`);
    if (git && !hasTag(`phase-${r.n}-complete`)) problems.push(`Phase ${r.n} has no git tag phase-${r.n}-complete.`);
  }
  return problems;
}

const [flag, arg] = process.argv.slice(2);
const n = arg === undefined ? undefined : Number(arg);
if (flag && (!Number.isInteger(n) || n < 0)) fail(`${flag} needs a phase number, e.g. ${flag} 1`);

const lines = load();
const all = rows(lines);
if (n !== undefined && !all.some((r) => r.n === n)) fail(`Unknown phase ${n}.`);

if (!flag) {
  console.log('\nMAAYA build status\n');
  for (const r of all) {
    const icon = r.status === 'COMPLETE' ? '✔' : r.status === 'IN_PROGRESS' ? '▶' : '·';
    console.log(` ${icon} Phase ${String(r.n).padStart(2)}  ${r.status.padEnd(12)} ${r.name}${r.date && r.date !== '—' ? `  (${r.date})` : ''}`);
  }
  const cur = all.find((r) => r.status === 'IN_PROGRESS');
  const next = all.find((r) => r.status !== 'COMPLETE');
  console.log(cur ? `\nIN PROGRESS: Phase ${cur.n}. Finish it before starting anything else.` :
    next ? `\nNEXT: Phase ${next.n} — read prompts/phase-${String(next.n).padStart(2, '0')}-*.md` : '\nAll phases COMPLETE.');
  console.log('');
} else if (flag === '--require') {
  const p = check(lines, n);
  if (p.length) fail(`Phases 0..${n} are NOT all complete:\n  - ${p.join('\n  - ')}`);
  console.log(`✔ Phases 0..${n} are COMPLETE and verified.`);
} else if (flag === '--start') {
  if (n > 0) { const p = check(lines, n - 1); if (p.length) fail(`Cannot start Phase ${n}:\n  - ${p.join('\n  - ')}`); }
  const r = all.find((x) => x.n === n);
  if (r.status === 'COMPLETE') fail(`Phase ${n} is already COMPLETE. Do not redo it unless the user explicitly asks.`);
  const other = all.find((x) => x.status === 'IN_PROGRESS' && x.n !== n);
  if (other) fail(`Phase ${other.n} is still IN_PROGRESS. Finish it first.`);
  setRow(lines, n, 'IN_PROGRESS', new Date().toISOString().slice(0, 10), '—');
  save(lines);
  console.log(`▶ Phase ${n} marked IN_PROGRESS.`);
} else if (flag === '--finish') {
  const r = all.find((x) => x.n === n);
  if (r.status !== 'IN_PROGRESS') fail(`Phase ${n} is ${r.status}; it must be IN_PROGRESS to finish.`);
  const open = unchecked(lines, n);
  if (open.length) fail(`Phase ${n} still has unticked Definition-of-Done items:\n  - ${open.join('\n  - ')}`);
  setRow(lines, n, 'COMPLETE', new Date().toISOString().slice(0, 10), `tag: phase-${n}-complete`);
  save(lines);
  console.log(`✔ Phase ${n} marked COMPLETE in PROGRESS.md.\nNext: commit ("chore(progress): complete phase ${n}"), then run: node scripts/phase-status.mjs --tag ${n}`);
} else if (flag === '--tag') {
  const r = all.find((x) => x.n === n);
  if (r.status !== 'COMPLETE') fail(`Phase ${n} is not COMPLETE in PROGRESS.md.`);
  if (!inGit()) fail('Not a git repository.');
  if (sh('git status --porcelain')) fail('Working tree is not clean. Commit everything first.');
  if (hasTag(`phase-${n}-complete`)) fail(`Tag phase-${n}-complete already exists.`);
  sh(`git tag -a phase-${n}-complete -m "MAAYA phase ${n} complete"`);
  console.log(`✔ Created tag phase-${n}-complete at ${sh('git rev-parse --short HEAD')}.`);
} else {
  fail(`Unknown flag ${flag}.`);
}
