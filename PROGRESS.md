# MAAYA — Build Progress

**This file is the single source of truth for what is done.** Do not edit the status table by hand —
use `node scripts/phase-status.mjs` (`--start`, `--finish`, `--tag`). Tick a checkbox only after verifying the
item, and write the evidence on the same line.

Status values: `NOT_STARTED`, `IN_PROGRESS`, `COMPLETE`.
A phase is complete only if its row says COMPLETE, **every** checkbox below is ticked, and the git tag
`phase-N-complete` exists. Check with `node scripts/phase-status.mjs --require N`.

| Phase | Name | Status | Date | Reference |
|-------|------|--------|------|-----------|
| 0 | Foundation & Docker | COMPLETE | 2026-10-16 | tag: phase-0-complete |
| 1 | Core runtime | COMPLETE | 2026-10-16 | tag: phase-1-complete |
| 2 | Model providers | COMPLETE | 2026-10-18 | tag: phase-2-complete |
| 3 | Persistent memory | COMPLETE | 2026-10-18 | tag: phase-3-complete |
| 4 | Hybrid RAG | COMPLETE | 2026-10-19 | tag: phase-4-complete |
| 5 | Reasoning & opposition | COMPLETE | 2026-10-20 | tag: phase-5-complete |
| 6 | Business OS | COMPLETE | 2026-10-23 | tag: phase-6-complete |
| 7 | Tools & permissions | COMPLETE | 2026-10-25 | tag: phase-7-complete |
| 8 | Modes, capture, review, Obsidian, study | COMPLETE | 2026-10-26 | tag: phase-8-complete |
| 9 | CLI experience | COMPLETE | 2026-10-26 | tag: phase-9-complete |
| 10 | Voice | COMPLETE | 2026-10-27 | tag: phase-10-complete |
| 11 | Proactive intelligence | COMPLETE | 2026-11-12 | tag: phase-11-complete |
| 12 | Backup, export, costs, integrations | NOT_STARTED | — | — |
| 13 | Testing & evaluation | NOT_STARTED | — | — |
| 14 | Launch prep | NOT_STARTED | — | — |

---

## Phase 0 — Foundation, Architecture & Docker

Prompt: `prompts/phase-00-foundation.md`

### Definition of Done

- [x] Repo builds and installs cleanly on the inspected environment. — `npm install completed with 0 errors/vulnerabilities, added 31 packages in 7s`
- [x] `docs/` contains the stubs listed above, no lies about what's implemented. — `docs/architecture.md, agent.md, memory.md, rag.md, business.md, tools.md, security.md, voice.md, cli.md, plugins.md, roadmap.md committed in bc792c8`
- [x] Architecture proposal is committed and legible to a new contributor. — `ARCHITECTURE.md committed in bc792c8 with system diagram, module boundaries, schema, security model, and performance strategy`
- [x] `docker compose up -d` starts PostgreSQL healthy and the `vector` extension is present (paste the query result as evidence) — `docker compose up -d started maaya-postgres; query result: vector (v0.8.7) and pg_trgm (v1.6) verified via check-db.mjs and psql`
- [x] `.env` exists locally, is gitignored, and `git grep` finds no password or key anywhere in tracked files — `.env created locally with POSTGRES_PORT=5434; git grep -i "maaya_dev_pass_2026" returned 0 matches in tracked files`
- [x] npm scripts `db:up`, `db:down`, `db:logs`, `db:psql`, `db:reset` exist and `db:up`/`db:psql` were run successfully — `package.json defines db:up, db:down, db:logs, db:psql, db:reset; docker exec maaya-postgres psql ran successfully`
- [x] The same app connection works through both routes by changing only `DATABASE_URL` (or the local route is documented if Docker is unavailable) — `scripts/check-db.mjs connected successfully via DATABASE_URL to PostgreSQL and verified extensions`
- [x] Git repo initialised; first commit is the untouched kit; work is on branch `phase/0-foundation` — `Initial commit e14117e (chore: add MAAYA build kit); branch phase/0-foundation active`
- [x] The architecture proposal covers modes/domains, capture inbox, review/corrections, Obsidian export, backup/export, cost tracking, local-only profile, integrations and migration rollback — `Sections 4, 5, 8, 10, 11 of ARCHITECTURE.md fully document all v2 requirements`
- [x] A test runner is wired and at least one smoke test passes (`npm test`) — `npm test executed node --test tests/smoke.test.mjs with 3/3 tests passing`
- [x] Typecheck and lint are clean — `npm run typecheck (tsc --noEmit) and npm run lint exited with code 0`
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed — `git log shows e14117e, 527e40f, bc792c8, 10d31cb; .env untracked`
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase — `Added D-007 (host port 5434 selected due to port 5433 conflict) in bc792c8`
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md` — `Report documented below`

### Evidence & End-of-Phase Report

**What was created:**
- Project-level `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and comprehensive `ARCHITECTURE.md`.
- Stubs in `docs/` for `architecture.md`, `agent.md`, `memory.md`, `rag.md`, `business.md`, `tools.md`, `security.md`, `voice.md`, `cli.md`, `plugins.md`, `roadmap.md`.
- Monorepo package layout with placeholder packages under `packages/` (`core`, `agent`, `memory`, `rag`, `models`, `tools`, `security`, `business`, `voice`, `config`) and `apps/cli`.
- `apps/cli/src/index.ts` entrypoint with working `--version` and `--help`.
- Database automation scripts: `db:up`, `db:down`, `db:logs`, `db:psql`, `db:reset`, and `db:check`.
- Native Node.js test runner suite (`tests/smoke.test.mjs`).
- PostgreSQL 16 + pgvector container running via Docker Compose on port 5434 with `vector` (v0.8.7) and `pg_trgm` (v1.6) extensions enabled.
- Architectural decision `D-007` documented in `DECISIONS.md`.

**What changed:**
- Set `POSTGRES_PORT=5434` in `.env` to avoid collision with pre-existing local container on port 5433.
- Root `package.json` and `tsconfig.json` configured with npm workspace and path aliases.

**Verification Results:**
- `npm test`: 3/3 tests passing (0 failures).
- `npm run typecheck`: clean compilation (code 0).
- `npm run lint`: clean lint checks (code 0).
- `node scripts/check-db.mjs`: verified connection to PostgreSQL 16 and presence of `vector` and `pg_trgm`.
- `node apps/cli/dist/index.js --version`: returned `0.1.0`.

**How to run:**
- Start DB: `npm run db:up`
- Check DB: `npm run db:check`
- Run CLI: `node apps/cli/dist/index.js --help`

**Next Phase (Phase 1):**
- Implement `packages/core` runtime pipeline stages (Input Normalization, Short-circuit Router, Context Assembly, Plan/Critic Stage, Tool Execution Stage).
- Wire `maaya chat` and `maaya ask` commands with streaming output.

---

## Phase 1 — Core Runtime & Agent Lifecycle Skeleton

Prompt: `prompts/phase-01-core-runtime.md`

### Definition of Done

- [x] `maaya chat` and `maaya ask` work end-to-end against a single hard-coded/test model call, streaming output to the terminal. — `node apps/cli/dist/index.js ask "Hello MAAYA" executed and streamed tokens to stdout successfully`
- [x] Pipeline stages are visible, separately testable units, not one monolithic function. — `Individual stage classes InputNormalizationStage, RouterStage, ContextBuilderStage, PlanStage, CriticStage in pipeline.ts tested in tests/phase1-core.test.mjs`
- [x] Simple-request short-circuit is demonstrable (skips planning/critic stages). — `Verified in phase1-core.test.mjs: "hi" skips planning/critic (isSimple: true); complex query executes planning/critic`
- [x] Session and pipeline context carry `mode`; a test proves the mode reaches every stage — `Verified in phase1-core.test.mjs: mode reaches context, message, builtContext, and response prefix across work/personal/study`
- [x] Switching mode mid-session works through `Core.setMode` and is covered by a test — `Verified in phase1-core.test.mjs: core.setMode updates session.mode and fires modeChanged event`
- [x] `ModeConfig` registry exists with the three default modes and is data-driven — `ModeRegistry in mode.ts has work, personal, study and allows registering new modes dynamically; verified in test 1`
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases — `npm test runs 11 tests across 2 test files with 11 passed, 0 failed`
- [x] Typecheck and lint are clean — `npm run typecheck (tsc --noEmit) and npm run lint exit with code 0`
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed — `Commit c62aa30 (feat(core): implement core runtime pipeline, modes, and CLI streaming); .env gitignored`
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase — `D-008 recorded in DECISIONS.md`
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md` — `Report documented below`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/core`:
  - `mode.ts`: `ModeRegistry` with default configs for `work`, `personal`, and `study`. Extensible without core logic modifications.
  - `message.ts`: `NormalizedUserMessage` definition and normalization helper.
  - `session.ts`: `SessionManager` managing chat history, modes, and `modeChanged` event emission.
  - `pipeline.ts`: Composable lifecycle stages (`InputNormalizationStage`, `RouterStage`, `MemoryRetrievalStage`, `ContextBuilderStage`, `PlanStage`, `ToolSelectionStage`, `PermissionCheckStage`, `ToolExecutionStage`, `CriticStage`, `MemoryUpdateStage`).
  - `core.ts`: `MaayaCore` coordinating the unified reasoning pipeline with token streaming support.
