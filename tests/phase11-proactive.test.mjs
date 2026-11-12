/**
 * Comprehensive Automated Verification Suite for Phase 11: Proactive Intelligence
 * Verifies every Definition-of-Done criterion with empirical proof.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  setProactiveEnabled,
  isProactiveEnabled,
  saveProactiveConfig,
  setCategoryEnabled,
  isCategoryEnabledForMode,
  DEFAULT_PROACTIVE_PREFERENCES,
} from '../packages/config/dist/index.js';
import {
  ProactiveEngine,
  ProactiveNotificationRepository,
  NotificationDispatcher,
  CommitmentDetectionRule,
  FinancialReceivableRule,
  TaskBlockerDetectionRule,
  DecisionConflictDetectionRule,
  StudyFlashcardDetectionRule,
  WeeklyDigestRule,
} from '../packages/monitoring/dist/index.js';
import {
  CommitmentRepository,
  FinanceRepository,
  ProjectRepository,
} from '../packages/business/dist/index.js';
import { StudyCardRepository } from '../packages/study/dist/index.js';
import { PermissionEngine } from '../packages/security/dist/index.js';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://maaya:maaya_dev_pass@localhost:5434/maaya',
});

test.describe('Phase 11 — Proactive Intelligence Definition of Done Verification', () => {
  let repo;
  let engine;

  test.beforeEach(async () => {
    saveProactiveConfig({
      enabled: true,
      categories: {
        ...DEFAULT_PROACTIVE_PREFERENCES.categories,
        commitments: { enabled: true, modeScope: ['work'], thresholds: { warningHours: 24 } },
        financials: { enabled: true, modeScope: ['work'], thresholds: { overdueDays: 30, minAmount: 50000 } },
        tasks: { enabled: true, modeScope: ['work'], thresholds: { stalledProjectDays: 14 } },
        decisions: { enabled: true, modeScope: ['work'], thresholds: { similarityThreshold: 0.1 } },
        study_flashcards: { enabled: false, modeScope: ['study'], thresholds: { maxCards: 10 } },
        weekly_digest: { enabled: false, modeScope: ['work'], thresholds: {} },
      },
      rateLimitPerHour: 100,
      cooldownMinutes: 60,
      quietHours: { enabled: false, start: '22:00', end: '08:00' },
    });

    repo = new ProactiveNotificationRepository(pool);
    await repo.clearAll();

    engine = new ProactiveEngine(pool, repo);
    engine.registerRule(new CommitmentDetectionRule(pool));
    engine.registerRule(new FinancialReceivableRule(pool));
    engine.registerRule(new TaskBlockerDetectionRule(pool));
    engine.registerRule(new DecisionConflictDetectionRule(pool));
    engine.registerRule(new StudyFlashcardDetectionRule(pool));
    engine.registerRule(new WeeklyDigestRule(pool));
  });

  test.after(async () => {
    await repo.clearAll();
    await pool.end();
  });

  // DoD 1
  test('DoD 1: Overdue commitment produces exactly one explainable notification, not a flood', async () => {
    const commRepo = new CommitmentRepository(pool);
    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000); // 2 days ago

    const comm = await commRepo.createCommitment({
      title: 'Submit APK Build to Rahul',
      action: 'Deliver Android build',
      person: 'Rahul',
      dueAt: pastDue,
    });

    // 1st Scan: Should produce exactly 1 notification
    const summary1 = await engine.evaluateAll({ mode: 'work' });
    const targetNotifs1 = summary1.notifications.filter((n) => n.evidenceId === comm.id);
    assert.strictEqual(targetNotifs1.length, 1, 'Initial scan must generate exactly one notification');
    assert.ok(targetNotifs1[0].message.includes('Rahul'));
    assert.ok(targetNotifs1[0].message.includes('overdue'));
    assert.strictEqual(targetNotifs1[0].evidenceType, 'commitment');

    // 2nd Scan immediately after: Must be suppressed by cooldown (not a flood!)
    const summary2 = await engine.evaluateAll({ mode: 'work' });
    const targetNotifs2 = summary2.notifications.filter((n) => n.evidenceId === comm.id);
    assert.strictEqual(targetNotifs2.length, 0, 'Subsequent scan must not produce a flood of duplicate alerts');
    assert.ok(summary2.filteredByCooldown >= 1, 'Should filter duplicate entity by cooldown');

    // 3rd Scan immediately after: Still 0 duplicate notifications
    const summary3 = await engine.evaluateAll({ mode: 'work' });
    const targetNotifs3 = summary3.notifications.filter((n) => n.evidenceId === comm.id);
    assert.strictEqual(targetNotifs3.length, 0);
  });

  // DoD 2
  test('DoD 2: Disabling a monitoring category stops those notifications without affecting others', async () => {
    const commRepo = new CommitmentRepository(pool);
    const finRepo = new FinanceRepository(pool);

    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const comm = await commRepo.createCommitment({
      title: 'Client Review Meeting',
      action: 'Review meeting',
      dueAt: pastDue,
    });

    const recv = await finRepo.createReceivable({
      title: 'Website Redesign',
      amount: 60000,
      currency: 'INR',
      dueDate: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
    });

    // Disable financials category
    setCategoryEnabled('financials', false);
    assert.strictEqual(isCategoryEnabledForMode('financials', 'work'), false);
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), true);

    const summary = await engine.evaluateAll({ mode: 'work' });

    // Financial notification must NOT be generated
    const finNotif = summary.notifications.find((n) => n.evidenceId === recv.id);
    assert.strictEqual(finNotif, undefined, 'Disabled financial category must not produce notifications');

    // Commitment notification MUST still be generated
    const commNotif = summary.notifications.find((n) => n.evidenceId === comm.id);
    assert.ok(commNotif, 'Enabled commitment category must continue producing notifications');
  });

  // DoD 3
  test('DoD 3: Every notification is traceable to specific evidence via the audit log', async () => {
    const notif = await repo.saveNotification({
      ruleId: 'commitment_deadline_rule',
      category: 'commitments',
      evidenceType: 'commitment',
      evidenceId: 'c_audit_test_99',
      title: 'Overdue Follow-up',
      message: 'Follow-up is overdue by 2 days.',
      activeMode: 'work',
      priority: 'high',
    });

    const provenance = await repo.inspectProvenance(notif.id);
    assert.ok(provenance, 'Audit provenance record must exist');
    assert.strictEqual(provenance.notificationId, notif.id);
    assert.strictEqual(provenance.ruleId, 'commitment_deadline_rule');
    assert.strictEqual(provenance.category, 'commitments');
    assert.strictEqual(provenance.evidence.type, 'commitment');
    assert.strictEqual(provenance.evidence.id, 'c_audit_test_99');
    assert.strictEqual(provenance.activeMode, 'work');
    assert.strictEqual(provenance.delivered, false);
    assert.ok(provenance.createdAt instanceof Date);
  });

  // DoD 4
  test('DoD 4: Proactive monitoring is limited to work by default; other modes need explicit opt-in', async () => {
    // 1. By default, work mode allows business rules
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), true);
    assert.strictEqual(isCategoryEnabledForMode('financials', 'work'), true);
    assert.strictEqual(isCategoryEnabledForMode('tasks', 'work'), true);

    // 2. Personal mode disallows all business rules by default
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'personal'), false);
    assert.strictEqual(isCategoryEnabledForMode('financials', 'personal'), false);
    assert.strictEqual(isCategoryEnabledForMode('tasks', 'personal'), false);

    // 3. Study mode disallows business rules and study flashcards is off by default
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'study'), false);
    assert.strictEqual(isCategoryEnabledForMode('study_flashcards', 'study'), false, 'Study flashcards must be opt-in');

    // 4. In personal mode, engine evaluates 0 rules
    const personalSummary = await engine.evaluateAll({ mode: 'personal' });
    assert.strictEqual(personalSummary.rulesEvaluated, 0, 'No work rules can evaluate in personal mode');
    assert.strictEqual(personalSummary.persistedCount, 0);

    // 5. Explicit opt-in for study mode flashcards
    setCategoryEnabled('study_flashcards', true, ['study']);
    assert.strictEqual(isCategoryEnabledForMode('study_flashcards', 'study'), true);

    const studySummary = await engine.evaluateAll({ mode: 'study' });
    assert.strictEqual(studySummary.rulesEvaluated, 1, 'Only opted-in study rules can evaluate in study mode');
  });

  // DoD 5
  test('DoD 5: Weekly digest reminder is opt-in and obeys rate limits and cooldowns', async () => {
    const rule = new WeeklyDigestRule(pool);

    // 1. Off by default
    saveProactiveConfig({
      weeklyDigest: { enabled: false, dayOfWeek: 0, hour: 18 },
    });
    const offRes = await rule.evaluate({ mode: 'work', now: new Date('2026-10-25T18:00:00') });
    assert.strictEqual(offRes.triggered, false, 'Weekly digest must not trigger when opt-in is false');

    // 2. Enable opt-in
    saveProactiveConfig({
      weeklyDigest: { enabled: true, dayOfWeek: 0, hour: 18 },
    });
    const sunday = new Date('2026-10-25T18:00:00'); // Sunday (day 0)
    const onRes = await rule.evaluate({ mode: 'work', now: sunday });
    assert.strictEqual(onRes.triggered, true);
    assert.strictEqual(onRes.notifications.length, 1);
    assert.strictEqual(onRes.notifications[0].evidenceType, 'digest');

    // Save to trigger cooldown
    await repo.saveNotification(onRes.notifications[0]);

    // Second evaluation on same Sunday: rate limiter cooldown suppresses duplicate reminder
    const limiter = engine.getRateLimiter();
    const decision = await limiter.evaluate(onRes.notifications[0], sunday, new Set());
    assert.strictEqual(decision.allowed, false, 'Cooldown must suppress duplicate weekly digest reminders');
    assert.strictEqual(decision.reason, 'cooldown_active');
  });
});
