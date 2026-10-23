---
milestone: MVP
version: 1.6.0
updated: 2026-10-16T14:40:00Z
---

# Roadmap

> **Current Phase:** 7 - Tools & Permissions
> **Status:** ready_to_plan

## Must-Haves (from SPEC)

- [x] Functional host CLI with agent lifecycle and short-circuit routing
- [x] Multi-provider LLM abstraction (Ollama & cloud) with token and cost tracking
- [x] PostgreSQL 16 + pgvector persistent memory with domain scoping
- [x] Hybrid vector + BM25 RAG with reciprocal rank fusion
- [x] Agent reasoning pipeline, MAAYA Insight, and decision opposition
- [x] Business OS (CRM, tasks, commitments, receivables)
- [ ] Host tools (filesystem, terminal) with strict permission gating
- [ ] Triple modes (`work`, `personal`, `study`) and one-way Obsidian export
- [ ] Native voice companion (STT/TTS)
- [ ] Proactive intelligence and daily briefings
- [ ] Encrypted backup/restore and operations
- [ ] Verification suite and open-source launch packaging

---

## Phases

### Phase 0: Foundation, Architecture & Docker
**Status:** ✅ Complete
**Objective:** Inspect runtime environment, validate Docker PostgreSQL 16 + pgvector, produce architecture documentation in `docs/`, and set up minimal monorepo scaffolding.
**Prompt:** `prompts/phase-00-foundation.md`

**Plans:**
- [x] Plan 0.1: Validate infrastructure (Docker compose, pgvector, npm scripts)
- [x] Plan 0.2: Author comprehensive architecture proposal in `docs/`
- [x] Plan 0.3: Scaffold project directory structure, config files, and smoke test


---

### Phase 1: Core Runtime & Agent Lifecycle Skeleton
**Status:** ✅ Complete
**Objective:** Implement core agent lifecycle, pipeline stages, short-circuit routing, and mode context.
**Prompt:** `prompts/phase-01-core-runtime.md`
**Depends on:** Phase 0


---

### Phase 2: Model Provider Abstraction
**Status:** ✅ Complete
**Objective:** Abstract model providers (Ollama, LM Studio, Groq, OpenRouter, OpenAI compatible, Mock) with streaming, token/latency metrics, user-editable pricing, and local-only network enforcement.
**Prompt:** `prompts/phase-02-model-provider.md`
**Depends on:** Phase 1

---

### Phase 3: Persistent Memory
**Status:** ✅ Complete
**Objective:** Implement database schema, domain-scoped storage, contradiction detection, and asynchronous memory extraction.
**Prompt:** `prompts/phase-03-persistent-memory.md`
**Depends on:** Phase 2

---

### Phase 4: Hybrid RAG
**Status:** ✅ Complete
**Objective:** Build hybrid retrieval system combining dense vector embeddings and sparse `pg_trgm` lexical search with reciprocal rank fusion.
**Prompt:** `prompts/phase-04-hybrid-rag.md`
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: Dense vector (pgvector) and sparse lexical (pg_trgm + FTS) retriever signals
- [x] Plan 4.2: Reciprocal Rank Fusion combiner, context token budgeting, and mode-scoped isolation
- [x] Plan 4.3: Document ingestion pipeline, Core ContextBuilder wiring, CLI commands, and test suite

---

### Phase 5: Agent Reasoning, MAAYA Insight & Opposition
**Status:** ✅ Complete
**Objective:** Add multi-step planner, proactive insight generator, and evidence-based decision critic.
**Prompt:** `prompts/phase-05-agent-reasoning.md`
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Intent classification, assumption/risk analysis, and uncertainty calibration
- [x] Plan 5.2: Traceable MAAYA Insight generator and evidence-based opposition engine with real metrics
- [x] Plan 5.3: Mode-aware policy isolation, conditional critic stage, CLI commands, and test suite

---

### Phase 6: Business Operating System
**Status:** ✅ Complete
**Objective:** Implement lightweight personal CRM, project/task tracking, receivables ledger, and commitment engine.
**Prompt:** `prompts/phase-06-business-context.md`
**Depends on:** Phase 5

**Plans:**
- [x] Plan 6.1: Domain models, migration 003, and timestamped status history logger
- [x] Plan 6.2: Client/Requirement, Project/Task dependency graph, and Commitment overdue repositories
- [x] Plan 6.3: Finance repository with ambiguous confirmation, Hinglish NL extractor, and metrics bridge
- [x] Plan 6.4: CLI commands (`clients`, `projects`, `money`, `commitments`), mode isolation, and test suite