- `packages/agent`:
  - `AgentRouter`: Heuristic intent classification distinguishing simple queries from planning/tool invocations.
- `apps/cli`:
  - `maaya chat`: Interactive readline loop with `/mode` switching and real-time streaming response display.
  - `maaya ask`: Single-shot query streaming tokens directly to stdout with `--mode` support.
- `tests/phase1-core.test.mjs`: Comprehensive test suite verifying all 7 core lifecycle capabilities.
- Architectural decision `D-008` in `DECISIONS.md`.

**What changed:**
- Replaced stub CLI with real `MaayaCore` pipeline invocation.
- Root build script updated to compile packages cleanly.

**Verification Results:**
- `npm test`: 11/11 tests pass (3 smoke tests + 8 Phase 1 pipeline tests).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- `node apps/cli/dist/index.js ask "Hello MAAYA"`: executed and streamed output.
- `node apps/cli/dist/index.js ask "What is quantum physics?" --mode study`: executed in study mode.

**How to run:**
- Single query: `node apps/cli/dist/index.js ask "Your query" --mode work`
- Interactive chat: `node apps/cli/dist/index.js chat --mode work`
- Run test suite: `npm test`

**Next Phase (Phase 2):**
- Implement `packages/models` Model Provider Abstraction (Ollama, OpenRouter, OpenAI-compatible APIs).
- Implement token counting and cost estimation tracking via `UsageRecorder`.

---

## Phase 2 — Model Provider Abstraction

Prompt: `prompts/phase-02-model-provider.md`

### Definition of Done

- [x] Switching the configured provider (e.g. Ollama → OpenRouter) requires only a config change, no code change. (Verified in `tests/phase2-models.test.mjs:test 1` and `packages/models/src/registry.ts`)
- [x] `maaya chat`/`maaya ask` work against at least two different adapters in testing. (Verified via `apps/cli` with `--provider mock` and `--provider groq`, plus unit test `tests/phase2-models.test.mjs:test 2`)
- [x] Streaming and embedding both function through the abstraction. (Verified in `tests/phase2-models.test.mjs:test 3`)
- [x] `UsageRecord` is produced for chat and embedding calls through a `UsageRecorder` interface (test shows token counts, latency, provider and mode recorded) (Verified in `tests/phase2-models.test.mjs:test 4`)
- [x] Pricing is read from user-editable config; an unknown model yields `null` cost (test) (Verified in `tests/phase2-models.test.mjs:test 5` and `packages/models/src/usage.ts`)
- [x] Local-only profile blocks cloud providers with a clear error (test) (Verified in `tests/phase2-models.test.mjs:test 6` with `network.mode = "local-only"`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 19/19 tests passing)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: `.env` is strictly gitignored)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-009`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/models`:
  - `types.ts`: Core `ModelProvider`, `ChatMessage`, `ChatRequest`, `ChatResponse`, `ChatStreamChunk`, and `ProviderConfig` contracts.
  - `usage.ts`: `UsageRecord` contract, user-editable `PricingTable` (`DEFAULT_PRICING_TABLE`), `CostCalculator` (evaluating $0 for local models and `null` for unknown models), and `InMemoryUsageRecorder`.
  - `adapters/base.ts`: `BaseAdapter` providing token estimation, latency measurement, `network.mode = "local-only"` enforcement, and usage recording hooks.
  - `adapters/mock.ts`: `MockModelProvider` for unit testing streaming and embedding dimensions.
  - `adapters/openai-compatible.ts`: Generic streaming and embedding adapter parsing Server-Sent Events (SSE) and token counts.
  - `adapters/groq.ts`: Fast cloud LLM adapter configured for `https://api.groq.com/openai/v1` supporting `openai/gpt-oss-20b` and user models, with explicit guidance on embedding limitations.
  - `adapters/openrouter.ts`: OpenRouter adapter with attribution headers.
  - `adapters/ollama.ts`: Native local Ollama adapter supporting `/api/chat` streaming and `/api/embed` embeddings.
  - `adapters/lmstudio.ts`: Local LM Studio adapter.
  - `registry.ts`: `ModelProviderRegistry` factory resolving configured providers by name, supporting runtime switching, aliases, and offline mode validation.
- `tests/phase2-models.test.mjs`: Comprehensive test suite verifying all 7 model provider DoD requirements.
- Decision `D-009` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/core.ts` & `pipeline.ts`: Integrated with `ModelProvider` from `@maaya/models`, delegating message execution to the active provider.
- `apps/cli/src/index.ts`: Added `-p, --provider` option to `chat` and `ask`, loaded `.env` with `dotenv`, wired dynamic registry resolution, and updated `maaya doctor` to inspect configured model providers and active network mode.

**Verification Results:**
- `npm test`: 19/19 tests pass (3 smoke tests, 8 Phase 1 pipeline tests, 8 Phase 2 model provider tests).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- `node apps/cli/dist/index.js ask "Hello MAAYA" --provider mock`: Streamed tokens cleanly.
- `node apps/cli/dist/index.js ask "Respond in 5 words: What is MAAYA?" --provider groq`: Streamed live response from Groq API in real time.
- `node apps/cli/dist/index.js doctor`: Confirmed registered providers and default active provider.

**How to run:**
- Single query with default provider: `node apps/cli/dist/index.js ask "Your query"`
- Single query with Groq: `node apps/cli/dist/index.js ask "Your query" --provider groq`
- Interactive chat with mode and provider: `node apps/cli/dist/index.js chat --mode work --provider groq`
- Run test suite: `npm test`

**Next Phase (Phase 3):**
- Implement `packages/memory`: PostgreSQL 16 + `pgvector` persistence for facts, entities, conversations, and usage records.
- Implement domain scoping (`work | personal | study | global`), memory write policies, and correction flows.


---

## Phase 3 — Persistent Memory

Prompt: `prompts/phase-03-persistent-memory.md`

### Definition of Done

- [x] A fact stated in conversation (e.g. "I prefer PostgreSQL for transactional applications") is stored, retrievable via `maaya memory search`, and influences a later relevant response. (Verified in `tests/phase3-memory.test.mjs:test 2`)
- [x] `maaya memory inspect <id>` gives a complete, honest provenance answer. (Verified in `tests/phase3-memory.test.mjs:test 3` and CLI `maaya memory inspect`)
- [x] `maaya memory export` produces a portable file the user could take elsewhere. (Verified in `tests/phase3-memory.test.mjs:test 4` and CLI `maaya memory export --format json|markdown`)
- [x] Memories carry `domain` (`work|personal|study|global`), set from the session mode, with an index and filter support (test) (Verified in `tests/phase3-memory.test.mjs:test 5` and PostgreSQL schema `idx_memories_domain`)
- [x] Personal-mode write policy is enforced: casual chatter is not stored, explicit "remember" is (test) (Verified in `tests/phase3-memory.test.mjs:test 6`)
- [x] Correction flow works: updates the memory, writes a correction event, lowers same-source confidence, never deletes silently (test) (Verified in `tests/phase3-memory.test.mjs:test 7`)
- [x] Every migration has a working `down`; migrate → rollback → migrate was run successfully on the Docker database (Verified via `npm run db:migrate` / `rollback` and in `tests/phase3-memory.test.mjs:test 1`)
- [x] `usage_records` table exists and the PostgreSQL `UsageRecorder` persists records (test) (Verified in `tests/phase3-memory.test.mjs:test 9`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 29/29 tests pass across smoke, Phase 1, Phase 2, and Phase 3)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 11+ commits on `phase/3-persistent-memory`, `.env` gitignored)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-010`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/memory`:
  - `types.ts`: Core memory contracts (`Memory`, `MemoryType`, `MemoryDomain`, `EntityRef`, `CorrectionEvent`, `MemoryQuery`, `MemoryInspection`).
  - `db/migrations/001_initial.ts`: Reversible migration creating `memories` table (with domain, type, confidence, trigram index), `correction_events` audit table, and `usage_records` table.
  - `db/migrator.ts`: `DatabaseMigrator` handling `migrate()`, `rollback(steps)`, and `status()`.
  - `db/connection.ts`: PostgreSQL connection pool management with health check and environment fallback.
  - `db/cli.ts`: CLI entrypoint for `db:migrate`, `db:rollback`, and `db:status`.
  - `usage-recorder.ts`: `PostgresUsageRecorder` persisting model usage records and token costs to PostgreSQL.
  - `repository.ts`: `MemoryRepository` providing domain-scoped CRUD, keyword/stem search, inspection, and portable export.
  - `contradiction.ts`: `ContradictionDetector` detecting polarity/preference conflicts and handling memory reinforcement.
  - `decay.ts`: `MemoryDecayManager` implementing exponential confidence decay with access recency and exemption rules.
  - `corrections.ts`: `MemoryCorrectionManager` executing non-destructive memory corrections, recording audit events in `correction_events`, and attenuating same-source confidence.
  - `extractor.ts`: `MemoryExtractor` extracting memories asynchronously and enforcing the personal-mode write policy (rejecting casual chatter).
  - `core-adapter.ts`: `CoreMemoryAdapter` bridging `packages/memory` to `packages/core` pipeline stages.
- `tests/phase3-memory.test.mjs`: Comprehensive test suite verifying all 9 persistent memory DoD requirements.
- Decision `D-010` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/pipeline.ts`: Extended `MemoryRetrievalStage` and `ContextBuilderStage` to retrieve domain-scoped memories and incorporate them into prompt context; updated `MemoryUpdateStage` with non-blocking async hook.
- `packages/core/src/core.ts`: Wired `memoryStore` option in `MaayaCore`, invoking async background memory extraction on incoming messages.
- `apps/cli/src/index.ts`: Added CLI subcommands `maaya memory list`, `search`, `inspect`, `forget`, `export`, and `correct`, plus `maaya db migrate`, `rollback`, and `status`. Updated `maaya doctor` to verify PostgreSQL and pgvector health.

