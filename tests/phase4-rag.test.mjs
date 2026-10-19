import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPool,
  closePool,
  DatabaseMigrator,
  MemoryRepository,
} from '@maaya/memory';
import { MaayaCore } from '@maaya/core';
import { MockModelProvider } from '@maaya/models';
import {
  DocumentIngestionPipeline,
  HybridRetriever,
  chunkText,
  estimateTokens,
  enforceContextBudget,
  fuseRankings,
} from '@maaya/rag';

test('Phase 4 — Hybrid RAG & Knowledge Retrieval Tests', async (t) => {
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);
  const repository = new MemoryRepository(pool);
  const mockModel = new MockModelProvider({
    name: 'rag-test-llm',
    customResponse: 'Synthesized context response.',
  });

  const ingestion = new DocumentIngestionPipeline({ pool, modelProvider: mockModel });
  const retriever = new HybridRetriever({ pool, modelProvider: mockModel });

  // Setup: Ensure database migrations 001 and 002 are applied
  await migrator.migrate();

  t.after(async () => {
    await closePool();
  });

  await t.test('1. Chunker and budget utilities operate predictably without cutting mid-chunk', () => {
    const text = 'Paragraph one about system design.\n\nParagraph two with more details on database tuning.\n\nParagraph three.';
    const chunks = chunkText(text, { chunkSize: 40, chunkOverlap: 10 });
    assert.ok(chunks.length >= 2, 'Chunks should be split by boundaries');

    const estimated = estimateTokens(text);
    assert.ok(estimated > 5, 'Estimated tokens should be greater than 5');

    const mockRanked = [
      {
        id: '1',
        sourceType: 'knowledge_base',
        domain: 'work',
        content: 'Short chunk 1',
        score: 0.9,
        tokenCount: 10,
        signals: {},
        metadata: {},
      },
      {
        id: '2',
        sourceType: 'knowledge_base',
        domain: 'work',
        content: 'Short chunk 2',
        score: 0.8,
        tokenCount: 20,
        signals: {},
        metadata: {},
      },
      {
        id: '3',
        sourceType: 'knowledge_base',
        domain: 'work',
        content: 'Short chunk 3 which exceeds budget',
        score: 0.7,
        tokenCount: 25,
        signals: {},
        metadata: {},
      },
    ];

    // Cap at maxTokens = 35 -> chunk 1 (10) + chunk 2 (20) = 30 tokens. Chunk 3 (25) would be 55 > 35, so omitted.
    const budgetRes = enforceContextBudget(mockRanked, { maxTokens: 35 });
    assert.equal(budgetRes.items.length, 2);
    assert.equal(budgetRes.totalTokens, 30);
    assert.equal(budgetRes.truncated, true);
  });

  await t.test('2. Ingested document and stored memory are retrieved via hybrid ranker', async () => {
    // 1. Ingest knowledge base document
    const docText = `
      PostgreSQL 16 distributed sharding architecture.
      Using pgvector indexing strategies with IVFFlat and HNSW.
      Ensures sub-millisecond similarity search across millions of embedding vectors.
    `;
    const { document, chunks } = await ingestion.ingestText({
      title: 'Postgres Sharding Guide',
      domain: 'work',
      content: docText,
      chunkSize: 150,
    });
    assert.ok(document.id);
    assert.ok(chunks.length > 0);

    // 2. Store structured memory
    const mem = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Production cluster uses PostgreSQL 16 with pgvector extension enabled.',
      source: 'manual',
      importance: 0.9,
      confidence: 1.0,
      embedding: new Array(1536).fill(0.01),
    });

    // 3. Retrieve using hybrid retriever
    const res = await retriever.retrieve({
      query: 'PostgreSQL pgvector sharding architecture',
      sessionMode: 'work',
      budget: { maxResults: 5 },
    });

    assert.ok(res.items.length > 0, 'Should retrieve matching items');
    assert.ok(res.totalTokens > 0);

    const docMatch = res.items.find((item) => item.sourceType === 'knowledge_base');
    assert.ok(docMatch, 'Should find knowledge_base document match');
    assert.equal(docMatch.metadata.documentTitle, 'Postgres Sharding Guide');

    // Clean up created test document and memory
    await ingestion.deleteDocument(document.id);
    await repository.delete(mem.id);
  });

  await t.test('3. Structured, semantic, conversation, and knowledge-base sources are independently queryable and jointly rankable', async () => {
    // A. Structured memory
    const mStructured = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Project Apollo launch target date is November 15.',
      source: 'manual',
    });

    // B. Semantic memory
    const mSemantic = await repository.create({
      domain: 'work',
      type: 'EXPERIENCE',
      content: 'Past Apollo stress testing showed connection pool exhaustion under load.',
      source: 'observation',
    });

    // C. Conversation memory
    const mConversation = await repository.create({
      domain: 'work',
      type: 'CONVERSATION',
      content: 'User asked about Apollo deployment timeline yesterday.',
      source: 'conversation',
    });

    // D. Knowledge base document
    const { document: docApollo } = await ingestion.ingestText({
      title: 'Apollo Spec Document',
      domain: 'work',
      content: 'Apollo system architecture deployment checklist and verification protocol.',
    });

    try {
      // Test independent query by source
      const resStructured = await retriever.queryBySource('structured_memory', {
        query: 'Apollo',
        sessionMode: 'work',
      });
      assert.ok(resStructured.items.every((i) => i.sourceType === 'structured_memory'));

      const resKnowledge = await retriever.queryBySource('knowledge_base', {
        query: 'Apollo',
        sessionMode: 'work',
      });
      assert.ok(resKnowledge.items.every((i) => i.sourceType === 'knowledge_base'));

      // Test joint ranking across all sources
      const resJoint = await retriever.retrieve({
        query: 'Apollo deployment timeline checklist',
        sessionMode: 'work',
        budget: { maxResults: 10 },
      });

      assert.ok(resJoint.items.length >= 2, 'Should return jointly ranked items');
      assert.ok(resJoint.sourcesUsed.length >= 2, 'Multiple sources used jointly');
    } finally {
      await repository.delete(mStructured.id);
      await repository.delete(mSemantic.id);
      await repository.delete(mConversation.id);
      await ingestion.deleteDocument(docApollo.id);
    }
  });

  await t.test('4. Mode-scoped isolation and leakage tests: personal never retrieves work and vice versa', async () => {
    // Seed Work data
    const workMem = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Confidential project Falcon Q4 financial revenue targets are 5 million dollars.',
      source: 'manual',
    });

    // Seed Personal data
    const personalMem = await repository.create({
      domain: 'personal',
      type: 'FACT',
      content: 'Private personal doctor appointment scheduled on Friday morning.',
      source: 'manual',
    });

    // Seed Study data
    const studyMem = await repository.create({
      domain: 'study',
      type: 'FACT',
      content: 'Machine learning course notes on gradient descent optimization.',
      source: 'manual',
    });

    // Seed Global data
    const globalMem = await repository.create({
      domain: 'global',
      type: 'RULE',
      content: 'Standard ISO datetime format must be used across all modules.',
      source: 'manual',
    });

    try {
      // 1. Personal mode retrieval without cross-mode
      const personalRes = await retriever.retrieve({
        query: 'Falcon revenue targets doctor appointment datetime',
        sessionMode: 'personal',
      });

      assert.equal(personalRes.crossMode, false);
      const personalWorkLeaks = personalRes.items.filter((i) => i.domain === 'work');
      const personalStudyLeaks = personalRes.items.filter((i) => i.domain === 'study');
      assert.equal(personalWorkLeaks.length, 0, 'Personal mode MUST NEVER leak work data');
      assert.equal(personalStudyLeaks.length, 0, 'Personal mode MUST NEVER leak study data');

      const personalFound = personalRes.items.some((i) => i.domain === 'personal');
      assert.ok(personalFound, 'Personal mode should retrieve personal items');

      // 2. Work mode retrieval without cross-mode
      const workRes = await retriever.retrieve({
        query: 'Falcon revenue targets doctor appointment datetime',
        sessionMode: 'work',
      });

      assert.equal(workRes.crossMode, false);
      const workPersonalLeaks = workRes.items.filter((i) => i.domain === 'personal');
      const workStudyLeaks = workRes.items.filter((i) => i.domain === 'study');
      assert.equal(workPersonalLeaks.length, 0, 'Work mode MUST NEVER leak personal data');
      assert.equal(workStudyLeaks.length, 0, 'Work mode MUST NEVER leak study data');

      const workFound = workRes.items.some((i) => i.domain === 'work');
      assert.ok(workFound, 'Work mode should retrieve work items');

      // 3. Study mode retrieval without cross-mode
      const studyRes = await retriever.retrieve({
        query: 'Falcon revenue targets machine learning notes',
        sessionMode: 'study',
      });

      assert.equal(studyRes.crossMode, false);
      const studyWorkLeaks = studyRes.items.filter((i) => i.domain === 'work');
      assert.equal(studyWorkLeaks.length, 0, 'Study mode MUST NEVER leak work data');
    } finally {
      await repository.delete(workMem.id);
      await repository.delete(personalMem.id);
      await repository.delete(studyMem.id);
      await repository.delete(globalMem.id);
    }
  });

  await t.test('5. Explicit cross-mode retrieval is authorized, works, and recorded in metadata', async () => {
    const workMem = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Quarterly board meeting presentation deck is finalized.',
      source: 'manual',
    });

    const personalMem = await repository.create({
      domain: 'personal',
      type: 'FACT',
      content: 'Personal flight reservation confirmed for board meeting trip.',
      source: 'manual',
    });

    try {
      // Explicitly allow cross-mode retrieval
      const crossRes = await retriever.retrieve({
        query: 'board meeting presentation flight reservation',
        sessionMode: 'work',
        filters: {
          domains: ['work', 'personal'],
          allowCrossMode: true,
        },
      });

      assert.equal(crossRes.crossMode, true, 'crossMode must be true in result metadata');
      assert.ok(crossRes.retrievedDomains.includes('work'), 'Should include work domain');
      assert.ok(crossRes.retrievedDomains.includes('personal'), 'Should include personal domain');

      const hasWork = crossRes.items.some((i) => i.domain === 'work');
      const hasPersonal = crossRes.items.some((i) => i.domain === 'personal');
      assert.ok(hasWork && hasPersonal, 'Cross-mode query should retrieve items from both authorized domains');
    } finally {
      await repository.delete(workMem.id);
      await repository.delete(personalMem.id);
    }
  });

  await t.test('6. Core pipeline wires HybridRetriever into ContextBuilderStage on complex path and skips on simple path', async () => {
    const core = new MaayaCore({
      modelProvider: mockModel,
      hybridRetriever: retriever,
    });

    const testMem = await repository.create({
      domain: 'work',
      type: 'FACT',
      content: 'Authentication microservice runs on port 8088 with Redis token store.',
      source: 'manual',
    });

    try {
      // 1. Complex request path: triggers full hybrid retrieval
      const complexMsg = 'Implement refactoring for authentication microservice';
      const { context: complexContext } = await core.runPipeline(complexMsg, 'session-complex', 'work');

      assert.equal(complexContext.isSimple, false);
      assert.ok(complexContext.executedStages.includes('planning'));
      assert.ok(complexContext.ragResult, 'ragResult should be populated on complex request');
      assert.ok(
        complexContext.builtContext.includes('Relevant Memories & Knowledge:'),
        'builtContext should include retrieved memories'
      );
      assert.ok(
        complexContext.builtContext.includes('port 8088'),
        'builtContext should contain content from retrieved memory'
      );

      // 2. Simple request path: short-circuits, does not stall or invoke hybrid retrieval
      const simpleMsg = 'hello';
      const { context: simpleContext } = await core.runPipeline(simpleMsg, 'session-simple', 'work');

      assert.equal(simpleContext.isSimple, true);
      assert.equal(simpleContext.ragResult, undefined, 'Simple request should not invoke hybrid retriever');
    } finally {
      await repository.delete(testMem.id);
    }
  });
});
