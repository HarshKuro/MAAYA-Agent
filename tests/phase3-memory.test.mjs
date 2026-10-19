import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPool,
  closePool,
  DatabaseMigrator,
  MemoryRepository,
  MemoryCorrectionManager,
  MemoryExtractor,
  PostgresUsageRecorder,
  CoreMemoryAdapter,
  ContradictionDetector,
} from '@maaya/memory';
import { MaayaCore } from '@maaya/core';
import { MockModelProvider } from '@maaya/models';

test('Phase 3 — Persistent Memory & Schema Tests', async (t) => {
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);
  const repository = new MemoryRepository(pool);
  const correctionManager = new MemoryCorrectionManager(repository, pool);
  const extractor = new MemoryExtractor(repository);
  const usageRecorder = new PostgresUsageRecorder(pool);

  // Setup: Ensure database is migrated
  await migrator.migrate();

  t.after(async () => {
    await closePool();
  });

  await t.test('1. Every migration has a working down; migrate -> rollback -> migrate cycle succeeds', async () => {
    const statusBefore = await migrator.status();
    const latest = statusBefore.filter((s) => s.applied).pop();
    assert.ok(latest);

    // 1. Rollback
    const rolledBack = await migrator.rollback(1);
    assert.equal(rolledBack.length, 1);
    assert.equal(rolledBack[0], latest.version);

    const statusAfterRollback = await migrator.status();
    const rolledStatus = statusAfterRollback.find((s) => s.version === latest.version);
    assert.equal(rolledStatus?.applied, false);

    // 2. Re-apply migration
    const appliedAgain = await migrator.migrate();
    assert.equal(appliedAgain.length, 1);
    assert.equal(appliedAgain[0], latest.version);

    const statusAfterMigrate = await migrator.status();
    const finalStatus = statusAfterMigrate.find((s) => s.version === latest.version);
    assert.equal(finalStatus?.applied, true);
  });

  await t.test('2. Fact stated in conversation is stored, searchable, and influences later responses', async () => {
    const memoryAdapter = new CoreMemoryAdapter(repository, extractor);
    const mockModel = new MockModelProvider({
      name: 'test-llm',
      customResponse: 'Acknowledged preference for transactional databases.',
    });

    const core = new MaayaCore({
      modelProvider: mockModel,
      memoryStore: memoryAdapter,
    });

    // Clean any prior test memory
    const existing = await repository.search('PostgreSQL for transactional', { domain: 'work' });
    for (const m of existing) {
      await repository.delete(m.id);
    }

    // Step A: User states a preference in conversation
    const factText = 'I prefer PostgreSQL for transactional applications.';
    await core.handleMessage(factText, 'session-arch-1', 'work');

    // Allow async memory extraction microtask to complete
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Step B: Search memory repository
    const found = await repository.search('PostgreSQL', { domain: 'work' });
    assert.ok(found.length > 0, 'Memory should be found via search');
    assert.ok(found.some((m) => m.content.toLowerCase().includes('postgresql')));

    // Step C: Subsequent question retrieves memory and influences prompt context
    const { context, prompt } = await core.runPipeline(
      'Which database should I choose for high-volume transactions?',
      'session-arch-1',
      'work'
    );

    assert.ok(context.retrievedMemory.length > 0, 'Context should carry retrieved memory');
    assert.ok(
      prompt.includes('PostgreSQL'),
      'Built context prompt sent to LLM should include the stored preference'
    );
  });

  await t.test('3. Memory inspection provides honest provenance and audit history', async () => {
    const created = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Redis is used for caching session tokens.',
      source: 'architecture_spec_v1',
      importance: 0.85,
      confidence: 0.95,
    });

    const inspection = await repository.inspect(created.id);
    assert.ok(inspection, 'Inspection record must exist');
    assert.equal(inspection.memory.id, created.id);
    assert.equal(inspection.provenance.source, 'architecture_spec_v1');
    assert.equal(inspection.provenance.domain, 'work');
    assert.equal(inspection.provenance.importance, 0.85);
    assert.equal(inspection.provenance.confidence, 0.95);
    assert.ok(inspection.provenance.createdAt instanceof Date);
    assert.equal(inspection.provenance.correctionHistory.length, 0);

    // Clean up
    await repository.delete(created.id);
  });

  await t.test('4. Memory export produces portable structured representation', async () => {
    const created = await repository.create({
      domain: 'study',
      type: 'FACT',
      content: 'Euler formula relates complex exponentials and trigonometry.',
      source: 'math_notes',
    });

    const exportData = await repository.export('study');
    assert.ok(exportData.exportedAt);
    assert.ok(Array.isArray(exportData.memories));
    assert.ok(exportData.memories.some((m) => m.id === created.id));

    await repository.delete(created.id);
  });

  await t.test('5. Domains isolate memory; global memories are accessible everywhere', async () => {
    const workMem = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Confidential client contract Alpha expires in Q4.',
      source: 'client_intake',
    });

    const globalMem = await repository.create({
      domain: 'global',
      type: 'IDENTITY',
      content: 'User primary email is engineer@maaya.ai',
      source: 'user_profile',
    });

    // In personal domain: work memories must NOT be retrieved
    const personalResults = await repository.search('Confidential client contract', { domain: 'personal' });
    assert.equal(personalResults.length, 0, 'Work memories must not leak into personal domain');

    // In personal domain: global identity memory MUST be retrievable
    const globalInPersonal = await repository.search('engineer@maaya.ai', { domain: 'personal' });
    assert.ok(globalInPersonal.length > 0, 'Global memory should be accessible in personal mode');

    // In work domain: global identity memory MUST also be retrievable
    const globalInWork = await repository.search('engineer@maaya.ai', { domain: 'work' });
    assert.ok(globalInWork.length > 0, 'Global memory should be accessible in work mode');

    // Clean up
    await repository.delete(workMem.id);
    await repository.delete(globalMem.id);
  });

  await t.test('6. Personal-mode write policy: casual chatter rejected, explicit remember saved', async () => {
    // Casual chatter candidate
    const chatterCandidate = {
      domain: 'personal',
      type: 'CONVERSATION',
      content: 'Hey there, what a sunny day today!',
      source: 'conversation',
      importance: 0.2,
    };
    const shouldSaveChatter = extractor.shouldStore(chatterCandidate, {
      domain: 'personal',
      writePolicy: 'explicit-only',
    });
    assert.equal(shouldSaveChatter, false, 'Casual chatter in personal mode must be rejected');

    // Explicit remember candidate
    const explicitCandidate = {
      domain: 'personal',
      type: 'FACT',
      content: "Mom's birthday is October 24th",
      source: 'user_explicit',
      importance: 0.9,
    };
    const shouldSaveExplicit = extractor.shouldStore(explicitCandidate, {
      domain: 'personal',
      writePolicy: 'explicit-only',
    });
    assert.equal(shouldSaveExplicit, true, 'Explicit remember in personal mode must be saved');

    // Full extraction run on personal conversation
    const saved = await extractor.extractAndSaveAsync(
      "Please remember that mom's birthday is October 24th",
      'Got it, I have noted that.',
      { domain: 'personal', writePolicy: 'explicit-only' }
    );
    assert.ok(saved.length > 0);
    assert.equal(saved[0].source, 'user_explicit');

    // Verify it exists in repository
    const found = await repository.search("Mom's birthday", { domain: 'personal' });
    assert.ok(found.length > 0);

    for (const m of found) {
      await repository.delete(m.id);
    }
  });

  await t.test('7. Correction flow records audit event and attenuates same-source confidence', async () => {
    // Create primary memory and a secondary memory from the same fallible source
    const primary = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Server IP is 192.168.1.50',
      source: 'legacy_wiki',
      confidence: 0.85,
    });

    const sibling = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Staging port is 8080',
      source: 'legacy_wiki',
      confidence: 0.85,
    });

    // Execute correction
    const result = await correctionManager.correct(
      primary.id,
      'Server IP is 192.168.1.100',
      'IP was migrated to new subnet',
      0.20 // 20% attenuation
    );

    // 1. Memory content updated, never deleted silently
    assert.equal(result.updatedMemory.content, 'Server IP is 192.168.1.100');
    assert.equal(result.updatedMemory.confidence, 1.0);

    // 2. Correction event recorded with previous confidence and old content
    assert.equal(result.event.oldContent, 'Server IP is 192.168.1.50');
    assert.equal(result.event.newContent, 'Server IP is 192.168.1.100');
    assert.equal(result.event.reason, 'IP was migrated to new subnet');
    assert.equal(result.event.previousConfidence, 0.85);

    // 3. Sibling memory from same source attenuated
    assert.equal(result.attenuatedCount, 1);
    const updatedSibling = await repository.get(sibling.id);
    assert.ok(updatedSibling);
    assert.equal(updatedSibling.confidence, 0.65, 'Sibling memory confidence should be lowered by 0.20');

    // 4. Inspection shows correction history
    const inspection = await repository.inspect(primary.id);
    assert.equal(inspection?.provenance.correctionHistory.length, 1);
    assert.equal(inspection?.provenance.correctionHistory[0].oldContent, 'Server IP is 192.168.1.50');

    // Clean up
    await repository.delete(primary.id);
    await repository.delete(sibling.id);
  });

  await t.test('8. Contradiction detector identifies conflicting statements', async () => {
    const existing = await repository.create({
      domain: 'work',
      type: 'PREFERENCE',
      content: 'I prefer TypeScript for backend microservices',
      confidence: 0.95,
      source: 'conversation',
    });

    const contradictionDetector = new ContradictionDetector(repository);

    // Candidate with opposing choice for same context
    const conflictingCandidate = {
      domain: 'work',
      type: 'PREFERENCE',
      content: 'I prefer Python for backend microservices',
      confidence: 0.90,
      source: 'conversation',
    };

    const result = await contradictionDetector.detect(conflictingCandidate);
    assert.equal(result.hasContradiction, true);
    assert.ok(result.reason?.includes('backend microservices'));
    assert.equal(result.conflictingMemory?.id, existing.id);

    await repository.delete(existing.id);
  });

  await t.test('9. PostgreSQL UsageRecorder persists records to usage_records table', async () => {
    await usageRecorder.clearPersisted();

    const record = {
      id: `usage_${Date.now()}_test`,
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      inputTokens: 120,
      outputTokens: 60,
      tokenCountType: 'provider',
      latencyMs: 185,
      taskType: 'chat',
      mode: 'work',
      sessionId: 'sess-test-p3',
      timestamp: new Date(),
      cost: 0.000018,
    };

    await usageRecorder.record(record);

    const persisted = await usageRecorder.getPersistedRecords(10, { provider: 'groq' });
    assert.ok(persisted.length > 0);
    const retrieved = persisted.find((r) => r.id === record.id);
    assert.ok(retrieved);
    assert.equal(retrieved.provider, 'groq');
    assert.equal(retrieved.inputTokens, 120);
    assert.equal(retrieved.outputTokens, 60);
    assert.equal(retrieved.mode, 'work');
    assert.ok(typeof retrieved.cost === 'number');

    const totalCost = await usageRecorder.getPersistedTotalCost({ provider: 'groq' });
    assert.ok(totalCost > 0);
  });
});