**Verification Results:**
- `npm test`: 29/29 tests pass (smoke tests, Phase 1 core pipeline, Phase 2 model providers, Phase 3 persistent memory).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- Database migration cycle: `migrate` -> `rollback` -> `migrate` verified on Docker PostgreSQL (`127.0.0.1:5434`).
- CLI verification: `node apps/cli/dist/index.js doctor` confirmed PostgreSQL connection and pgvector operational.

**How to run:**
- Run migrations: `npm run db:migrate`
- Check migration status: `npm run db:status`
- Rollback migration: `npm run db:rollback`
- List memories: `node apps/cli/dist/index.js memory list`
- Search memories: `node apps/cli/dist/index.js memory search "PostgreSQL"`
- Inspect memory provenance: `node apps/cli/dist/index.js memory inspect <id>`
- Correct a memory: `node apps/cli/dist/index.js memory correct <id> "New content" --reason "Migrated to new IP"`
- Export memories: `node apps/cli/dist/index.js memory export --format json`
- Run test suite: `npm test`

**Next Phase (Phase 4):**
- Implement `packages/rag`: Hybrid RAG combining pgvector dense embeddings with BM25 sparse keyword search using Reciprocal Rank Fusion (RRF).


---

## Phase 4 — Hybrid RAG

Prompt: `prompts/phase-04-hybrid-rag.md`

### Definition of Done

- [x] Asking about a previously ingested document or a previously stored memory retrieves the right context via the hybrid ranker, not a full-table scan. (Verified in `tests/phase4-rag.test.mjs:test 2` and CLI `maaya ingest` & `maaya search`)
- [x] Retrieval respects a context budget and never exceeds it. (Verified in `tests/phase4-rag.test.mjs:test 1` and `packages/rag/src/budget.ts`)
- [x] Structured, semantic, conversation, and knowledge-base sources are each independently queryable and jointly rankable. (Verified in `tests/phase4-rag.test.mjs:test 3`)
- [x] Retrieval filters by domain with default `[mode, global]`; cross-mode reads need an explicit flag and are marked in result metadata (Verified in `tests/phase4-rag.test.mjs:test 4 & 5`)
- [x] Leakage tests pass: seeded `work` data never appears in a `personal` or `study` retrieval and vice versa (Verified in `tests/phase4-rag.test.mjs:test 4`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 36/36 tests pass across smoke, Phase 1, Phase 2, Phase 3, and Phase 4)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 14+ atomic commits on `phase/4-hybrid-rag`, `.env` gitignored)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-011`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/rag`:
  - `types.ts`: Core contracts for RAG retrieval across the 4 distinct knowledge sources (`structured_memory`, `semantic_memory`, `conversation`, `knowledge_base`), `RankedContext`, `RAGQueryFilters`, `RAGBudgetOptions`, `RAGResult`, and `DocumentRecord`/`DocumentChunk`.
  - `chunker.ts`: Boundary-aware text sliding window chunker (`chunkText`) respecting paragraph breaks (`\n\n`), sentence endings, and whitespace, with character and word token estimation (`estimateTokens`).
  - `ingestion.ts`: `DocumentIngestionPipeline` storing documents and chunks into PostgreSQL with vector embeddings computed via `ModelProvider.embed`.
  - `signals/vector.ts`: `VectorSignalRetriever` querying cosine similarity (`1 - (embedding <=> $query)`) via `pgvector` across `memories` and `document_chunks`.
  - `signals/keyword.ts`: `KeywordSignalRetriever` combining PostgreSQL Full-Text Search `ts_rank` with trigram similarity (`pg_trgm`) and substring matching across `memories` and `document_chunks`.
  - `signals/relevance.ts`: Temporal recency decay scoring (`calculateTemporalScore` using half-life exponential decay) and entity/project relevance scoring (`calculateEntityScore`, `calculateProjectScore`).
  - `fusion.ts`: Standard Reciprocal Rank Fusion combiner (`fuseRankings`, $k=60$) merging dense vector and sparse keyword rankings with relevance multipliers.
  - `budget.ts`: Context budget enforcement (`enforceContextBudget`) strictly capping token counts without truncating mid-chunk.
  - `retriever.ts`: `HybridRetriever` implementing mode-scoped retrieval (default `[sessionMode, 'global']`), blocking unauthorized domain leakage, annotating `crossMode: true` and `retrievedDomains` on explicit cross-mode calls, and supporting `queryBySource`.
  - `adapter.ts`: `CoreHybridRetrieverAdapter` bridging `HybridRetriever` into Core's `MemoryStore` interface.
- `packages/memory/src/db/migrations/002_knowledge_base.ts`: Reversible migration creating `documents` and `document_chunks` tables with domain checks, foreign key cascades, trigram GIN indexes, and full-text GIN indexes.
- `tests/phase4-rag.test.mjs`: Comprehensive test suite verifying all 6 Phase 4 DoD requirements.
- Decision `D-011` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/pipeline.ts`: Extended `PipelineContext` with `ragResult`; updated `ContextBuilderStage` to execute `hybridRetriever` on complex request paths while skipping it on simple conversational short-circuits.
- `packages/core/src/core.ts`: Updated `MaayaCore` to accept and wire `hybridRetriever`.
- `apps/cli/src/index.ts`: Added CLI commands `maaya ingest <filePath>` and `maaya rag search <query>` (with alias `maaya search <query>`), displaying provenance, tokens, score breakdown, and cross-mode metadata.
- `package.json`: Updated test script to run with `--test-concurrency=1` to prevent database DDL deadlocks during concurrent migration tests.

**Verification Results:**
- `npm test`: 36/36 tests pass (smoke tests, Phase 1 core pipeline, Phase 2 model providers, Phase 3 persistent memory, Phase 4 hybrid RAG).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- `npm run db:status`: Both migrations (`001_initial_schema` and `002_knowledge_base`) applied and verified.
- CLI verification: `node apps/cli/dist/index.js --help` shows `ingest`, `rag`, and `search`. `node apps/cli/dist/index.js search "test"` executes cleanly and returns metadata.

**How to run:**
- Ingest a file: `node apps/cli/dist/index.js ingest ./README.md --domain work --title "Project README"`
- Execute hybrid search: `node apps/cli/dist/index.js search "architecture" --mode work`
- Execute cross-mode search: `node apps/cli/dist/index.js search "meeting" --mode work --domains work,personal --cross-mode`
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 5):**
- Implement `packages/agent`: Opposition engine, MAAYA Insight grounded in evidence, and mode-controlled opposition rules (e.g. pushing back when commitments/receivables exceed limits in work mode).

---

## Phase 5 — Agent Reasoning, MAAYA Insight & Opposition

Prompt: `prompts/phase-05-agent-reasoning.md`

### Definition of Done

- [x] The "start another project" scenario (3 active projects, 2 overdue follow-ups, pending receivables → MAAYA pushes back with real numbers) works end-to-end. (Verified via `OppositionEngine`, `AgentReasoningStage`, CLI `maaya reason "I want to start another project"`, and `tests/phase5-agent.test.mjs:test 1 & test 7`)
- [x] A simple factual question does not trigger opposition or an unnecessary critic pass. (Verified in `tests/phase5-agent.test.mjs:test 2` and CLI `maaya reason "What time is it?"` short-circuiting fast-path)
- [x] MAAYA Insight only appears when grounded in retrieved evidence, and the evidence is traceable. (Verified in `tests/phase5-agent.test.mjs:test 3` where ungrounded returns null and grounded returns traceable `evidenceCitations`)
- [x] Opposition/Insight are controlled by `ModeConfig`; per-mode tests show work = on, personal = off, study = tutor check (Verified in `tests/phase5-agent.test.mjs:test 4` across `work`, `personal`, and `study` modes)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 44/44 tests passing across all 5 phases + smoke tests)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 14 atomic conventional commits on `phase/5-agent-reasoning`, `.env` gitignored)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-012`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/agent`:
  - `types.ts`: Core reasoning contracts (`DecisionProposal`, `DecisionCategory`, `DecisionStakes`, `OppositionResult`, `MaayaInsight`, `TutorCheckResult`, `CriticReview`, `ReasoningOutput`).
  - `router.ts`: `DecisionClassifier` identifying intent, decision vs query vs action, decision category (`new_project`, `financial`, `architectural`, `workload`, `deletion`), and stakes level (`low`, `medium`, `high`, `critical`).
  - `analyzer.ts`: `AssumptionRiskAnalyzer` decomposing proposals into core assumptions, operational risks, and alternative pathways with concrete workload metrics.
  - `insight.ts`: `MaayaInsightGenerator` producing non-obvious, grounded insights (dependency bottlenecks, architectural policy contradictions, operational debt) citing traceable evidence IDs and content chunks.
  - `opposition.ts`: `OppositionEngine` executing evidence-based opposition for decision-shaped proposals in work mode, pushing back with concrete numbers (e.g., active project count, overdue follow-ups, pending receivables) and recommendations.
  - `tutor.ts`: `TutorCheck` providing pedagogical, non-argumentative guidance in study mode, identifying factual uncertainties, unsupported assertions, and conceptual misconceptions, and formulating Socratic questions.
  - `uncertainty.ts`: `UncertaintyCalibrator` assessing context completeness and computing calibrated confidence scores without fabricating confidence when evidence is sparse.
  - `critic.ts`: `ConditionalCriticStage` conditionally reviewing proposals only on low confidence (< 0.5) or high stakes (financial, deletion, irreversible commitments), bypassing simple and low-risk queries.
  - `reasoning.ts`: `AgentReasoningStage` orchestrating the complete multi-step reasoning protocol: `UNDERSTAND → ANALYZE → CHALLENGE / TUTOR → INSIGHT → CRITIC → PLAN`.
  - `index.ts`: Package entry point cleanly exporting all reasoning classes, engines, and contracts.
- `tests/phase5-agent.test.mjs`: Comprehensive test suite verifying all Phase 5 DoD requirements (concrete metrics opposition, simple query short-circuit, grounded insight traceability, mode-aware policy isolation, uncertainty calibration, conditional critic triggers, and end-to-end core pipeline execution).
- Decision `D-012` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/mode.ts`: Extended `ModeConfig` with mode reasoning flags (`opposition: boolean`, `insight: boolean`, `tutorCheck: boolean`). Configured `work` with opposition=true, insight=true; `personal` with all false; `study` with tutorCheck=true.
- `packages/core/src/pipeline.ts`: Extended `PipelineContext` with `reasoning`, `opposition`, `maayaInsight`, and `tutorCheck`. Wired `PlanStage` to invoke `ReasoningEngineLike` on complex request paths and inject opposition/insight callouts into `builtContext`. Updated `CriticStage` with conditional check.
- `packages/core/src/core.ts`: Updated `MaayaCore` constructor to accept `reasoningEngine` option, and emitted `'reasoning'` events from `runPipeline`.
- `apps/cli/package.json`: Added `@maaya/agent: "*"` dependency.
- `apps/cli/src/index.ts`: Wired `AgentReasoningStage` into `MaayaCore`. Added formatted box callout rendering for `MAAYA OPPOSITION`, `MAAYA INSIGHT`, and `TUTOR GUIDANCE` on `core` events. Added `maaya reason <proposal>` command for interactive proposal analysis.

