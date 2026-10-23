import test from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool, DatabaseMigrator } from '@maaya/memory';
import {
  NaturalLanguageEntityExtractor,
  ClientRepository,
  ProjectRepository,
  CommitmentRepository,
  FinanceRepository,
  BusinessMetricsProvider,
  BusinessContextService,
  BusinessDomainAccessError,
  StatusHistoryLogger,
} from '@maaya/business';
import { AssumptionRiskAnalyzer } from '@maaya/agent';

test('Phase 6 — Business Operating System & Operational Context Tests', async (t) => {
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);
  await migrator.migrate();

  const historyLogger = new StatusHistoryLogger(pool);
  const clientRepo = new ClientRepository(pool, historyLogger);
  const projectRepo = new ProjectRepository(pool, historyLogger);
  const commitmentRepo = new CommitmentRepository(pool, historyLogger);
  const financeRepo = new FinanceRepository(pool, historyLogger);
  const metricsProvider = new BusinessMetricsProvider(pool, projectRepo, commitmentRepo, financeRepo);
  const extractor = new NaturalLanguageEntityExtractor();
  const bizService = new BusinessContextService(pool);

  t.after(async () => {
    await closePool();
  });

  await t.test('1. Natural Language Extraction: Rahul Hinglish example with ambiguous financial confirmation', () => {
    const input = 'Rahul ko kal call karna hai aur website ka remaining 15k payment bhi discuss karna hai.';
    const refDate = new Date('2026-10-24T10:00:00Z');
    const result = extractor.extract(input, { referenceDate: refDate });

    assert.equal(result.person, 'Rahul');
    assert.equal(result.action, 'call');
    assert.equal(result.dueRaw, 'tomorrow');
    assert.ok(result.due instanceof Date);
    assert.equal(result.amount, 15000);
    assert.equal(result.currency, 'INR');
    assert.equal(result.topic, 'website payment');
    assert.equal(result.followUpRequired, true);
    assert.equal(result.status, 'pending');
    assert.equal(result.isFinancialAmbiguous, true);
    assert.ok(result.confirmationPrompt && result.confirmationPrompt.includes('₹15,000'));
  });

  await t.test('2. Natural Language Extraction: APK commitment example without ambiguity', () => {
    const input = "I'll send Client X the APK tomorrow";
    const refDate = new Date('2026-10-24T10:00:00Z');
    const result = extractor.extract(input, { referenceDate: refDate });

    assert.equal(result.person, 'Client X');
    assert.equal(result.action, 'send APK');
    assert.equal(result.dueRaw, 'tomorrow');
    assert.equal(result.topic, 'APK');
    assert.equal(result.amount, undefined);
    assert.equal(result.isFinancialAmbiguous, false);
    assert.equal(result.followUpRequired, true);
  });

  await t.test("3. Client & Requirement: Answer 'What was Client X's last requirement?' with status and timestamp", async () => {
    const client = await clientRepo.createClient({
      name: `Test Client ${Date.now()}`,
      company: 'Acme Software',
      email: 'client@acme.com',
    });

    // Add first requirement
    await clientRepo.createRequirement({
      clientId: client.id,
      title: 'Initial Figma mockups',
      description: 'Design mockups for user onboarding',
      status: 'accepted',
    });

    // Small delay to ensure timestamp progression
    await new Promise((r) => setTimeout(r, 50));

    // Add second requirement
    const req2 = await clientRepo.createRequirement({
      clientId: client.id,
      title: 'Production APK build with push notifications',
      description: 'Deliver signed APK release for Android store submission',
      status: 'draft',
    });

    // Query latest requirement by client name or ID
    const latest = await clientRepo.getLatestRequirementForClient(client.name);
    assert.ok(latest, 'Latest requirement should be found');
    assert.equal(latest.id, req2.id);
    assert.equal(latest.title, 'Production APK build with push notifications');
    assert.equal(latest.status, 'draft');
    assert.ok(latest.createdAt instanceof Date);
  });

  await t.test('4. Task Dependency Graph & Auto-Unblocking: Tasks blocked by dependencies auto-unblock on completion', async () => {
    const project = await projectRepo.createProject({
      name: `Dependency Project ${Date.now()}`,
      overview: 'Project testing task dependency graph',
      budget: 50000,
    });

    const task1 = await projectRepo.createTask({
      projectId: project.id,
      title: 'Setup PostgreSQL schema & migrations',
      status: 'in_progress',
    });

    // Task 2 depends on Task 1
    const task2 = await projectRepo.createTask({
      projectId: project.id,
      title: 'Implement API controllers',
      blockedBy: [task1.id],
      status: 'todo',
    });

    // Task 2 should be automatically flagged as blocked because Task 1 is not done
    assert.equal(task2.status, 'blocked');

    // getBlockingTasks should list task1 as a blocker
    const blockers = await projectRepo.getBlockingTasks(project.id);
    const hasTask1 = blockers.some((t) => t.id === task1.id);
    assert.ok(hasTask1, 'Task 1 must be detected as a blocking task');

    // Complete task 1
    await projectRepo.updateTaskStatus(task1.id, 'done', { reason: 'Migrations complete' });

    // Verify task 2 was automatically unblocked to 'todo'
    const updatedTask2 = await projectRepo.getTask(task2.id);
    assert.ok(updatedTask2);
    assert.equal(updatedTask2.status, 'todo', 'Task 2 should auto-unblock to todo');
  });

  await t.test('5. Commitment Tracker & Overdue Detection: Overdue commitments detected and marked missed', async () => {
    const pastDate = new Date(Date.now() - 48 * 60 * 60 * 1000); // 2 days ago

    const overdueComm = await commitmentRepo.createCommitment({
      title: 'Send contract review to Partner',
      action: 'email contract',
      person: 'Partner Bob',
      dueAt: pastDate,
      status: 'pending',
    });

    const overdues = await commitmentRepo.getOverdueCommitments();
    const found = overdues.find((c) => c.id === overdueComm.id);
    assert.ok(found, 'Overdue commitment must be detected');

    // Automatically mark missed
    await commitmentRepo.markOverdueCommitments();

    const refreshed = await commitmentRepo.getCommitment(overdueComm.id);
    assert.ok(refreshed);
    assert.equal(refreshed.status, 'missed');
  });

  await t.test('6. Lightweight Financial Context & Confirmation Step: Ambiguous amounts require confirmation', async () => {
    const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // Create an unconfirmed receivable
    const unconfirmed = await financeRepo.createReceivable({
      title: 'Consulting milestone 1',
      amount: 15000,
      dueDate,
      isConfirmed: false,
    });

    assert.equal(unconfirmed.isConfirmed, false);

    let summary = await financeRepo.getFinancialSummary();
    assert.ok(summary.unconfirmedCount >= 1);

    // Confirm it
    const confirmed = await financeRepo.confirmReceivable(unconfirmed.id);
    assert.ok(confirmed);
    assert.equal(confirmed.isConfirmed, true);

    summary = await financeRepo.getFinancialSummary();
    assert.ok(summary.totalReceivables >= 15000);
  });

  await t.test('7. Mode & Domain Isolation: Business entities strictly work-domain and forbidden in personal/study', async () => {
    // Attempting access in 'personal' mode throws BusinessDomainAccessError
    await assert.rejects(
      async () => {
        await bizService.getClients('personal');
      },
      (err) => err instanceof BusinessDomainAccessError && err.requestedMode === 'personal'
    );

    // Attempting access in 'study' mode throws BusinessDomainAccessError
    await assert.rejects(
      async () => {
        await bizService.getProjects('study');
      },
      (err) => err instanceof BusinessDomainAccessError && err.requestedMode === 'study'
    );

    // Access in 'work' mode succeeds cleanly
    const clients = await bizService.getClients('work');
    assert.ok(Array.isArray(clients));
  });

  await t.test('8. Status Change History Logging: All transitions carry audit trail with timestamp and actor', async () => {
    const project = await projectRepo.createProject({
      name: `Audit Project ${Date.now()}`,
    });

    await projectRepo.updateProjectStatus(project.id, 'active', {
      reason: 'Kickoff meeting held',
      actor: 'harsh',
    });

    await projectRepo.updateProjectStatus(project.id, 'completed', {
      reason: 'Delivered all deliverables',
      actor: 'harsh',
    });

    const history = await historyLogger.getHistoryForEntity(project.id, 'project');
    assert.ok(history.length >= 2, 'History must contain status change records');

    const last = history[history.length - 1];
    assert.equal(last.entityId, project.id);
    assert.equal(last.newStatus, 'completed');
    assert.equal(last.actor, 'harsh');
    assert.ok(last.changedAt instanceof Date);
  });

  await t.test("9. Operational Metrics Bridge: Feeds Phase 5's AssumptionRiskAnalyzer opposition logic", async () => {
    const analyzer = new AssumptionRiskAnalyzer();

    // Query live operational metrics from business DB
    const metrics = await metricsProvider.getOperationalMetrics();
    assert.ok(typeof metrics.activeProjects === 'number');
    assert.ok(typeof metrics.overdueFollowUps === 'number');
    assert.ok(typeof metrics.blockingTasksCount === 'number');

    // Simulate high active load to test Phase 5 opposition integration
    const simulatedMetrics = {
      ...metrics,
      activeProjects: 4,
      overdueFollowUps: 3,
      pendingReceivables: 25000,
    };

    const report = analyzer.analyze(
      {
        intent: 'decision_proposal',
        category: 'new_project',
        stakes: 'high',
        proposalSummary: 'Accept new high-stakes client project immediately',
        assumptions: ['Bandwidth is available for an additional project.'],
      },
      [],
      simulatedMetrics
    );

    // Verified: Contradicts bandwidth assumption and raises risk due to live business metrics
    const bandwidthAssumption = report.assumptions.find((a) => a.assumption.includes('Bandwidth'));
    assert.ok(bandwidthAssumption);
    assert.equal(bandwidthAssumption.status, 'contradicted');
    assert.ok(report.risks.some((r) => r.includes('bandwidth fragmentation')));
  });
});
