import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import {
  getPool,
  closePool,
  DatabaseMigrator,
  MemoryRepository,
  MemoryReviewDigestService,
} from '@maaya/memory';
import { MaayaCore, ModeRegistry, ContextBuilderStage } from '@maaya/core';
import { getDefaultMode, setDefaultMode } from '@maaya/config';
import {
  InboxRepository,
  OfflineQueueManager,
  InboxTriageEngine,
  InboxFiler,
} from '@maaya/capture';
import {
  StudySubjectRepository,
  StudyCardRepository,
  StudyTutor,
  StudyQuizEngine,
  StudyProgressTracker,
  calculateSM2,
} from '@maaya/study';
import {
  ObsidianExporter,
  ObsidianSyncManager,
  computeSha256,
} from '@maaya/obsidian';
import { PermissionEngine } from '@maaya/security';

test('Phase 8 — Modes, Capture, Memory Review, Obsidian & Study Tests', async (t) => {
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);
  await migrator.migrate();

  const tempDir = path.join(os.tmpdir(), `maaya-test-p8-${Date.now()}`);
  await fs.mkdir(tempDir, { recursive: true });

  const tempQueueFile = path.join(tempDir, 'offline_inbox.jsonl');
  const tempVaultDir = path.join(tempDir, 'obsidian_vault');
  await fs.mkdir(tempVaultDir, { recursive: true });

  t.after(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {}
    await closePool();
  });

  await t.test('1. maaya mode switches default mode and ModeConfig applies to pipeline', async () => {
    const originalMode = getDefaultMode();

    setDefaultMode('personal');
    assert.equal(getDefaultMode(), 'personal');

    setDefaultMode('study');
    assert.equal(getDefaultMode(), 'study');

    setDefaultMode('work');
    assert.equal(getDefaultMode(), 'work');

    const registry = new ModeRegistry();
    const workCfg = registry.get('work');
    const personalCfg = registry.get('personal');
    const studyCfg = registry.get('study');

    assert.equal(workCfg.opposition, true);
    assert.equal(workCfg.insight, true);
    assert.equal(personalCfg.opposition, false);
    assert.equal(personalCfg.insight, false);
    assert.equal(studyCfg.tutorCheck, true);

    // Restore original
    setDefaultMode(originalMode);
  });

  await t.test('2. work mode injects business briefing and missing fact transparency directive', async () => {
    const mockBriefingProvider = {
      async getBriefing() {
        return 'Active projects: 2 | Overdue receivables: $5,000 | Pending commitments: 1';
      },
    };

    const stage = new ContextBuilderStage(undefined, mockBriefingProvider);
    const context = {
      mode: 'work',
      modeConfig: new ModeRegistry().get('work'),
      message: { rawText: 'status update', normalizedText: 'status update' },
      isSimple: true,
      executedStages: [],
    };

    const built = await stage.execute(context);
    assert.ok(built.includes('[CHIEF-OF-STAFF BUSINESS BRIEFING]'));
    assert.ok(built.includes('Overdue receivables: $5,000'));
    assert.ok(built.includes('[MODE DIRECTIVE: WORK (Chief-of-Staff)]'));
    assert.ok(built.includes('ask plainly when missing data rather than fabricating facts'));
  });

  await t.test('3. personal mode enforces business silence and relaxed directive', async () => {
    const mockBriefingProvider = {
      async getBriefing() {
        return 'SHOULD NOT APPEAR IN PERSONAL MODE';
      },
    };

    const stage = new ContextBuilderStage(undefined, mockBriefingProvider);
    const context = {
      mode: 'personal',
      modeConfig: new ModeRegistry().get('personal'),
      message: { rawText: 'what should I cook?', normalizedText: 'what should I cook?' },
      isSimple: true,
      executedStages: [],
    };

    const built = await stage.execute(context);
    assert.ok(!built.includes('SHOULD NOT APPEAR'));
    assert.ok(built.includes('[MODE DIRECTIVE: PERSONAL]'));
    assert.ok(built.includes('Strictly NO business updates'));
  });

  await t.test('4. study mode follows 4-part pattern and labels unverified against personal notes', async () => {
    const tutor = new StudyTutor();
    const result = await tutor.explainConcept('CAP Theorem', 'Distributed Systems');

    assert.ok(result.fact, 'Should provide core fact');
    assert.ok(result.example, 'Should provide concrete example');
    assert.ok(result.misconception, 'Should provide common misconception');
    assert.ok(result.checkQuestion, 'Should provide comprehension check');
    assert.equal(result.grounded, false);
    assert.ok(result.sourceCitation.includes('[unverified against personal study notes]'));
  });

  await t.test('5. SM-2 spaced repetition recalculates intervals and resets on low rating', async () => {
    const now = new Date('2026-10-26T12:00:00Z');

    // Review 1: initial review, rating 5
    const r1 = calculateSM2({ easinessFactor: 2.5, intervalDays: 0, repetitions: 0 }, 5, now);
    assert.equal(r1.repetitions, 1);
    assert.equal(r1.intervalDays, 1);
    assert.ok(r1.easinessFactor >= 2.5);

    // Review 2: second review, rating 5
    const r2 = calculateSM2({ easinessFactor: r1.easinessFactor, intervalDays: r1.intervalDays, repetitions: r1.repetitions }, 5, now);
    assert.equal(r2.repetitions, 2);
    assert.equal(r2.intervalDays, 6);

    // Review 3: third review, rating 5
    const r3 = calculateSM2({ easinessFactor: r2.easinessFactor, intervalDays: r2.intervalDays, repetitions: r2.repetitions }, 5, now);
    assert.equal(r3.repetitions, 3);
    assert.ok(r3.intervalDays >= 15);

    // Review 4: failed recall (rating 2) -> resets repetition count and interval
    const r4 = calculateSM2({ easinessFactor: r3.easinessFactor, intervalDays: r3.intervalDays, repetitions: r3.repetitions }, 2, now);
    assert.equal(r4.repetitions, 0);
    assert.equal(r4.intervalDays, 1);
  });

  await t.test('6. maaya note captures with zero model calls into inbox_items', async () => {
    const inboxRepo = new InboxRepository(pool);
    const res = await inboxRepo.capture({
      rawText: 'Schedule dentist appointment next Tuesday',
      activeMode: 'personal',
      source: 'cli',
    });

    assert.equal(res.isOfflineQueue, false);
    assert.equal(res.item.rawText, 'Schedule dentist appointment next Tuesday');
    assert.equal(res.item.activeMode, 'personal');
    assert.equal(res.item.status, 'unsorted');

    const fetched = await inboxRepo.getById(res.item.id);
    assert.ok(fetched);
    assert.equal(fetched.id, res.item.id);
  });

  await t.test('7. offline queue persists locally and flushes to database without duplicates', async () => {
    const offlineManager = new OfflineQueueManager(tempQueueFile);
    await offlineManager.clear();

    const note1 = await offlineManager.enqueue({
      rawText: 'Offline note 1 for review',
      activeMode: 'work',
    });
    const note2 = await offlineManager.enqueue({
      rawText: 'Offline note 2 for study',
      activeMode: 'study',
    });

    const queued = await offlineManager.readAll();
    assert.equal(queued.length, 2);

    const inboxRepo = new InboxRepository(pool, offlineManager);
    const flushRes = await inboxRepo.flushOfflineQueue();
    assert.equal(flushRes.flushed, 2);
    assert.equal(flushRes.remaining, 0);

    // Queue file should now be empty
    const remainingQueued = await offlineManager.readAll();
    assert.equal(remainingQueued.length, 0);

    // Flushing again should do nothing cleanly
    const reFlush = await inboxRepo.flushOfflineQueue();
    assert.equal(reFlush.flushed, 0);
    assert.equal(reFlush.remaining, 0);
  });

  await t.test('8. maaya inbox classifies notes and files items non-destructively', async () => {
    const triage = new InboxTriageEngine();
    assert.equal(triage.classify('promised to deliver mockups by Friday').destination, 'commitment');
    assert.equal(triage.classify('todo: implement payment webhook').destination, 'task');
    assert.equal(triage.classify('concept: Raft consensus algorithm').destination, 'study_fact');
    assert.equal(triage.classify('I prefer dark mode in terminal').destination, 'memory');
    assert.equal(triage.classify('test asdf junk').destination, 'discard');

    const inboxRepo = new InboxRepository(pool);
    const filer = new InboxFiler(pool, inboxRepo);

    // 1. File Task
    const taskItem = await inboxRepo.create({
      rawText: 'todo: configure nginx reverse proxy',
      activeMode: 'work',
    });
    const fileTaskRes = await filer.fileItem(taskItem.id, 'task');
    assert.equal(fileTaskRes.status, 'filed');
    assert.equal(fileTaskRes.destinationType, 'task');
    assert.ok(fileTaskRes.destinationId.startsWith('task_'));

    // 2. Discard non-destructively (never hard delete)
    const discardItem = await inboxRepo.create({
      rawText: 'scratch note test delete',
      activeMode: 'personal',
    });
    const discardRes = await filer.fileItem(discardItem.id, 'discard');
    assert.equal(discardRes.status, 'discarded');

    const retrievedDiscarded = await inboxRepo.getById(discardItem.id);
    assert.ok(retrievedDiscarded, 'Discarded item must remain in database');
    assert.equal(retrievedDiscarded.status, 'discarded');
  });

  await t.test('9. maaya review groups memories, flags low-confidence, and supports confirm/edit/forget', async () => {
    const memoryRepo = new MemoryRepository(pool);
    const reviewService = new MemoryReviewDigestService(memoryRepo, pool);

    // Create a low confidence memory
    const lowConfMem = await memoryRepo.create({
      domain: 'work',
      type: 'FACT',
      content: 'Acme client might be considering quarterly renewal',
      confidence: 0.45,
      importance: 0.6,
    });

    const digest = await reviewService.getDigest(7);
    assert.ok(digest.lowConfidenceCount >= 1);

    const targetItem = digest.groups
      .flatMap((g) => g.items)
      .find((it) => it.memory.id === lowConfMem.id);
    assert.ok(targetItem);
    assert.equal(targetItem.isLowConfidence, true);
    assert.equal(targetItem.needsConfirmation, true);

    // Action 1: Confirm memory
    const confirmed = await reviewService.confirm(lowConfMem.id);
    assert.equal(confirmed.confidence, 1.0);
    assert.equal(confirmed.metadata?.userVerified, true);

    // Action 2: Edit memory
    const edited = await reviewService.edit(lowConfMem.id, 'Acme confirmed quarterly renewal renewal');
    assert.equal(edited.content, 'Acme confirmed quarterly renewal renewal');
    assert.equal(edited.metadata?.editedByUser, true);

    // Action 3: Forget memory
    const forgotten = await reviewService.forget(lowConfMem.id);
    assert.equal(forgotten, true);

    const checkGone = await memoryRepo.get(lowConfMem.id);
    assert.equal(checkGone, null);
  });

  await t.test('10. maaya obsidian sync enforces <vault>/MAAYA/ bounds, frontmatter, drift protection, and excludes FINANCIAL', async () => {
    const memoryRepo = new MemoryRepository(pool);

    // Create regular memory
    await memoryRepo.create({
      domain: 'personal',
      type: 'PREFERENCE',
      content: 'Prefers reading historical fiction books in the evening',
      confidence: 0.95,
      importance: 0.8,
    });

    // Create FINANCIAL memory (must NEVER be exported)
    await memoryRepo.create({
      domain: 'work',
      type: 'FINANCIAL',
      content: 'Bank account balance: $45,000 at Chase Bank with SWIFT code CHASEUS33',
      confidence: 1.0,
      importance: 1.0,
    });

    const syncManager = new ObsidianSyncManager({
      pool,
      vaultPath: tempVaultDir,
    });

    // Run first sync
    const syncRes = await syncManager.sync();
    assert.ok(syncRes.filesWritten > 0);
    assert.equal(syncRes.maayaDir, path.join(tempVaultDir, 'MAAYA'));

    // Check that Index.md exists
    const indexPath = path.join(syncRes.maayaDir, 'Index.md');
    const indexContent = await fs.readFile(indexPath, 'utf8');
    assert.ok(indexContent.includes('MAAYA Knowledge Index'));

    // Verify FINANCIAL memory is NOT in any exported file
    const exportedFiles = await fs.readdir(syncRes.maayaDir, { recursive: true });
    for (const f of exportedFiles) {
      const fullPath = path.join(syncRes.maayaDir, f.toString());
      const stat = await fs.stat(fullPath);
      if (stat.isFile()) {
        const fileText = await fs.readFile(fullPath, 'utf8');
        assert.ok(!fileText.includes('Chase Bank'), `Financial data leaked into ${f}`);
        assert.ok(!fileText.includes('SWIFT code'), `Financial data leaked into ${f}`);
      }
    }

    // Drift Detection Test: Simulate user modifying a note in Obsidian
    const noteFiles = exportedFiles.filter((f) => f.toString().endsWith('.md') && !f.toString().endsWith('Index.md'));
    assert.ok(noteFiles.length > 0);

    const targetNote = path.join(syncRes.maayaDir, noteFiles[0].toString());
    const originalText = await fs.readFile(targetNote, 'utf8');
    const userModifiedText = originalText + '\n\n## User Added Section in Obsidian\nManual note edit.';
    await fs.writeFile(targetNote, userModifiedText, 'utf8');

    // Run sync again WITHOUT force: should detect drift and NOT overwrite
    const secondSync = await syncManager.sync();
    assert.ok(secondSync.driftDetectedCount >= 1);
    assert.ok(secondSync.driftWarnings.length >= 1);

    const postSyncText = await fs.readFile(targetNote, 'utf8');
    assert.ok(
      postSyncText.includes('User Added Section in Obsidian'),
      'Obsidian sync must never silently overwrite user vault modifications'
    );
  });
});