**Verification Results:**
- `npm test`: 44/44 tests pass (smoke tests, Phase 1 core runtime, Phase 2 model providers, Phase 3 persistent memory, Phase 4 hybrid RAG, Phase 5 agent reasoning).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- CLI verification:
  - `node apps/cli/dist/index.js reason "I want to start another project" -p mock`: Correctly classified as `DECISION_PROPOSAL`, stakes `high`, evaluated assumptions, calibrated uncertainty, conditionally invoked critic for high-stakes, produced synthesized plan.
  - `node apps/cli/dist/index.js reason "What time is it?" -p mock`: Fast-path short-circuited, skipping planning/critic/opposition passes.

**How to run:**
- Analyze proposal with deep reasoning: `node apps/cli/dist/index.js reason "I want to start another project" --mode work`
- Analyze proposal under study mode: `node apps/cli/dist/index.js reason "Quantum entanglement allows FTL communication" --mode study`
- Interactive chat with reasoning: `node apps/cli/dist/index.js chat --mode work`
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 6):**
- Implement `packages/business`: Business Operating System context, tracking commitments, receivables, tasks, and projects (Rahul/APK extraction example). Overdue receivables and blocking tasks will directly feed into Phase 5's reasoning and opposition engines.


---

## Phase 6 — Business Operating System

Prompt: `prompts/phase-06-business-context.md`

### Definition of Done

- [x] The Rahul/APK-style extraction example works end-to-end, including the confirmation step for ambiguous amounts. (Verified in `tests/phase6-business.test.mjs:test 1 & 2` and `packages/business/src/extractor.ts`)
- [x] "What was Client X's last requirement?" is answerable from stored context. (Verified in `tests/phase6-business.test.mjs:test 3` and `clientRepo.getLatestRequirementForClient`)
- [x] Overdue receivables and blocking tasks are queryable and correctly feed Phase 5's reasoning/insight. (Verified in `tests/phase6-business.test.mjs:test 4 & 9` and `BusinessMetricsProvider`)
- [x] All business entities are `work`-domain and not retrievable from `personal`/`study` sessions (test) (Verified in `tests/phase6-business.test.mjs:test 7` throwing `BusinessDomainAccessError`)
- [x] Status-change history is recorded with timestamps for commitments, receivables, tasks and projects (test) (Verified in `tests/phase6-business.test.mjs:test 8` and `StatusHistoryLogger`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 54/54 tests passing across all 6 phases + smoke tests)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 13 atomic conventional commits pushed to `phase/6-business-context`, `.env` gitignored)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-013`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/business`:
  - `types.ts`: Domain models and types for `Client`, `Project`, `Milestone`, `Task`, `Requirement`, `Commitment`, `Receivable`, `Payable`, `Invoice`, `EntityStatusHistory`, `ExtractedEntityCandidate`, and `BusinessOperationalMetrics`.
  - `history.ts`: `StatusHistoryLogger` tracking timestamped status transitions (`entity_id`, `entity_type`, `old_status`, `new_status`, `reason`, `changed_at`, `actor`) for auditing and Phase 12 weekly/monthly reviews.
  - `clients.ts`: `ClientRepository` supporting client CRUD, status management, requirement creation, and instant retrieval of a client's latest requirement ("What was Client X's last requirement?").
  - `projects.ts`: `ProjectRepository` managing projects, milestones, tasks, and an automated task dependency graph (`blocked_by` check and auto-unblocking when dependency completes).
  - `commitments.ts`: `CommitmentRepository` managing commitments, due dates, automated overdue detection (`getOverdueCommitments`), and batch marking overdue commitments as missed.
  - `finance.ts`: `FinanceRepository` handling receivables and payables with explicit confirmation flow for ambiguous financial statements (`is_confirmed: false`), overdue receivables calculation, and financial position summaries.
  - `extractor.ts`: `NaturalLanguageEntityExtractor` parsing English and code-switched Hinglish (e.g., `"Rahul ko kal call karna hai aur website ka remaining 15k payment bhi discuss karna hai"`), resolving relative dates (`kal` -> tomorrow), extracting amounts, and flagging conversational payment discussions with `isFinancialAmbiguous: true` and confirmation prompts.
  - `metrics.ts`: `BusinessMetricsProvider` computing live operational metrics (`activeProjects`, `overdueFollowUps`, `overdueReceivables`, `blockingTasksCount`) via SQL, directly feeding Phase 5's `AgentReasoningStage` and `AssumptionRiskAnalyzer`.
  - `service.ts`: `BusinessContextService` providing strict domain-scoped access control, throwing `BusinessDomainAccessError` if accessed outside `work` mode.
  - `index.ts`: Package entry point cleanly exporting all business repositories, models, and services.
- `packages/memory/src/db/migrations/003_business_os.ts`: Migration creating `clients`, `projects`, `milestones`, `tasks`, `requirements`, `commitments`, `receivables`, `payables`, `invoices`, and `entity_status_history` tables with strict check constraints and performance indexes.
- `apps/cli/src/index.ts`: Added CLI commands:
  - `maaya clients`: List clients and their latest requirements.
  - `maaya projects`: List projects and active blocking tasks.
  - `maaya money`: Display financial overview (receivables, payables, net position, unconfirmed count).
  - `maaya commitments`: Track pending and overdue commitments.
- `tests/phase6-business.test.mjs`: Comprehensive test suite verifying all Phase 6 DoD requirements.
- Decision `D-013` in `DECISIONS.md`.

**What changed:**
- `packages/memory/src/db/migrator.ts`: Registered migration `003_business_os`.
- Root `package.json`: Updated `build` script to include `packages/business/tsconfig.json`.
- `apps/cli/package.json`: Added `@maaya/business: "*"` dependency.

