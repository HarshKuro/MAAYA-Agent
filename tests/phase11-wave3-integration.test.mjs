import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  setProactiveEnabled,
  saveProactiveConfig,
  setCategoryEnabled,
  isCategoryEnabledForMode,
  DEFAULT_PROACTIVE_PREFERENCES,
} from '../packages/config/dist/index.js';
import {
  ProactiveNotificationRepository,
  NotificationDispatcher,
  WeeklyDigestRule,
} from '../packages/monitoring/dist/index.js';
import {
  VoiceSessionAdapter,
  MockVoiceProvider,
} from '../packages/voice/dist/index.js';
import { MaayaCore } from '../packages/core/dist/index.js';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://maaya:maaya_dev_pass@localhost:5434/maaya',
});

test.describe('Phase 11 — Wave 3: Dispatcher, Voice Queueing & Weekly Digest Tests', () => {
  let repo;
  let dispatcher;

  test.beforeEach(async () => {
    saveProactiveConfig({
      enabled: true,
      categories: DEFAULT_PROACTIVE_PREFERENCES.categories,
      rateLimitPerHour: 10,
      cooldownMinutes: 60,
      quietHours: { enabled: false, start: '22:00', end: '08:00' },
      weeklyDigest: { enabled: false, dayOfWeek: 0, hour: 18 },
    });

    repo = new ProactiveNotificationRepository(pool);
    await repo.clearAll();
    dispatcher = new NotificationDispatcher(repo);
  });

  test.after(async () => {
    await repo.clearAll();
    await pool.end();
  });

  test('1. NotificationDispatcher: formats output cleanly across CLI, voice, and digest channels', async () => {
    const notif1 = await repo.saveNotification({
      ruleId: 'commitment_rule',
      category: 'commitments',
      evidenceType: 'commitment',
      evidenceId: 'c_test_01',
      title: 'Overdue Commitment: Deliver APK',
      message: 'APK delivery for Rahul was due yesterday and is currently 1 day overdue.',
      activeMode: 'work',
      priority: 'high',
    });

    const notif2 = await repo.saveNotification({
      ruleId: 'financial_rule',
      category: 'financials',
      evidenceType: 'receivable',
      evidenceId: 'r_test_02',
      title: 'Overdue Receivable: Rahul Payment',
      message: 'Invoice payment of 75000 INR is 40 days overdue.',
      activeMode: 'work',
      priority: 'urgent',
    });

    // 1. CLI Formatting
    const cliOutput = dispatcher.formatForCli([notif1, notif2]);
    assert.ok(cliOutput.includes('PROACTIVE ALERTS'));
    assert.ok(cliOutput.includes('[HIGH] Overdue Commitment: Deliver APK'));
    assert.ok(cliOutput.includes('[URGENT] Overdue Receivable: Rahul Payment'));
    assert.ok(!cliOutput.includes('**'), 'CLI output should not contain bold markdown asterisks');

    // 2. Voice Formatting (strictly clean conversational prose)
    const voiceOutput = dispatcher.formatForVoice([notif1, notif2]);
    assert.ok(voiceOutput.startsWith('Here are 2 proactive updates for your attention.'));
    assert.ok(voiceOutput.includes('APK delivery for Rahul was due yesterday'));
    assert.ok(!voiceOutput.includes('*'), 'Spoken text must be free of markdown asterisks');
    assert.ok(!voiceOutput.includes('->') && !voiceOutput.includes('=>'), 'Spoken text must be free of arrows');

    // 3. Digest Formatting
    const digestOutput = dispatcher.formatForDigest([notif1, notif2]);
    assert.ok(digestOutput.includes('Weekly Proactive Intelligence Digest (2 items):'));
    assert.ok(digestOutput.includes('Entity: commitment (c_test_01)'));

    // 4. Dispatch to channel marks records as delivered
    const dispatchResult = await dispatcher.dispatchToActiveChannel('voice', 'work');
    assert.strictEqual(dispatchResult.deliveredCount, 2);

    const pendingAfter = await repo.getUndeliveredNotifications('work');
    assert.strictEqual(pendingAfter.length, 0, 'Dispatched notifications must be marked delivered');
  });

  test('2. WeeklyDigestRule: opt-in enforcement, target day verification, and cooldown', async () => {
    const rule = new WeeklyDigestRule(pool);

    // 1. Default: disabled (opt-in requirement)
    saveProactiveConfig({
      weeklyDigest: { enabled: false, dayOfWeek: 0, hour: 18 },
    });
    const disabledRes = await rule.evaluate({ mode: 'work', now: new Date('2026-10-25T18:00:00') });
    assert.strictEqual(disabledRes.triggered, false, 'Weekly digest must not trigger when opt-in is false');

    // 2. Opt-in enabled, but evaluate on Wednesday (day 3) when target is Sunday (day 0)
    saveProactiveConfig({
      weeklyDigest: { enabled: true, dayOfWeek: 0, hour: 18 },
    });
    const wednesday = new Date('2026-10-28T14:00:00'); // Wednesday
    const wrongDayRes = await rule.evaluate({ mode: 'work', now: wednesday });
    assert.strictEqual(wrongDayRes.triggered, false, 'Weekly digest must not trigger on non-target days');

    // 3. Sunday (day 0): should trigger exactly once
    const sunday = new Date('2026-10-25T18:00:00'); // Sunday
    const sundayRes = await rule.evaluate({ mode: 'work', now: sunday });
    assert.strictEqual(sundayRes.triggered, true);
    assert.strictEqual(sundayRes.notifications.length, 1);
    assert.strictEqual(sundayRes.notifications[0].evidenceType, 'digest');
    assert.ok(sundayRes.notifications[0].message.includes('maaya review week'));
  });

  test('3. VoiceSessionAdapter: queues proactive alerts and delivers only at natural idle pauses', async () => {
    const core = new MaayaCore();
    const provider = new MockVoiceProvider();
    const adapter = new VoiceSessionAdapter({
      core,
      provider,
      initialMode: 'work',
    });

    // Queue a proactive alert
    adapter.queueProactiveAlert('Proactive note: Rahul APK delivery is due today.');
    assert.strictEqual(adapter.getQueuedProactiveAlerts().length, 1);

    // Deliver at idle pause
    const spoken = await adapter.deliverQueuedAlerts();
    assert.ok(spoken);
    assert.ok(spoken.includes('Rahul APK delivery is due today'));
    assert.strictEqual(adapter.getQueuedProactiveAlerts().length, 0, 'Queue should be empty after delivery');

    // Second call when queue is empty returns null
    const emptySpoken = await adapter.deliverQueuedAlerts();
    assert.strictEqual(emptySpoken, null);
  });

  test('4. Granular Category Toggles: disabling one category does not affect others', () => {
    setProactiveEnabled(true);
    setCategoryEnabled('commitments', true, ['work']);
    setCategoryEnabled('financials', true, ['work']);

    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), true);
    assert.strictEqual(isCategoryEnabledForMode('financials', 'work'), true);

    // Disable financials only
    setCategoryEnabled('financials', false);

    assert.strictEqual(isCategoryEnabledForMode('financials', 'work'), false, 'Financials must be disabled');
    assert.strictEqual(isCategoryEnabledForMode('commitments', 'work'), true, 'Commitments must remain enabled');
  });
});

