import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  getProactiveConfig,
  saveProactiveConfig,
  isProactiveEnabled,
  setProactiveEnabled,
  isCategoryEnabledForMode,
  setCategoryEnabled,
  DEFAULT_PROACTIVE_PREFERENCES,
} from '../packages/config/dist/index.js';
import {
  ProactiveNotificationRepository,
  RateLimiter,
} from '../packages/monitoring/dist/index.js';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://maaya:maaya_dev_pass@localhost:5434/maaya',
});

test.describe('Phase 11 — Wave 1: Monitoring Repository, Config & Rate Limiter Tests', () => {
  test.beforeEach(async () => {
    // Reset config to defaults
    saveProactiveConfig({
      enabled: false,
      categories: DEFAULT_PROACTIVE_PREFERENCES.categories,
      rateLimitPerHour: 3,
      cooldownMinutes: 1440,
      quietHours: { enabled: false, start: '22:00', end: '08:00' },
      weeklyDigest: { enabled: false, dayOfWeek: 0, hour: 18 },
    });
    // Clear notification table for test isolation
    const repo = new ProactiveNotificationRepository(pool);
    await repo.clearAll();
  });

  test.after(async () => {
    const repo = new ProactiveNotificationRepository(pool);
    await repo.clearAll();
    await pool.end();
  });

  test('1. Configuration defaults: proactive monitoring is OFF by default and strictly mode-gated', () => {
    // Must be off by default
    assert.strictEqual(isProactiveEnabled(), false, 'Proactive monitoring must be disabled by default');
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), false, 'Category checks return false when proactive is off');

    // Turn proactive ON
    setProactiveEnabled(true);
    assert.strictEqual(isProactiveEnabled(), true);

    // By default, commitments is enabled in work mode
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), true);
    // But NOT in personal or study modes!
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'personal'), false, 'Business monitoring disallowed in personal mode by default');
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'study'), false, 'Business monitoring disallowed in study mode by default');

    // Study flashcard reminders are opt-in and disabled by default
    assert.strictEqual(isCategoryEnabledForMode('study_flashcards', 'study'), false, 'Study flashcards must be opt-in');

    // Explicit opt-in for study flashcards
    setCategoryEnabled('study_flashcards', true, ['study']);
    assert.strictEqual(isCategoryEnabledForMode('study_flashcards', 'study'), true, 'Study flashcards active after explicit opt-in');
  });

  test('2. ProactiveNotificationRepository: persists notifications with audit provenance and tracks delivery state', async () => {
    const repo = new ProactiveNotificationRepository(pool);

    const created = await repo.saveNotification({
      ruleId: 'commitment_deadline_rule',
      category: 'commitments',
      evidenceType: 'commitment',
      evidenceId: 'c_test_001',
      title: 'Overdue Commitment: Rahul APK delivery',
      message: 'APK delivery for Rahul was due yesterday and is now 1 day overdue.',
      activeMode: 'work',
      priority: 'high',
    });

    assert.ok(created.id.startsWith('proact_'));
    assert.strictEqual(created.delivered, false);
    assert.strictEqual(created.ruleId, 'commitment_deadline_rule');
    assert.strictEqual(created.evidenceId, 'c_test_001');

    // Query undelivered
    const undelivered = await repo.getUndeliveredNotifications('work');
    assert.strictEqual(undelivered.length, 1);
    assert.strictEqual(undelivered[0].id, created.id);

    // Provenance check
    const prov = await repo.inspectProvenance(created.id);
    assert.ok(prov, 'Provenance record should exist');
    assert.strictEqual(prov.ruleId, 'commitment_deadline_rule');
    assert.strictEqual(prov.evidence.id, 'c_test_001');
    assert.strictEqual(prov.evidence.type, 'commitment');

    // Mark as delivered via CLI channel
    await repo.markAsDelivered(created.id, 'cli');

    const undeliveredAfter = await repo.getUndeliveredNotifications('work');
    assert.strictEqual(undeliveredAfter.length, 0);

    const lastTrigger = await repo.getLastTrigger('commitment_deadline_rule', 'c_test_001');
    assert.ok(lastTrigger);
    assert.strictEqual(lastTrigger.delivered, true);
    assert.strictEqual(lastTrigger.deliveryChannel, 'cli');
  });

  test('3. RateLimiter: deduplicates identical candidates in batch and enforces cooldown', async () => {
    const repo = new ProactiveNotificationRepository(pool);
    const limiter = new RateLimiter(repo, {
      maxPerHour: 3,
      cooldownMinutes: 60,
      quietHours: { enabled: false, start: '22:00', end: '08:00' },
    });

    const candidate = {
      ruleId: 'commitment_rule',
      category: 'commitments',
      evidenceType: 'commitment',
      evidenceId: 'c_100',
      title: 'Overdue Task',
      message: 'Task is overdue',
      activeMode: 'work',
      priority: 'medium',
    };

    const seenBatch = new Set();
    const now = new Date();

    // 1st candidate in batch: allowed
    const decision1 = await limiter.evaluate(candidate, now, seenBatch);
    assert.strictEqual(decision1.allowed, true);

    // 2nd identical candidate in same batch: blocked as duplicate
    const decision2 = await limiter.evaluate(candidate, now, seenBatch);
    assert.strictEqual(decision2.allowed, false);
    assert.strictEqual(decision2.reason, 'duplicate_candidate');

    // Save notification to trigger database-backed cooldown
    await repo.saveNotification(candidate);

    // Check cooldown with new batch
    const newBatch = new Set();
    const decisionCooldown = await limiter.evaluate(candidate, now, newBatch);
    assert.strictEqual(decisionCooldown.allowed, false);
    assert.strictEqual(decisionCooldown.reason, 'cooldown_active');

    // Escalation to urgent bypasses cooldown
    const urgentCandidate = { ...candidate, priority: 'urgent' };
    const decisionEscalated = await limiter.evaluate(urgentCandidate, now, new Set());
    assert.strictEqual(decisionEscalated.allowed, true, 'Urgent escalation should bypass cooldown');
  });

  test('4. RateLimiter: respects quiet hours and hourly rate limit caps', async () => {
    const repo = new ProactiveNotificationRepository(pool);
    const limiter = new RateLimiter(repo, {
      maxPerHour: 2,
      cooldownMinutes: 1,
      quietHours: { enabled: true, start: '22:00', end: '08:00' },
    });

    const candidate = (id) => ({
      ruleId: 'rule_general',
      category: 'commitments',
      evidenceType: 'commitment',
      evidenceId: `c_${id}`,
      title: `Notice ${id}`,
      message: `Details ${id}`,
      activeMode: 'work',
      priority: 'medium',
    });

    // Test during quiet hours: e.g. 23:30
    const quietTime = new Date('2026-10-28T23:30:00');
    const decisionQuiet = await limiter.evaluate(candidate('quiet_1'), quietTime, new Set());
    assert.strictEqual(decisionQuiet.allowed, false);
    assert.strictEqual(decisionQuiet.reason, 'quiet_hours');

    // Urgent bypasses quiet hours
    const urgentCandidate = { ...candidate('urgent_1'), priority: 'urgent' };
    const decisionUrgentQuiet = await limiter.evaluate(urgentCandidate, quietTime, new Set());
    assert.strictEqual(decisionUrgentQuiet.allowed, true);

    // Outside quiet hours: e.g. 14:00
    const dayTime = new Date('2026-10-28T14:00:00');
    // Save 2 notifications to reach maxPerHour (2)
    await repo.saveNotification(candidate('limit_1'));
    await repo.saveNotification(candidate('limit_2'));

    // 3rd notification should be blocked by rate limit
    const decisionRateLimited = await limiter.evaluate(candidate('limit_3'), dayTime, new Set());
    assert.strictEqual(decisionRateLimited.allowed, false);
    assert.strictEqual(decisionRateLimited.reason, 'rate_limit_exceeded');
  });
});