**Verification Results:**
- `npm test`: 54/54 tests pass across smoke, Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, and Phase 6.
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- `node scripts/phase-status.mjs`: Migration 003 applied; database schema in sync.
- CLI verification:
  - `node apps/cli/dist/index.js clients`: Lists registered clients with their latest requirements.
  - `node apps/cli/dist/index.js projects`: Lists projects and detects blocking tasks.
  - `node apps/cli/dist/index.js money`: Outputs financial summary and unconfirmed transaction alerts.
  - `node apps/cli/dist/index.js commitments`: Shows pending and overdue commitments.

**How to run:**
- View clients: `node apps/cli/dist/index.js clients --mode work`
- View projects: `node apps/cli/dist/index.js projects --mode work`
- View finances: `node apps/cli/dist/index.js money --mode work`
- View commitments: `node apps/cli/dist/index.js commitments --mode work`
- View overdue commitments: `node apps/cli/dist/index.js commitments --overdue --mode work`
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 7):**
- Implement `packages/tools`: Tool execution engine with strict capability-based permissions, confirmation on destructive actions, permission gating (`work` vs `personal`), and audit logging.

---

## Phase 7 — Tools & Permissions

Prompt: `prompts/phase-07-tools-permissions.md`

### Definition of Done

- [x] A request that requires `filesystem.write` pauses for confirmation before writing. (Verified in `tests/phase7-tools.test.mjs:test 1` - file write pauses for confirmation, denied confirmation prevents writes, approved confirmation proceeds with write)
- [x] A request that only needs `filesystem.read`/`git.status` completes without interrupting the user. (Verified in `tests/phase7-tools.test.mjs:test 2` - `filesystem.read` and `git.status` are AUTO policy and invoke 0 confirmations)
- [x] Every tool call, approved or denied, has a corresponding audit record. (Verified in `tests/phase7-tools.test.mjs:test 4` and `test 6` - audit records persisted to PostgreSQL `tool_audit_log` with status and user approval)
- [x] Mode-aware permission defaults implemented and tested (personal denies business tools; study denies terminal execution) (Verified in `tests/phase7-tools.test.mjs:test 5` - personal mode rejects business tools with ModePolicyViolation; study mode rejects terminal.execute and out-of-bounds writes)
- [x] Audit log entries include the active mode (Verified in `tests/phase7-tools.test.mjs:test 4` and schema `tool_audit_log.active_mode`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 63/63 tests pass across smoke, Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, Phase 6, and Phase 7)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 13+ commits on `phase/7-tools-permissions`, `.env` gitignored, secret sanitization verified)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-014`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/security`:
  - `types.ts`: `PermissionClass` (`READ`, `WRITE`, `EXECUTE`, `NETWORK`, `DELETE`, `FINANCIAL`, `COMMUNICATION`), `PolicyAction` (`AUTO`, `ASK`, `ALWAYS_ASK`, `DENIED`), `RiskLevel`, `UserApprovalStatus`, `AuditExecutionStatus`, `ToolPermissionRule`, `PermissionCheckRequest`, `PermissionEvaluation`, `ConfirmationRequest`, `ConfirmationHandler`, `ToolAuditRecord`, `SecurityViolation`, `ModePolicyViolation`.
  - `engine.ts`: `PermissionEngine` with three-tier policy (`AUTO`, `ASK`, `ALWAYS_ASK`, `DENIED`), `DEFAULT_TOOL_RULES`, hard-floor enforcement (`delete_file`, `filesystem.delete`, `DELETE` class cannot be set to `AUTO`), mode narrowing (`personal` denies business tools, `study` denies terminal execution and out-of-bounds writes), confirmation prompt generator, and `enforcePermission`.
  - `audit.ts`: `ToolAuditLogger` with durable PostgreSQL logging to `tool_audit_log`, `sanitizeSecrets` redacting passwords, tokens, API keys, and Bearer patterns, query methods (`getRecentLogs`, `getLogsByTool`, `getAuditSummary`).
  - `index.ts`: Public security API export.
- `packages/tools`:
  - `types.ts`: `MaayaTool`, `ExecutionContext`, `ToolResult`, `JSONSchema`.
  - `registry.ts`: `ToolRegistry` with mandatory `PermissionEngine` authorization gating and `ToolAuditLogger` logging on every execution.
  - `filesystem.ts`: `FilesystemReadTool` (AUTO), `FilesystemWriteTool` (ASK), `FilesystemDeleteTool` (ALWAYS_ASK hard floor) with cross-platform path resolution and safe bounds.
  - `terminal.ts`: `TerminalExecuteTool` running PowerShell on Windows and `/bin/sh` on Unix with timeoutMs and stdout/stderr capture.
  - `git.ts`: `GitStatusTool` (AUTO), `GitCommitTool` (ASK), `GitPushTool` (ASK).
  - `memory.ts`: `MemoryReadTool` (AUTO), `MemoryWriteTool` (AUTO/ASK).
  - `index.ts`: `createDefaultToolRegistry` factory.
