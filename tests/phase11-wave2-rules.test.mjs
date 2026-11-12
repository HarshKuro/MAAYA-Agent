import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  setProactiveEnabled,
  saveProactiveConfig,
  setCategoryEnabled,
  DEFAULT_PROACTIVE_PREFERENCES,
} from '../packages/config/dist/index.js';
import {
  ProactiveEngine,
  ProactiveNotificationRepository,
  CommitmentDetectionRule,
  FinancialReceivableRule,
  TaskBlockerDetectionRule,
  DecisionConflictDetectionRule,
  StudyFlashcardDetectionRule,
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

test.describe('Phase 11 — Wave 2: Detection Rules Engine Tests', () => {
  let repo;
  let engine;

  test.beforeEach(async () => {
    // Reset config
    saveProactiveConfig({
      enabled: true,
      categories: {
        ...DEFAULT_PROACTIVE_PREFERENCES.categories,
        commitments: { enabled: true, modeScope: ['work'], thresholds: { warningHours: 24 } },
        financials: { enabled: true, modeScope: ['work'], thresholds: { overdueDays: 30, minAmount: 50000 } },
        tasks: { enabled: true, modeScope: ['work'], thresholds: { stalledProjectDays: 14 } },
        decisions: { enabled: true, modeScope: ['work'], thresholds: { similarityThreshold: 0.2 } },
        study_flashcards: { enabled: true, modeScope: ['study'], thresholds: { maxCards: 10 } },
      },
      rateLimitPerHour: 10,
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
  });

  test.after(async () => {
    await repo.clearAll();
    await pool.end();
  });

  test('1. CommitmentDetectionRule: detects overdue commitments and approaching deadlines with explainable citations', async () => {
    const commRepo = new CommitmentRepository(pool);
    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000); // 2 days ago
    const upcoming = new Date(Date.now() + 5 * 60 * 60 * 1000); // 5 hours from now

    const overdueComm = await commRepo.createCommitment({
      title: 'Submit APK Build',
      action: 'Deliver Android build to Rahul',
      person: 'Rahul',
      dueAt: pastDue,
    });

    const upcomingComm = await commRepo.createCommitment({
      title: 'Client Demo Call',
      action: 'Present sprint progress',
      person: 'Priya',
      dueAt: upcoming,
    });

    const rule = new CommitmentDetectionRule(pool, commRepo);
    const result = await rule.evaluate({ mode: 'work', now: new Date() });

    assert.strictEqual(result.triggered, true);
    assert.ok(result.notifications.length >= 2);

    const overdueNotif = result.notifications.find((n) => n.evidenceId === overdueComm.id);
    assert.ok(overdueNotif);
    assert.strictEqual(overdueNotif.evidenceType, 'commitment');
    assert.strictEqual(overdueNotif.priority, 'high');
    assert.ok(overdueNotif.message.includes('Rahul'));
    assert.ok(overdueNotif.message.includes('overdue'));

    const upcomingNotif = result.notifications.find((n) => n.evidenceId === upcomingComm.id);
    assert.ok(upcomingNotif);
    assert.strictEqual(upcomingNotif.priority, 'medium');
    assert.ok(upcomingNotif.message.includes('Client Demo Call'));
  });

  test('2. FinancialReceivableRule: permission-aware gating and strict mode isolation', async () => {
    const finRepo = new FinanceRepository(pool);
    const pastDueDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000); // 40 days ago

    const recv = await finRepo.createReceivable({
      title: 'Mobile App Milestone 1',
      amount: 75000,
      currency: 'INR',
      dueDate: pastDueDate,
    });

    const rule = new FinancialReceivableRule(pool, finRepo);

    // Test in work mode with permission engine
    const permEngine = new PermissionEngine();
    const workResult = await rule.evaluate({
      mode: 'work',
      now: new Date(),
      permissionEngine: permEngine,
      thresholds: { overdueDays: 30, minAmount: 50000 },
    });

    assert.strictEqual(workResult.triggered, true);
    const notif = workResult.notifications.find((n) => n.evidenceId === recv.id);
    assert.ok(notif);
    assert.strictEqual(notif.evidenceType, 'receivable');
    assert.ok(notif.message.includes('75000 INR'));

    // Test in personal mode: strictly denied by mode policy
    const personalResult = await rule.evaluate({
      mode: 'personal',
      now: new Date(),
      permissionEngine: permEngine,
    });
    assert.strictEqual(personalResult.triggered, false, 'Financial rule must never trigger in personal mode');
    assert.strictEqual(personalResult.notifications.length, 0);

    // Test when financial permission is denied by custom rule in PermissionEngine
    const restrictedEngine = new PermissionEngine({
      customRules: [
        {
          toolName: 'business.finance.scan',
          action: 'DENIED',
          permissionClasses: ['FINANCIAL'],
          description: 'Disallow financial inspection',
        },
      ],
    });
    const deniedResult = await rule.evaluate({
      mode: 'work',
      now: new Date(),
      permissionEngine: restrictedEngine,
    });
    assert.strictEqual(deniedResult.triggered, false, 'Denied permission must prevent financial scan');
  });

  test('3. TaskBlockerDetectionRule: detects unblocked ready tasks and stalled projects', async () => {
    const projRepo = new ProjectRepository(pool);

    const project = await projRepo.createProject({
      name: 'E-Commerce Platform',
      status: 'active',
    });

    // Create prerequisite task that is already done
    const taskPrereq = await projRepo.createTask({
      projectId: project.id,
      title: 'Setup Database',
      status: 'done',
    });

    // Create dependent task that was marked blocked by taskPrereq
    const taskBlocked = await projRepo.createTask({
      projectId: project.id,
      title: 'Implement API Routes',
      status: 'blocked',
      blockedBy: [taskPrereq.id],
    });

    const rule = new TaskBlockerDetectionRule(pool, projRepo);
    const result = await rule.evaluate({ mode: 'work', now: new Date() });

    assert.strictEqual(result.triggered, true);
    const unblockedNotif = result.notifications.find((n) => n.evidenceId === taskBlocked.id);
    assert.ok(unblockedNotif, 'Should identify ready task whose blocker is completed');
    assert.strictEqual(unblockedNotif.priority, 'high');
    assert.ok(unblockedNotif.message.includes('now unblocked and ready for execution'));
  });

  test('4. DecisionConflictDetectionRule: detects contradictions between recent and established decisions', async () => {
    // Insert an established decision from 3 days ago: "We decided to use PostgreSQL for data persistence."
    const priorId = `dec_prior_${Date.now()}`;
    await pool.query(`
      INSERT INTO memories (id, domain, type, content, importance, confidence, source, created_at, updated_at)
      VALUES ($1, 'work', 'decision', 'We decided to use PostgreSQL for relational data persistence.', 0.9, 1.0, 'conversation', NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days')
    `, [priorId]);

    // Insert a new decision from 1 hour ago: "We will switch to MongoDB instead of PostgreSQL."
    const recentId = `dec_recent_${Date.now()}`;
    await pool.query(`
      INSERT INTO memories (id, domain, type, content, importance, confidence, source, created_at, updated_at)
      VALUES ($1, 'work', 'decision', 'We will switch to MongoDB instead of PostgreSQL for data storage.', 0.9, 1.0, 'conversation', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour')
    `, [recentId]);

    const rule = new DecisionConflictDetectionRule(pool);
    const result = await rule.evaluate({ mode: 'work', now: new Date(), thresholds: { similarityThreshold: 0.1 } });

    assert.strictEqual(result.triggered, true);
    const conflictNotif = result.notifications.find((n) => n.evidenceId === recentId);
    assert.ok(conflictNotif, 'Should identify contradiction with established decision');
    assert.strictEqual(conflictNotif.evidenceType, 'decision');
    assert.ok(conflictNotif.message.includes('contradicts earlier established decision'));
  });

  test('5. StudyFlashcardDetectionRule: strictly mode-gated to study and requires opt-in', async () => {
    const studyRepo = new StudyCardRepository(pool);

    // Create a subject and a due study card
    const uniqueSubjectName = `Quantum Mechanics ${Date.now()}`;
    const subjRes = await pool.query(`
      INSERT INTO study_subjects (id, name, description)
      VALUES ($1, $2, $3) RETURNING id
    `, [`subj_${Date.now()}`, uniqueSubjectName, 'Physics basics']);
    const subjId = subjRes.rows[0].id;

    const card = await studyRepo.createCard({
      subjectId: subjId,
      front: 'What is wave-particle duality?',
      back: 'Matter and light exhibit behaviors of both waves and particles.',
      dueDate: new Date(Date.now() - 10000), // Due in the past
    });

    const rule = new StudyFlashcardDetectionRule(pool, studyRepo);

    // In work mode: rule returns 0
    const workResult = await rule.evaluate({ mode: 'work', now: new Date() });
    assert.strictEqual(workResult.triggered, false);

    // In study mode: triggers notification
    const studyResult = await rule.evaluate({ mode: 'study', now: new Date() });
    assert.strictEqual(studyResult.triggered, true);
    assert.strictEqual(studyResult.notifications.length, 1);
    assert.strictEqual(studyResult.notifications[0].evidenceType, 'study_card');
    assert.strictEqual(studyResult.notifications[0].activeMode, 'study');
    assert.ok(studyResult.notifications[0].message.includes('wave-particle duality'));
  });

  test('6. ProactiveEngine.evaluateAll: end-to-end evaluation with rate limiter and global opt-in checks', async () => {
    // 1. When globally disabled, evaluateAll does not run any rules
    setProactiveEnabled(false);
    const disabledSummary = await engine.evaluateAll({ mode: 'work' });
    assert.strictEqual(disabledSummary.rulesEvaluated, 0);
    assert.strictEqual(disabledSummary.persistedCount, 0);

    // 2. Enable globally
    setProactiveEnabled(true);
    const enabledSummary = await engine.evaluateAll({ mode: 'work' });
    assert.ok(enabledSummary.rulesEvaluated > 0, 'Should evaluate registered work rules');

    // 3. Second run immediately after: cooldown should prevent duplicate notification persistence
    const secondSummary = await engine.evaluateAll({ mode: 'work' });
    assert.strictEqual(secondSummary.persistedCount, 0, 'Cooldown must suppress duplicate firings on subsequent scan');
    assert.ok(secondSummary.filteredByCooldown > 0, 'Entities should be filtered by cooldown');
  });
});
