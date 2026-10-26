import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../packages/memory/dist/index.js';
import {
  colors,
  glyphs,
  drawBox,
  drawHeader,
  formatModeBadge,
  formatInsightBlock,
  stripAnsi,
} from '../apps/cli/dist/ui/theme.js';
import {
  diagnoseError,
  formatActionableError,
  formatConfirmationCard,
} from '../apps/cli/dist/ui/errors.js';
import {
  generateTodayBriefing,
  formatTodayBriefing,
} from '../apps/cli/dist/commands/today.js';
import {
  getSystemStatus,
  formatSystemStatus,
} from '../apps/cli/dist/commands/status.js';
import {
  parseDecisionsFile,
  formatDecisionsList,
} from '../apps/cli/dist/commands/decisions.js';
import {
  stubs,
  formatStubMessage,
} from '../apps/cli/dist/commands/stubs.js';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('Phase 9 — CLI Product Experience Tests', async (t) => {
  const pool = getPool();

  await t.test('1. Unified Visual Theme renders boxes, headers, status badges, and stripped ANSI correctly', () => {
    const header = drawHeader('work', 'ONLINE');
    assert.ok(header.includes('MAAYA'), 'Header contains MAAYA brand');
    assert.ok(header.includes('Personal Intelligence System'), 'Header contains subtitle');
    assert.ok(header.includes('ONLINE'), 'Header contains ONLINE status glyph');
    assert.ok(header.includes('Mode: WORK'), 'Header displays active mode');

    const badgeWork = stripAnsi(formatModeBadge('work'));
    const badgePersonal = stripAnsi(formatModeBadge('personal'));
    const badgeStudy = stripAnsi(formatModeBadge('study'));

    assert.equal(badgeWork, '[work]');
    assert.equal(badgePersonal, '[personal]');
    assert.equal(badgeStudy, '[study]');

    const box = drawBox(['Line 1', 'Line 2'], { width: 40 });
    assert.ok(box.includes('╭') && box.includes('╰'), 'Draws rounded box borders');
    assert.ok(box.includes('Line 1') && box.includes('Line 2'));
  });

  await t.test('2. "maaya today" produces a prioritized, evidence-backed briefing in work mode', async () => {
    const briefing = await generateTodayBriefing(pool, 'work');
    assert.equal(briefing.mode, 'work');
    assert.ok(Array.isArray(briefing.items));
    assert.ok(briefing.focusRecommendation.length > 0);

    const formatted = formatTodayBriefing(briefing);
    assert.ok(formatted.includes('TODAY'));
    assert.ok(formatted.includes('What should I focus on?'));
    assert.ok(formatted.includes(briefing.focusRecommendation));
  });

  await t.test('3. "maaya today" is mode-aware and behaves differently across work, study, and personal modes', async () => {
    const workBriefing = await generateTodayBriefing(pool, 'work');
    const studyBriefing = await generateTodayBriefing(pool, 'study');
    const personalBriefing = await generateTodayBriefing(pool, 'personal');

    assert.equal(workBriefing.mode, 'work');
    assert.equal(studyBriefing.mode, 'study');
    assert.equal(personalBriefing.mode, 'personal');

    const formattedStudy = formatTodayBriefing(studyBriefing);
    assert.ok(formattedStudy.includes("TODAY'S STUDY PLAN"), 'Study briefing has distinct title');
    assert.ok(
      studyBriefing.focusRecommendation.includes('flashcard') ||
      studyBriefing.focusRecommendation.includes('quiz') ||
      studyBriefing.focusRecommendation.includes('concept')
    );

    const formattedPersonal = formatTodayBriefing(personalBriefing);
    assert.ok(formattedPersonal.includes('PERSONAL BRIEFING'), 'Personal briefing has distinct title');
    // Ensure strict domain isolation: personal briefing never contains client names or receivables
    assert.ok(!formattedPersonal.includes('payment'));
    assert.ok(!formattedPersonal.includes('₹'));
  });

  await t.test('4. "maaya status" gathers system snapshot and displays mode and operational indicators', async () => {
    const snapshot = await getSystemStatus(pool);
    assert.ok(['work', 'personal', 'study'].includes(snapshot.activeMode));
    assert.ok(typeof snapshot.dbConnected === 'boolean');
    assert.ok(typeof snapshot.activeProjects === 'number');
    assert.ok(typeof snapshot.pendingCommitments === 'number');

    const formatted = formatSystemStatus(snapshot);
    assert.ok(formatted.includes('SYSTEM STATUS'));
    assert.ok(formatted.includes('Operating Mode:'));
    assert.ok(formatted.includes('OPERATIONAL METRICS'));
  });

  await t.test('5. Actionable Error Formatter provides diagnosis and copy-pasteable resolution steps', () => {
    // Test DB failure diagnosis
    const dbErr = new Error('connect ECONNREFUSED 127.0.0.1:5434');
    const dbDiag = diagnoseError(dbErr);
    assert.equal(dbDiag.title, 'Database Service Unreachable');
    assert.ok(dbDiag.resolution.some((r) => r.includes('npm run db:up')));

    const formattedDbErr = formatActionableError(dbErr);
    assert.ok(formattedDbErr.includes('Database Service Unreachable'));
    assert.ok(formattedDbErr.includes('Actionable Resolution:'));

    // Test API key failure diagnosis
    const authErr = new Error('Invalid API key: GROQ_API_KEY is not configured');
    const authDiag = diagnoseError(authErr);
    assert.equal(authDiag.title, 'Model Provider Authentication Failed');
    assert.ok(authDiag.resolution.some((r) => r.includes('GROQ_API_KEY')));

    // Test Security violation diagnosis
    const secErr = new Error('SecurityViolation: hard floor violation for delete_file');
    const secDiag = diagnoseError(secErr);
    assert.equal(secDiag.title, 'Security Permission Denied');
  });

  await t.test('6. Distinct MAAYA Insight Formatter renders visual block without blending into prose', () => {
    const insightText = 'Architectural inconsistency detected across database migration 003.';
    const citations = ['mem_123', 'doc_456'];
    const formatted = formatInsightBlock(insightText, citations);

    assert.ok(formatted.includes('MAAYA INSIGHT'));
    assert.ok(formatted.includes(insightText));
    assert.ok(formatted.includes('mem_123, doc_456'));
    assert.ok(formatted.includes('╭') && formatted.includes('╰'));
  });

  await t.test('7. Confirmation Card Formatter for Phase 7 ASK flows formats tools and risk levels', () => {
    const card = formatConfirmationCard({
      toolName: 'filesystem.delete',
      riskLevel: 'high',
      permissionClasses: ['filesystem', 'delete'],
      activeMode: 'work',
      parameters: { path: '/tmp/test.txt' },
    });

    assert.ok(card.includes('ACTION CONFIRMATION REQUIRED'));
    assert.ok(card.includes('filesystem.delete'));
    assert.ok(card.includes('HIGH RISK'));
    assert.ok(card.includes('/tmp/test.txt'));
  });

  await t.test('8. Pre-registered Build Kit v2 stubs provide informative messages for future phases', () => {
    const voiceMsg = formatStubMessage(stubs.voice);
    assert.ok(voiceMsg.includes('MAAYA VOICE'));
    assert.ok(voiceMsg.includes('Phase 10'));
    assert.ok(voiceMsg.includes('Speech-to-Text'));

    const backupMsg = formatStubMessage(stubs.backup);
    assert.ok(backupMsg.includes('MAAYA BACKUP'));
    assert.ok(backupMsg.includes('Phase 12'));

    const costsMsg = formatStubMessage(stubs.costs);
    assert.ok(costsMsg.includes('MAAYA COSTS'));
    assert.ok(costsMsg.includes('Phase 12'));

    const setupMsg = formatStubMessage(stubs.setup);
    assert.ok(setupMsg.includes('MAAYA SETUP'));
    assert.ok(setupMsg.includes('Phase 14'));
  });

  await t.test('9. DECISIONS.md parser and renderer extract records and support search queries', () => {
    const decisionsPath = join(__dirname, '..', 'DECISIONS.md');
    const decisions = parseDecisionsFile(decisionsPath);

    assert.ok(decisions.length >= 8, `Expected at least 8 decisions, found ${decisions.length}`);
    const d1 = decisions.find((d) => d.id === 'D-001');
    assert.ok(d1, 'Found D-001 in DECISIONS.md');
    assert.equal(d1.title, 'Docker for infrastructure only');

    const searchResult = formatDecisionsList(decisions, 'D-001');
    assert.ok(searchResult.includes('D-001'));
    assert.ok(searchResult.includes('Docker for infrastructure only'));
  });

  await closePool();
});