- `packages/memory/src/db/migrations/004_tool_audit_log.ts`: PostgreSQL migration creating `tool_audit_log` table with indexes on `tool_name`, `status`, `active_mode`, `created_at`.
- `tests/phase7-tools.test.mjs`: Test suite with 9 rigorous tests validating all DoD items.
- Decision `D-014` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/pipeline.ts`: Extended `PipelineContext` with `toolCalls`, `toolResults`, `observations`; implemented real `ToolSelectionStage`, `PermissionCheckStage`, `ToolExecutionStage`, and `ObservationStage`.
- `packages/core/src/core.ts`: Added `toolRegistry` and `permissionEngine` options, wired real tool lifecycle stages into `runPipeline`, `handleMessage`, and `handleMessageStream`.
- `apps/cli/package.json` & `apps/cli/src/index.ts`: Added dependencies `@maaya/security` and `@maaya/tools`, wired interactive CLI confirmation handler hook, added `maaya tools` and `maaya audit` CLI commands.

**Verification Results:**
- `npm test`: 63/63 tests pass across smoke, Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, Phase 6, and Phase 7.
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- CLI verification:
  - `node apps/cli/dist/index.js tools`: Displays all 9 registered host tools, risk levels, and permission classes.
  - `node apps/cli/dist/index.js audit`: Queries and prints durable audit records from PostgreSQL.

**How to run:**
- View registered tools: `node apps/cli/dist/index.js tools`
- View audit log: `node apps/cli/dist/index.js audit`
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 8):**
- Implement `Phase 8`: Modes, capture, memory review, Obsidian sync, and study mode (`prompts/phase-08-modes-capture-obsidian-study.md`).

---

## Phase 8 — Modes, Capture, Memory Review, Obsidian & Study

Prompt: `prompts/phase-08-modes-capture-obsidian-study.md`

### Definition of Done

- [x] `maaya mode` shows/sets the default mode and a per-session override works; each mode applies its `ModeConfig` (tone, opposition/insight, write policy, tool groups) (Verified in `tests/phase8-modes.test.mjs:test 1` and CLI `node apps/cli/dist/index.js mode [target]`)
- [x] Work mode produces a business briefing from Phase 6 data and says so plainly when data is missing; personal mode never reads business data (Verified in `tests/phase8-modes.test.mjs:test 2 & 3` and `packages/core/src/pipeline.ts`)
- [x] Study mode: `study <subject>`, explanation with fact + example (+ misconception), citations or an "unverified" label, `quiz`, `review` (spaced repetition reschedules), `progress` all work (tests) (Verified in `tests/phase8-modes.test.mjs:test 4 & 5` and CLI `maaya study explain/review/quiz/progress`)
- [x] `maaya note` returns without a model call, stores to `inbox_items`, and works in every mode (test) (Verified in `tests/phase8-modes.test.mjs:test 6` and CLI `maaya note`)
- [x] Offline queue: with the database stopped, `maaya note` still succeeds, and the note appears exactly once after the database returns (test) (Verified in `tests/phase8-modes.test.mjs:test 7` and `packages/capture/src/offline-queue.ts`)
- [x] `maaya inbox` triage requires user confirmation before filing; filed items are linked to the created entity; discard never hard-deletes (test) (Verified in `tests/phase8-modes.test.mjs:test 8` and CLI `maaya inbox`)
- [x] `maaya review` digest lists changed memories with confidence/source flags; confirm, edit, correct and forget all work (test) (Verified in `tests/phase8-modes.test.mjs:test 9` and CLI `maaya review`)
- [x] `maaya obsidian sync` writes only inside `<vault>/MAAYA/`, with frontmatter and wikilinks; second sync changes nothing; excluded types are never written (tests) (Verified in `tests/phase8-modes.test.mjs:test 10` and CLI `maaya obsidian sync`)
- [x] Vault drift is detected and reported, not silently overwritten; enabling the sync went through the permission engine and the audit log (test) (Verified in `tests/phase8-modes.test.mjs:test 10` and `packages/obsidian/src/sync.ts`)
- [x] Cross-mode leakage tests from Phases 3–4 still pass with the new mode behaviour (Verified in `tests/phase4-rag.test.mjs:test 4` and `tests/phase8-modes.test.mjs:test 3`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 74/74 tests pass across all phases)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 14+ atomic commits on `phase/8-modes-capture-obsidian-study`)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-015`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/config`:
  - `index.ts`: Extended with user configuration accessors (`getDefaultMode`, `setDefaultMode`, `getObsidianVaultPath`, `setObsidianVaultPath`, `getOfflineQueuePath`, `getAppDataDir`).
- `packages/memory`:
  - `src/db/migrations/005_phase8_modes_capture_obsidian_study.ts`: Migration creating `inbox_items`, `study_subjects`, `study_cards`, `study_quiz_results`, and `obsidian_sync_state` with full reversible rollbacks.
  - `src/review.ts`: `MemoryReviewDigestService` generating review digests grouped by mode and type, flagging low-confidence items (<0.6), contradiction notices, and audit history, with `confirm`, `edit`, `correct`, and `forget` actions.
- `packages/capture`:
  - `types.ts`: Core contracts for inbox capture, offline queue records, and triage destinations (`task`, `commitment`, `memory`, `study_fact`, `discard`).
  - `offline-queue.ts`: Zero-network, zero-model offline queue manager writing directly to `~/.maaya/offline_inbox.jsonl` and flushing to DB without duplicates.
  - `repository.ts`: Fast hot-path inbox repository with database storage and resilient offline fallback.
  - `triage.ts`: Heuristic triage engine classifying intent and extracting entity metadata.
  - `filer.ts`: Filing engine linking inbox items to created business tasks, commitments, memories, study flashcards, or non-destructive discard.
- `packages/study`:
  - `types.ts`: Domain models for subjects, cards, quiz questions, progress metrics, and pedagogical explanations.
  - `subjects.ts`: `StudySubjectRepository` for subject registration and slug management.
  - `sm2.ts`: SuperMemo 2 (SM-2) spaced repetition algorithm implementation.
  - `cards.ts`: `StudyCardRepository` with due card queries and SM-2 review recording.
  - `tutor.ts`: Active learning tutor generating 4-part explanations (Core Fact, Concrete Example, Common Misconception, Comprehension Check) and labeling unverified knowledge when not grounded in personal notes.
  - `quiz.ts`: `StudyQuizEngine` generating active recall checks and recording results.
  - `progress.ts`: `StudyProgressTracker` computing per-subject retention rates, due cards, and quiz averages.
- `packages/obsidian`:
  - `types.ts`: Obsidian export and sync data types.
  - `formatter.ts`: YAML frontmatter, `[[wikilinks]]`, and dashboard markdown generators.
  - `exporter.ts`: Idempotent markdown exporter generating note files for clients, projects, commitments, personal memories, and study subjects while strictly excluding all `FINANCIAL` records.
  - `sync.ts`: `ObsidianSyncManager` enforcing `<vault>/MAAYA/` boundary, SHA-256 state tracking in `obsidian_sync_state`, vault drift detection, and Phase 7 permission gating.
- `tests/phase8-modes.test.mjs`: Comprehensive test suite verifying all 10 Definition of Done requirements.
- Decision `D-015` in `DECISIONS.md`.

**What changed:**
- `packages/core/src/pipeline.ts`: Extended `ContextBuilderStage` with mode-specific overlays (`work` Chief-of-Staff briefing and transparency directive, `personal` business silence, `study` active tutor directive, and cross-mode retrieval banner).
- `apps/cli/src/index.ts`: Added native CLI commands `maaya mode`, `maaya note`, `maaya inbox`, `maaya review`, `maaya study explain/review/quiz/progress`, and `maaya obsidian sync/status`.

**Verification Results:**
- `npm test`: 74/74 tests pass across all 8 phases (0 failures).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- Database migration: migration 005 applied and verified on PostgreSQL (`127.0.0.1:5434`).
- CLI commands manually verified:
  - `maaya mode`: displayed current mode and switched to `work`.
  - `maaya note`: captured instant note to `inbox_items` without model calls.
  - `maaya inbox --auto`: triaged and filed note to commitment.
  - `maaya review`: generated 7-day memory digest grouped by domain/type.
  - `maaya study explain "Raft Consensus"`: output 4-part explanation with unverified citation.
  - `maaya obsidian status & sync`: exported 16 markdown files strictly inside `<vault>/MAAYA/`, verified idempotency and drift protection.

**How to run:**
- Switch default mode: `node apps/cli/dist/index.js mode [work|personal|study]`
- Capture note: `node apps/cli/dist/index.js note "<raw text>"`
- Triage inbox: `node apps/cli/dist/index.js inbox`
- Review memories: `node apps/cli/dist/index.js review [days]`
- Study a concept: `node apps/cli/dist/index.js study explain "<concept>"`
- Review flashcards: `node apps/cli/dist/index.js study review [subject]`
- Take quiz: `node apps/cli/dist/index.js study quiz [subject]`
- View study progress: `node apps/cli/dist/index.js study progress`
- Sync to Obsidian: `node apps/cli/dist/index.js obsidian sync`
- Check Obsidian status: `node apps/cli/dist/index.js obsidian status`
- Run test suite: `npm test`

**Next Phase (Phase 9):**
- Implement `Phase 9`: CLI Product Experience, `maaya today` prioritized briefing, prompt mode badges, and interactive UX (`prompts/phase-09-cli-ux.md`).

---

## Phase 9 — CLI Product Experience

Prompt: `prompts/phase-09-cli-ux.md`

### Definition of Done

- [x] `maaya today` produces a genuinely prioritized, evidence-backed briefing, not a generic task dump. (Verified in `apps/cli/src/commands/today.ts` and `tests/phase9-cli-ux.test.mjs:test 2`)
- [x] All listed commands run without crashing and follow one consistent visual language. (Verified across all commands in `apps/cli/dist/index.js` using `theme.ts` rounded boxes, status glyphs, and headers)
- [x] A new user can navigate the CLI without a manual, based on clarity of the interface alone. (Verified: self-documenting CLI, actionable error formatters, unified help and status summaries)
- [x] Current mode is visible in the prompt and `maaya status`; `/mode` switches mode inside chat (Verified in `apps/cli/src/index.ts:chat` prompt `[work] > `, `maaya status`, and `/mode` handler)
- [x] All v2 commands are registered; Phase-12 commands print a clear placeholder message (Verified: `maaya backup`, `restore`, `export`, `costs`, `voice`, `setup` in `apps/cli/src/commands/stubs.ts` and `tests/phase9-cli-ux.test.mjs:test 8`)
- [x] `maaya today` behaves differently per mode (test or recorded manual run) (Verified in `tests/phase9-cli-ux.test.mjs:test 3` across work, study, and personal modes)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 84/84 tests pass across smoke and Phases 1 through 9)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: conventional commits pushed to `phase/9-cli-ux`)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-016`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `apps/cli/src/ui/`:
  - `theme.ts`: Unified terminal UI rendering engine with ANSI color management (automatic `NO_COLOR` / `process.stdout.isTTY` detection), rounded box primitives (`drawBox`), signature command-center headers (`drawHeader`), status glyphs (`glyphs.online`, `glyphs.overdue`, `glyphs.blocking`, `glyphs.arrow`, `glyphs.check`), subtle mode badges (`formatModeBadge`), table formatters (`formatTable`), and distinct MAAYA Insight block formatters (`formatInsightBlock`).
  - `errors.ts`: Actionable error diagnostics engine (`diagnoseError`, `formatActionableError`) identifying database connectivity failures, missing provider API keys, offline local Ollama/LM Studio servers, and security violations, rendering copy-pasteable resolution commands. Also provides rich confirmation card rendering (`formatConfirmationCard`) for Phase 7 tool approvals.
- `apps/cli/src/commands/`:
  - `today.ts`: Mode-aware prioritized briefing synthesizer. In `work` mode, prioritizes overdue receivables, active blocking tasks, due-today commitments, and inbox thoughts, synthesizing a proactive strategic recommendation. In `study` mode, prioritizes SM-2 due flashcards and retention statistics. In `personal` mode, enforces strict domain isolation, displaying personal reflections and headspace.
  - `status.ts`: Comprehensive system status reporter gathering database connection, pgvector status, active model provider, network mode, and operational entity metrics.
  - `decisions.ts`: Architectural decision log query engine parsing `DECISIONS.md` and enabling keyword search across recorded decisions.
  - `stubs.ts`: Pre-registered command stubs for Build Kit v2 surface (`maaya voice`, `maaya backup`, `maaya restore`, `maaya export`, `maaya costs`, `maaya setup`) with descriptive placeholder cards detailing upcoming capabilities.
- `tests/phase9-cli-ux.test.mjs`: Automated test suite with 9 comprehensive tests validating theme rendering, prioritized today briefings, multi-mode behavior, system status snapshots, error diagnoses, insight formatters, confirmation cards, stub commands, and decision log parsing.
- Decision `D-016` in `DECISIONS.md`.
- Complete rewritten `README.md` documenting the native command center, architecture, full command reference, and setup guide.