---

### Phase 7: Tools & Permissions
**Status:** ⬜ Not Started
**Objective:** Implement host filesystem tool, terminal execution tool, three-tier permission model, and audit logging.
**Prompt:** `prompts/phase-07-tools-permissions.md`
**Depends on:** Phase 6

---

### Phase 8: Modes, Capture, Memory Review & Obsidian
**Status:** ⬜ Not Started
**Objective:** Mode-aware behaviors, quick-capture inbox (`maaya note`), memory curation review, one-way Obsidian export, and study tutor mode.
**Prompt:** `prompts/phase-08-modes-capture-obsidian-study.md`
**Depends on:** Phase 7

---

### Phase 9: CLI Product Experience
**Status:** ⬜ Not Started
**Objective:** Build command-center TUI experience, interactive status bar, syntax highlighting, and conversational terminal UX.
**Prompt:** `prompts/phase-09-cli-ux.md`
**Depends on:** Phase 8

---

### Phase 10: Voice Companion
**Status:** ⬜ Not Started
**Objective:** Add configurable low-latency STT and TTS audio pipelines, push-to-talk, and wake word support.
**Prompt:** `prompts/phase-10-voice.md`
**Depends on:** Phase 9

---

### Phase 11: Proactive Intelligence
**Status:** ⬜ Not Started
**Objective:** Implement background heartbeat, deadline warnings, daily morning briefing, and quiet hours policy.
**Prompt:** `prompts/phase-11-proactive-intelligence.md`
**Depends on:** Phase 10

---

### Phase 12: Operations, Backup & Integrations
**Status:** ⬜ Not Started
**Objective:** Encrypted database backup/restore, token cost auditing, and read-only calendar/email integrations.
**Prompt:** `prompts/phase-12-operations-integrations.md`
**Depends on:** Phase 11

---

### Phase 13: Testing & Evaluation
**Status:** ⬜ Not Started
**Objective:** Run benchmark evaluation suites for retrieval accuracy, agent reasoning, tool sandboxing, and stress tests.
**Prompt:** `prompts/phase-13-testing-evaluation.md`
**Depends on:** Phase 12

---

### Phase 14: Open-Source Launch Prep
**Status:** ⬜ Not Started
**Objective:** Onboarding wizard, `maaya doctor` diagnostic tool, contributor documentation, license audit, and release packaging.
**Prompt:** `prompts/phase-14-open-source-launch.md`
**Depends on:** Phase 13

---

## Progress Summary

| Phase | Status | Objective | Reference |
|---|:---:|---|---|
| 0 | 🔄 | Foundation, Architecture & Docker | `prompts/phase-00-foundation.md` |
| 1 | ⬜ | Core Runtime Skeleton | `prompts/phase-01-core-runtime.md` |
| 2 | ⬜ | Model Providers & Costs | `prompts/phase-02-model-provider.md` |
| 3 | ⬜ | Persistent Memory Engine | `prompts/phase-03-persistent-memory.md` |
| 4 | ⬜ | Hybrid RAG Engine | `prompts/phase-04-hybrid-rag.md` |
| 5 | ⬜ | Reasoning, Insight & Opposition | `prompts/phase-05-agent-reasoning.md` |
| 6 | ⬜ | Business OS & CRM | `prompts/phase-06-business-context.md` |
| 7 | ⬜ | Host Tools & Permissions | `prompts/phase-07-tools-permissions.md` |
| 8 | ⬜ | Modes, Capture & Obsidian | `prompts/phase-08-modes-capture-obsidian-study.md` |
| 9 | ⬜ | CLI Command Center | `prompts/phase-09-cli-ux.md` |
| 10 | ⬜ | Voice Engine | `prompts/phase-10-voice.md` |
| 11 | ⬜ | Proactive Intelligence | `prompts/phase-11-proactive-intelligence.md` |
| 12 | ⬜ | Backup, Export & Operations | `prompts/phase-12-operations-integrations.md` |
| 13 | ⬜ | Benchmark Evaluation Suite | `prompts/phase-13-testing-evaluation.md` |
| 14 | ⬜ | Launch Preparation & Doctor | `prompts/phase-14-open-source-launch.md` |

---

*Last updated: 2026-10-16*