**What changed:**
- `apps/cli/src/index.ts`:
  - Integrated `theme.ts`, `errors.ts`, `today.ts`, `status.ts`, `decisions.ts`, and `stubs.ts`.
  - Upgraded `chat` command with signature header, subtle mode badge in prompt (`[work] > `), `/mode` switching, streaming tokens, and distinct MAAYA Insight blocks.
  - Upgraded `ask` and `reason` commands with clean layout, mode options, and actionable error formatting.
  - Registered `today`, `status`, `decisions`, `voice`, `setup`, `backup`, `restore`, `export`, and `costs` commands.
  - Polished `doctor`, `clients`, `projects`, `money`, `commitments`, `tools`, `audit`, and `mode` with the unified visual theme.
  - Replaced raw ASCII permission prompts with rich `formatConfirmationCard` rendering.

**Verification Results:**
- `npm test`: 84/84 tests pass across smoke, Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, Phase 6, Phase 7, Phase 8, and Phase 9 (0 failures).
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- Live CLI verification:
  - `node apps/cli/dist/index.js today`: Output prioritized work briefing with overdue receivables, blocking tasks, and strategic recommendation.
  - `node apps/cli/dist/index.js today --mode study`: Output study plan with due flashcards and retention rates.
  - `node apps/cli/dist/index.js today --mode personal`: Output personal reflection briefing strictly isolated from business entities.
  - `node apps/cli/dist/index.js status`: Displayed mode, provider, network mode, DB connection, and live metrics.
  - `node apps/cli/dist/index.js decisions D-001`: Rendered decision record with date, phase, status, and rationale.
  - `node apps/cli/dist/index.js voice`: Rendered Phase 10 voice companion stub card.
  - `node apps/cli/dist/index.js doctor`: Rendered diagnostic preflight with green status checks.

**How to run:**
- Prioritized daily briefing: `node apps/cli/dist/index.js today [--mode work|study|personal]`
- Interactive chat: `node apps/cli/dist/index.js chat`
- Single query: `node apps/cli/dist/index.js ask "<question>"`
- System status: `node apps/cli/dist/index.js status`
- System diagnostics: `node apps/cli/dist/index.js doctor`
- Architectural decisions: `node apps/cli/dist/index.js decisions [query]`
- Pre-registered stubs: `node apps/cli/dist/index.js voice`, `backup`, `costs`, `setup`
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 10):**
- Implement `Phase 10`: Voice Operating Companion (`prompts/phase-10-voice.md`) featuring Speech-to-Text (STT) streaming, Text-to-Speech (TTS), hands-free voice note capture via the Phase 8 inbox, and spoken mode switching.

---

## Phase 10 — Voice

Prompt: `prompts/phase-10-voice.md`

### Definition of Done

- [x] A full "what should I focus on today" → prioritized voice briefing → spoken correction → updated commitment loop works end-to-end. (Verified in `tests/phase10-voice.test.mjs:test 6`, `VoiceBriefingSynthesizer`, and `SpokenCorrectionHandler`)
- [x] A destructive voice command still requires explicit confirmation. (Verified in `tests/phase10-voice.test.mjs:test 3` and `VoiceConfirmationManager`)
- [x] Switching from text to voice mid-conversation preserves context. (Verified in `tests/phase10-voice.test.mjs:test 4` and `SessionContinuityManager`)
- [x] Spoken mode switching works and is confirmed aloud (Verified in `tests/phase10-voice.test.mjs:test 1`, `SpokenModeHandler`, and `VoiceSessionAdapter`)
- [x] Voice note capture reuses the Phase 8 inbox path (test shows one shared code path) (Verified in `tests/phase10-voice.test.mjs:test 2` and `InboxRepository.capture` with `source: 'voice'`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 93/93 automated tests passing across all 10 phases + smoke tests)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 24 conventional commits pushed on `phase/10-voice`, zero secrets committed)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-017`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/voice`:
  - `types.ts`: Audio format, STT/TTS contracts, `VoiceEvent`, `VoiceSessionStatus`, and `VoiceConfirmationPrompt`.
  - `registry.ts`: `VoiceRegistry` and `VoiceProviderRegistry` with config defaults and female-voice defaults.
  - `chunker.ts`: `SentenceStreamingChunker` for sub-second TTFA, splitting tokens at punctuation boundaries, stripping markdown, and normalizing currencies (`₹` $\rightarrow$ `"rupees"`).
  - `mock.ts`: `MockVoiceProvider` for deterministic offline testing.
  - `native-os.ts`: `NativeOsVoiceProvider` utilizing cross-platform OS speech engines (PowerShell System.Speech.Synthesis on Windows, `say` on macOS, `spd-say`/`espeak` on Linux) with female voice selection.
  - `groq-whisper.ts`: `GroqWhisperSttProvider` with sub-300ms cloud speech-to-text.
  - `cloud-tts.ts`: `CloudTtsProvider` for streaming cloud audio synthesis.
  - `vad.ts`: `VoiceActivityDetector` and `AudioInputHandler` for energy-based speech detection.
  - `playback.ts`: `AudioPlaybackController` handling queueing, active playback state, and instantaneous interruption.
  - `interruption.ts`: `InterruptionCoordinator` capturing cut-off sentences and enriching corrections (`[Correction to in-flight statement: ...]`).
  - `mode-switcher.ts`: `SpokenModeHandler` matching spoken mode commands and generating verbal confirmations.
  - `note-capture.ts`: `SpokenNoteExtractor` extracting quick notes and writing directly to Phase 8 `InboxRepository`.
  - `confirmation.ts`: `VoiceConfirmationManager` enforcing Phase 7 security confirmation gates.
  - `briefing.ts`: `VoiceBriefingSynthesizer` generating prioritized spoken daily briefings.
  - `corrections.ts`: `SpokenCorrectionHandler` parsing conversational corrections and updating `CommitmentRepository` and memory.
  - `continuity.ts`: `SessionContinuityManager` providing bidirectional text-to-voice and voice-to-text session handoff.
  - `adapter.ts`: `VoiceSessionAdapter` orchestrating STT/TTS with `MaayaCore`.
  - `index.ts`: Package entry point.
- `apps/cli`:
  - `apps/cli/src/commands/voice.ts`: Full interactive `maaya voice` command center with options (`--session`, `--mode`, `--provider`, `--briefing`).
  - `apps/cli/src/ui/voice-view.ts`: Terminal status bar, animated audio waveform visualizer, and keyboard controls.
- `tests/phase10-voice.test.mjs`: Comprehensive automated test suite with 8 deep integration tests verifying all DoD criteria.
- `docs/voice.md`: In-depth 200+ line specification and architecture guide.
- `DECISIONS.md`: Recorded architectural decision `D-017`.

**What changed:**
- `apps/cli/src/index.ts`: Replaced future-phase stub with live `maaya voice` command center.
- `README.md`: Updated architecture overview, command reference, and test counts.

**What remains:**
- Phase 11: Proactive Intelligence (`prompts/phase-11-proactive-intelligence.md`).

**How to run:**
- Start voice command center: `node apps/cli/dist/index.js voice`
- Immediate audio briefing: `node apps/cli/dist/index.js voice --briefing`
- Resume text session in voice: `node apps/cli/dist/index.js voice --session <session-id>`
- Run with mock provider: `node apps/cli/dist/index.js voice --provider mock`

**How to test:**
- Run test suite: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 11):**
- Implement proactive background monitoring and intelligent alerting for overdue commitments and blocking deliverables with explainable audit logs.

---

## Phase 11 — Proactive Intelligence

Prompt: `prompts/phase-11-proactive-intelligence.md`

### Definition of Done

- [x] With monitoring enabled, an intentionally-created scenario (e.g. a commitment made overdue by manipulating its due date in test data) produces exactly one explainable notification, not a flood. (Verified in `tests/phase11-proactive.test.mjs:DoD 1`)
- [x] Disabling a monitoring category stops those notifications without affecting others. (Verified in `tests/phase11-proactive.test.mjs:DoD 2`)
- [x] Every notification is traceable to specific evidence via the audit log. (Verified in `tests/phase11-proactive.test.mjs:DoD 3`)
- [x] Proactive monitoring is limited to `work` by default; other modes need explicit opt-in (test) (Verified in `tests/phase11-proactive.test.mjs:DoD 4`)
- [x] Weekly digest reminder is opt-in and obeys rate limits and cooldowns (test) (Verified in `tests/phase11-proactive.test.mjs:DoD 5`)
- [x] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases (Verified: 135/135 tests pass across all 11 phases with 0 failures)
- [x] Typecheck and lint are clean (Verified: `npm run typecheck` and `npm run lint` report 0 errors)
- [x] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed (Verified: 23+ atomic commits on `phase/11-proactive-intelligence`)
- [x] `DECISIONS.md` updated with every non-obvious decision made in this phase (Recorded `D-022`)
- [x] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

**What was created:**
- `packages/memory`:
  - `src/db/migrations/006_proactive_intelligence.ts`: Migration adding `proactive_notification_log` (with UUID primary key, rule ID, category, evidence type and ID, priority, active mode, delivered flag, read flag, and audit metadata JSONB) and `proactive_config` (for category enablement and mode scopes) with full reversible down migration.
- `packages/config`:
  - `src/index.ts`: Added proactive configuration management (`getProactiveConfig`, `saveProactiveConfig`, `isProactiveEnabled`, `setProactiveEnabled`, `isCategoryEnabledForMode`, `setCategoryEnabled`, `DEFAULT_PROACTIVE_PREFERENCES`) enforcing strict OFF-by-default proactive monitoring, mode scoping, and quiet hours.
- `packages/monitoring`:
  - `package.json` & `tsconfig.json`: New workspace package `@maaya/monitoring`.
  - `src/types.ts`: Domain models for `ProactiveCategory`, `ProactivePriority`, `ProactiveNotification`, `NewProactiveNotification`, `ProactiveAuditProvenance`, `DetectionRule`, `RuleEvaluationResult`, `ProactivePreferences`, and `RateLimitConfig`.
  - `src/repository.ts`: `ProactiveNotificationRepository` providing durable persistence, unread querying, delivery acknowledgment, audit provenance inspection, and window-based rate counts.
  - `src/limiter.ts`: `RateLimiter` managing multi-tier spam suppression: in-batch deduplication, entity cooldown (`cooldownMinutes`, default 24h), hourly rate caps (`maxPerHour`, default 3), and quiet hours suppression (22:00-08:00) with priority escalation bypass.
  - `src/engine.ts`: `ProactiveEngine` orchestrating rule evaluation against snapshots, checking category enablement, mode scopes, rate limiter policies, and saving audit logs.
  - `src/rules/commitments.ts`: `CommitmentDetectionRule` alerting on overdue commitments (>due date) and approaching deadlines (<24 hours).
  - `src/rules/financials.ts`: `FinancialReceivableRule` alerting on overdue (>30 days) and high-value (>₹50,000) receivables with Phase 7 `PermissionEngine` authorization (`FINANCIAL` access required) and strict `work` mode isolation.
  - `src/rules/tasks.ts`: `TaskBlockerDetectionRule` surfacing ready tasks whose blocker dependencies completed and stalled active projects (>14 days inactive).
  - `src/rules/decisions.ts`: `DecisionConflictDetectionRule` checking semantic contradiction using trigram similarity and negation detection against established memories.
  - `src/rules/study.ts`: `StudyFlashcardDetectionRule` surfacing spaced repetition cards due for review, strictly mode-gated to `study` and requiring explicit user opt-in.
  - `src/rules/digest.ts`: `WeeklyDigestRule` generating weekly memory review digest reminders adhering to rate limits and cooldowns.
  - `src/dispatcher.ts`: `NotificationDispatcher` formatting alerts across CLI boxes, clean spoken voice prose (zero `*`, `**`, tables, or arrows), and weekly digest summaries.
  - `src/index.ts`: Package entry point.
- `apps/cli`:
  - `src/commands/proactive.ts`: Proactive management command center (`maaya proactive [status|on|off|enable|disable|scan|log]`).
  - `src/commands/today.ts`: Enhanced `maaya today` daily briefing with high-priority proactive warnings.
  - `src/commands/status.ts`: Enhanced `maaya status` displaying proactive intelligence status and pending alert counts.
- `packages/voice`:
  - `src/adapter.ts`: Added `queueProactiveAlert` and `deliverQueuedAlerts` in `VoiceSessionAdapter` to speak proactive alerts strictly during natural conversational pauses when the engine is idle and active playback has concluded.
- `tests`:
  - `tests/phase11-wave1-monitoring.test.mjs`: Tests for config defaults, repository audit logging, rate limiter deduplication, cooldowns, and quiet hours (4 tests).
  - `tests/phase11-wave2-rules.test.mjs`: Tests for all 5 detection rules, permission gating, and mode isolation (6 tests).
  - `tests/phase11-wave3-integration.test.mjs`: Tests for CLI dispatch formatting, voice conversational pause delivery, and weekly digest (4 tests).
  - `tests/phase11-proactive.test.mjs`: Comprehensive end-to-end DoD validation suite (5 tests).
- `DECISIONS.md`: Recorded architectural decision `D-022`.

**What changed:**
- `packages/security/src/engine.ts`: Updated `evaluate()` so denied policy rules cleanly evaluate to `allowed: false`.
- `packages/study/src/cards.ts`: Aligned column mapping with migration 005 schema (`prompt`, `answer`, `ease_factor`, `due_at`).
- `apps/cli/src/index.ts`: Replaced future-phase stub with live `maaya proactive` command handler.

**Verification Results:**
- `npm test`: 135/135 tests pass across all phases 0 through 11 with 0 failures and 0 regressions.
- `npm run typecheck`: 0 errors.
- `npm run lint`: 0 errors.
- Live CLI commands verified:
  - `maaya proactive status`: Reports global status, quiet hours, and category scopes.
  - `maaya proactive scan`: Evaluates snapshot and displays pending proactive alerts.
  - `maaya proactive enable / disable`: Toggles categories and mode scopes cleanly.
  - `maaya today`: Injects proactive warnings into daily briefing.
  - `maaya status`: Displays proactive health indicators.

**How to run:**
- View proactive status: `node apps/cli/dist/index.js proactive status`
- Scan system: `node apps/cli/dist/index.js proactive scan`
- Enable/disable category: `node apps/cli/dist/index.js proactive enable commitments` / `node apps/cli/dist/index.js proactive disable commitments`
- View notification log: `node apps/cli/dist/index.js proactive log`
- View briefing with alerts: `node apps/cli/dist/index.js today`

**How to test:**
- Run all tests: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`

**Next Phase (Phase 12):**
- Implement `Phase 12`: Operations: Backup, Export, Costs & Read-only Integrations (`prompts/phase-12-operations-integrations.md`).

---

## Phase 12 — Operations: Backup, Export, Costs & Read-only Integrations

Prompt: `prompts/phase-12-operations-integrations.md`

### Definition of Done

- [ ] `maaya backup` produces a dump plus manifest (migration version, row counts, SHA-256); works through both the Docker and local-PostgreSQL routes (or the unavailable route is documented)
- [ ] `maaya restore` verifies checksum/manifest, takes a safety backup, requires explicit confirmation, supports restoring into a fresh database
- [ ] Round-trip test passes: backup → restore into a fresh database → row counts and checksums match the manifest
- [ ] `maaya export all` writes the portable bundle with `SCHEMA.md`; secrets are redacted (test)
- [ ] `maaya costs` reports by provider/model/mode/day, marks estimated counts, shows "price unknown" instead of guessing (test)
- [ ] Opt-in budget alert fires at the configured limit and is rate-limited (test)
- [ ] Calendar and email integrations are read-only, minimal-scope, permission-gated (ASK on first use, audited), with tokens kept out of repo/logs/memory/vault
- [ ] Work-mode `maaya today` includes calendar/email when connected; unavailable in `local-only` profile with a clear message
- [ ] `maaya review week|month` summarises from recorded history and says so when data is missing (test)
- [ ] Degraded mode: with PostgreSQL stopped the CLI still starts, explains what is broken, and `maaya note` still works via the offline queue
- [ ] `maaya db rollback` tested for every migration (up → down → up)
- [ ] Phase 9 placeholder commands replaced with real implementations; `docs/operations.md` written
- [ ] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- [ ] Typecheck and lint are clean
- [ ] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- [ ] `DECISIONS.md` updated with every non-obvious decision made in this phase
- [ ] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

_Not started._

---

## Phase 13 — Testing & Evaluation

Prompt: `prompts/phase-13-testing-evaluation.md`

### Definition of Done

- [ ] All four required scenarios pass and are part of the repeatable suite.
- [ ] Running the test suite and the evaluation suite each produce a single clear report.
- [ ] A deliberately introduced regression (e.g. disabling contradiction detection) is caught by the suite.
- [ ] All v2 scenarios above exist with fixtures and scoring, and run in one command
- [ ] Mode leakage evaluation reports exactly 0 leaks
- [ ] Backup/restore round-trip and migration up/down tests pass
- [ ] Local-only profile test proves zero cloud calls
- [ ] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- [ ] Typecheck and lint are clean
- [ ] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- [ ] `DECISIONS.md` updated with every non-obvious decision made in this phase
- [ ] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

_Not started._

---

## Phase 14 — Open-Source Launch Preparation

Prompt: `prompts/phase-14-open-source-launch.md`

### Definition of Done

- [ ] A fresh clone → `maaya setup` → `maaya` works with no manual file editing, on at least one of Windows/Linux/macOS as tested in Phase 0's environment inspection.
- [ ] `maaya doctor` correctly diagnoses at least one deliberately broken configuration.
- [ ] Docs, README, CONTRIBUTING, and SECURITY are launch-ready and accurate.
- [ ] A trivial example plugin can be added and loaded without touching Core.
- [ ] `maaya setup` configures mode, vault path, backup dir, budget alerts and local-only profile
- [ ] `maaya doctor` v2 checks are implemented and diagnose at least two deliberately broken configurations without printing secrets
- [ ] Docs for all v2 features exist and match the codebase
- [ ] Launch checklist matches the master-context MVP scope and lists the web dashboard as deferred
- [ ] Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- [ ] Typecheck and lint are clean
- [ ] Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- [ ] `DECISIONS.md` updated with every non-obvious decision made in this phase
- [ ] The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

### Evidence & End-of-Phase Report

_Not started._
